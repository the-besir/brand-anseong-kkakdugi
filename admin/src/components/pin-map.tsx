'use client';

import './geo-pick.css';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@the-besir/web/client';
import { loadLeaflet } from '@/app/(console)/area/area-geo';
import { loadNaver, onNaverAuthFail } from '@/app/(console)/area/area-naver';

/** 지도에서 고른 자리 */
export interface PinPick {
  lat: number;
  lng: number;
  /** 도로명 (없으면 지번) 주소 + 건물 이름. 주소를 못 읽으면 null */
  address: string | null;
}
type Pt = { lat: number; lng: number };
type Rev = {
  roadAddress: string | null;
  jibunAddress: string | null;
  building: string | null;
};

/** 휴대폰인가 (GPS 가 있는 기기). PC 브라우저 위치는 Wi-Fi · IP 로 추정해 수 km 틀릴 수 있다 */
const isPhone = () =>
  typeof window !== 'undefined' &&
  /Android|iPhone|iPad|iPod|Mobile|KkakdugiApp/i.test(navigator.userAgent) &&
  window.matchMedia('(pointer: coarse)').matches;

/** 처음 띄울 곳 (위치 · 매장 좌표가 모두 없을 때): 안성 시내 */
const FALLBACK: Pt = { lat: 37.008, lng: 127.2797 };

/* 네이버 지도 · OpenStreetMap(Leaflet) 을 같은 모양으로 쓰는 얇은 묶음 */
interface Mp {
  center(): Pt;
  go(p: Pt, zoom?: number): void;
  me(p: Pt | null): void;
  onIdle(fn: () => void): void;
  remove(): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

async function makeNaver(
  el: HTMLElement,
  key: string,
  at: Pt,
  onFail: () => void,
): Promise<Mp> {
  const nm: N = await loadNaver(key);
  onNaverAuthFail(onFail);
  const m = new nm.Map(el, {
    center: new nm.LatLng(at.lat, at.lng),
    zoom: 17,
    zoomControl: true,
    zoomControlOptions: {
      position: nm.Position.TOP_RIGHT,
      style: nm.ZoomControlStyle.SMALL,
    },
    mapDataControl: false,
    scaleControl: false,
  });
  let dot: N = null;
  return {
    center: () => {
      const c = m.getCenter();
      return { lat: c.lat(), lng: c.lng() };
    },
    go: (p, z) =>
      m.morph(new nm.LatLng(p.lat, p.lng), z ?? m.getZoom(), { duration: 400 }),
    me: (p) => {
      dot?.setMap(null);
      dot = p
        ? new nm.Marker({
            map: m,
            position: new nm.LatLng(p.lat, p.lng),
            clickable: false,
            icon: {
              content: '<span class="tb-pinmap-me"></span>',
              anchor: new nm.Point(9, 9),
            },
          })
        : null;
    },
    onIdle: (fn) => nm.Event.addListener(m, 'idle', fn),
    remove: () => {
      onNaverAuthFail(null);
      m.destroy();
    },
  };
}

async function makeOsm(el: HTMLElement, at: Pt): Promise<Mp> {
  const L: N = await loadLeaflet();
  const m = L.map(el, { zoomControl: true }).setView([at.lat, at.lng], 17);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
  }).addTo(m);
  let dot: N = null;
  return {
    center: () => {
      const c = m.getCenter();
      return { lat: c.lat, lng: c.lng };
    },
    go: (p, z) => m.setView([p.lat, p.lng], z ?? m.getZoom()),
    me: (p) => {
      dot?.remove();
      dot = p
        ? L.marker([p.lat, p.lng], {
            interactive: false,
            keyboard: false,
            icon: L.divIcon({
              html: '<span class="tb-pinmap-me"></span>',
              className: '',
              iconSize: [18, 18],
              iconAnchor: [9, 9],
            }),
          }).addTo(m)
        : null;
    },
    onIdle: (fn) => m.on('moveend', fn),
    remove: () => m.remove(),
  };
}

/** 좌표 → 보여 줄 주소 */
const addrOf = (r: Rev) => {
  const a = r.roadAddress || r.jibunAddress;
  return a ? (r.building ? `${a} (${r.building})` : a) : null;
};

/**
 * 지도에서 핀으로 자리 고르기. 내 위치(휴대폰 GPS)에서 시작하고, 지도를 움직여 가운데 핀을 매장 자리에 맞춘다.
 * 가운데 자리의 주소를 바로 읽어 보여 준다 (서버 {geoBase}/reverse · 네이버 역지오코딩). 모바일은 화면 전체, PC 는 가운데 카드
 */
export function PinMap({
  start,
  address,
  geoBase = 'attend',
  onPick,
  onClose,
}: {
  /** 주소 검색 · 좌표→주소 API 앞부분: 'attend'(출퇴근 메뉴 권한) · 'stores/geo'(매장 메뉴 권한) */
  geoBase?: string;
  start?: Pt | null;
  /** 좌표가 없을 때 PC 에서 처음 띄울 주소 (매장 주소) */
  address?: string | null;
  onPick: (p: PinPick) => void;
  onClose: () => void;
}) {
  const [phone] = useState(isPhone);
  const host = useRef<HTMLDivElement>(null);
  const mp = useRef<Mp | null>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState('');
  const [osmOnly, setOsmOnly] = useState(false);
  const [me, setMe] = useState<(Pt & { acc: number }) | null>(null);
  const [locMsg, setLocMsg] = useState('');
  const [at, setAt] = useState<Pt | null>(null);
  const [rev, setRev] = useState<{
    at: Pt;
    addr: string | null;
    fail?: boolean;
  } | null>(null);
  const first = useRef<Pt>(start ?? FALLBACK);

  /** 내 위치 읽기. move: 읽으면 지도를 그리로 옮긴다 */
  const locate = (move: boolean) => {
    if (!navigator.geolocation)
      return setLocMsg('이 브라우저는 위치를 쓸 수 없어요');
    setLocMsg('내 위치를 찾는 중');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const q = {
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          acc: Math.round(p.coords.accuracy),
        };
        setMe(q);
        setLocMsg('');
        if (move) mp.current?.go(q, 18);
      },
      () =>
        setLocMsg(
          '위치를 읽지 못했어요. 브라우저 · 앱의 위치 권한을 확인해 주세요',
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    );
  };

  // 지도 만들기: NEXT_PUBLIC_NAVER_MAP_CLIENT_ID 가 있으면 네이버 지도, 없거나 인증 실패면 OpenStreetMap
  useEffect(() => {
    let dead = false;
    const el = host.current;
    if (!el) return;
    const key = osmOnly
      ? ''
      : (process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID ?? '');
    const fail = () => !dead && setOsmOnly(true);
    const c = first.current;
    (key
      ? makeNaver(el, key, c, fail).catch(() => makeOsm(el, c))
      : makeOsm(el, c)
    )
      .then((m) => {
        if (dead) return m.remove();
        mp.current = m;
        // 지도를 만드는 사이에 처음 자리(매장 주소)가 정해졌으면 그리로
        if (first.current !== c) m.go(first.current, 17);
        m.onIdle(() => {
          first.current = m.center();
          setAt(first.current);
        });
        setAt(m.center());
        setReady(true);
      })
      .catch(
        (e: Error) => !dead && setErr(e.message || '지도를 불러오지 못했어요'),
      );
    return () => {
      dead = true;
      mp.current?.remove();
      mp.current = null;
      el.innerHTML = '';
      setReady(false);
    };
  }, [osmOnly]);

  // 처음 자리: 휴대폰은 내 위치(GPS). PC 는 위치가 크게 틀릴 수 있어 매장 좌표 → 매장 주소 → (둘 다 없으면) 내 위치 순서로
  useEffect(() => {
    if (phone) return locate(true);
    if (start) return locate(false);
    const a = address?.trim();
    if (!a) return locate(true);
    api<{ lat: number; lng: number }[]>(
      `${geoBase}/geocode?q=${encodeURIComponent(a)}`,
    )
      .then((L) => {
        if (!L[0]) return locate(true);
        first.current = L[0];
        mp.current?.go(L[0], 17);
        locate(false);
      })
      .catch(() => locate(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready) mp.current?.me(me);
  }, [ready, me]);

  // 가운데 자리 주소: 지도가 멈추고 0.4초 뒤에 묻는다
  useEffect(() => {
    if (!at) return;
    const t = setTimeout(() => {
      api<Rev>(
        `${geoBase}/reverse?lat=${at.lat.toFixed(7)}&lng=${at.lng.toFixed(7)}`,
      )
        .then((r) => setRev({ at, addr: addrOf(r) }))
        .catch(() => setRev({ at, addr: null, fail: true }));
    }, 400);
    return () => clearTimeout(t);
  }, [at]);

  // 열려 있는 동안 뒤 화면 스크롤 막기 · Esc 로 닫기
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);

  const cur = rev && at && rev.at === at ? rev : null;
  const far = me && at ? Math.round(dist(me, at)) : null;

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="tb tb-postcode"
      role="dialog"
      aria-modal="true"
      aria-label="지도에서 위치 고르기"
      onClick={onClose}
    >
      <div
        className="tb-postcode-card tb-pinmap"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tb-postcode-h">
          <b>지도에서 위치 고르기</b>
          <button
            type="button"
            className="tb-postcode-x"
            aria-label="닫기"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="tb-postcode-body">
          {/* 지도 라이브러리가 지도 칸을 position: relative 로 바꾸므로, 자리 잡는 칸과 지도 칸을 나눈다 */}
          <div className="tb-pinmap-host">
            <div ref={host} className="tb-pinmap-map" />
          </div>
          {ready ? (
            <span className="tb-pinmap-pin" aria-hidden="true">
              <svg width="34" height="44" viewBox="0 0 34 44">
                <path
                  d="M17 43s15-14.6 15-26A15 15 0 0 0 2 17c0 11.4 15 26 15 26z"
                  fill="var(--tb-accent, #e8552b)"
                  stroke="#fff"
                  strokeWidth="2"
                />
                <circle cx="17" cy="17" r="5.5" fill="#fff" />
              </svg>
            </span>
          ) : (
            <em className="tb-postcode-wait">{err || '지도를 여는 중'}</em>
          )}
          {ready ? (
            <button
              type="button"
              className="tb-pinmap-loc"
              onClick={() => locate(true)}
              aria-label="내 위치로"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
              </svg>
            </button>
          ) : null}
        </div>
        <div className="tb-pinmap-foot">
          <p className="tb-pinmap-addr">
            {!at
              ? '지도를 움직여 핀을 매장 자리에 맞춰 주세요'
              : !cur
                ? '주소를 읽는 중'
                : (cur.addr ??
                  '이 자리의 주소를 읽지 못했어요 (좌표로 저장돼요)')}
          </p>
          {!phone ? (
            <p className="tb-pinmap-warn">
              PC 위치는 Wi-Fi로 추정해 수 km 틀릴 수 있어요. 지도에서 핀을 매장
              자리에 직접 맞추거나, 매장 안에서 휴대폰으로 정해 주세요.
            </p>
          ) : me && me.acc > 100 ? (
            <p className="tb-pinmap-warn">
              위치 오차가 커요 ({me.acc}m). 창가나 밖에서 내 위치 단추를 다시
              누르거나, 핀을 직접 맞춰 주세요.
            </p>
          ) : null}
          <p className="tb-pinmap-sub">
            {locMsg ||
              (me
                ? `내 위치 오차 약 ${me.acc}m${far != null && far >= 15 ? ` · 핀은 내 위치에서 ${far >= 1000 ? `${(far / 1000).toFixed(1)}km` : `${far}m`}` : ''}`
                : '지도를 움직여 핀을 매장 입구에 맞춰 주세요')}
          </p>
          <button
            type="button"
            className="tb-btn tb-btn-pri tb-pinmap-ok"
            disabled={!at || !ready}
            onClick={() =>
              at &&
              onPick({ lat: at.lat, lng: at.lng, address: cur?.addr ?? null })
            }
          >
            이 위치로 정하기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** 두 자리 사이 거리 (m) */
function dist(a: Pt, b: Pt) {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371e3;
}
