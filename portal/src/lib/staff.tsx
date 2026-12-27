'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

/**
 * 직원(알바) 화면 /work 의 server 호출. 점주 화면과 로그인이 따로라 /api/staff/* 중계(쿠키 kk_staff)를 쓴다.
 * 로그인이 풀렸으면 직원 로그인 화면으로 보낸다
 */
export async function staffApi<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(`/api/staff/${path.replace(/^\//, '')}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
  });
  if (r.status === 401 && !path.startsWith('session/') && typeof window !== 'undefined') {
    window.location.href = '/work/login';
  }
  if (!r.ok) {
    let msg = `요청을 처리하지 못했어요. (${r.status})`;
    try {
      const j = (await r.json()) as { message?: string | string[] };
      if (j.message) msg = Array.isArray(j.message) ? j.message[0] : j.message;
    } catch {}
    throw new Error(msg);
  }
  const text = await r.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export interface StaffStore {
  id: string;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  radiusM: number;
}
export interface StaffMe {
  name: string;
  wage: number;
  stores: StaffStore[];
  open: { id: string; storeId: string; inAt: string } | null;
  today: { id: string; storeId: string; inAt: string; outAt: string | null; minutes: number }[];
}

const Ctx = createContext<{ me: StaffMe | null; err: string; reload: () => void }>({ me: null, err: '', reload: () => {} });

export function StaffProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<StaffMe | null>(null);
  const [err, setErr] = useState('');
  const loaded = useRef(false);
  const reload = useCallback(() => {
    staffApi<StaffMe>('me')
      .then((m) => {
        loaded.current = true;
        setMe(m);
        setErr('');
      })
      // 이미 받은 게 있으면 잠깐 끊겨도 화면을 그대로 둔다 (다음에 다시 받는다)
      .catch((e: Error) => !loaded.current && setErr(e.message));
  }, []);
  useEffect(reload, [reload]);
  // 매장 위치 · 반경은 본사가 언제든 바꿀 수 있다: 앱으로 돌아올 때, 켜 둔 동안 1분마다 다시 받는다
  useEffect(() => {
    const onShow = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onShow);
    const t = setInterval(onShow, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      clearInterval(t);
    };
  }, [reload]);
  return <Ctx.Provider value={{ me, err, reload }}>{children}</Ctx.Provider>;
}

export const useStaff = () => useContext(Ctx);

export async function staffLogout() {
  await staffApi('session/logout', { method: 'POST' }).catch(() => undefined);
  window.location.href = '/work/login';
}

/** 두 좌표 사이 거리(m). 서버 src/attend/pay.ts distanceM 과 같은 식 (화면 안내용, 판단은 서버가) */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export interface Fix {
  lat: number;
  lng: number;
  acc: number;
  mock?: boolean;
  at: number;
}

/**
 * 지금 위치. 직원 앱(네이티브)이 window.kkLocation 을 넣어 주면 그것을 쓴다 (가짜 위치 여부까지 알려 줌).
 * 브라우저에서는 navigator.geolocation
 */
export function getFix(): Promise<Fix> {
  const w = window as unknown as { kkLocation?: () => Promise<Omit<Fix, 'at'>> };
  if (w.kkLocation) return w.kkLocation().then((f) => ({ ...f, at: Date.now() }));
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('이 휴대폰(브라우저)은 위치를 쓸 수 없어요.'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }),
      (e) => no(new Error(geoErr(e))),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

export function geoErr(e: GeolocationPositionError) {
  if (e.code === e.PERMISSION_DENIED)
    return '위치 권한이 꺼져 있어요. 휴대폰 설정에서 이 앱(브라우저)의 위치를 "앱 사용 중 허용"으로 바꿔 주세요.';
  if (e.code === e.TIMEOUT) return '위치를 찾는 데 시간이 오래 걸려요. 창가나 밖에서 다시 해 주세요.';
  return '위치를 찾지 못했어요. 위치(GPS)가 켜져 있는지 확인해 주세요.';
}

/** 한국 시간 'HH:mm' */
export const hm = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' });

/** 분 → '7시간 30분' */
export const dur = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
};

/** 오늘(한국) 'YYYY-MM-DD' */
export const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

const WD = ['일', '월', '화', '수', '목', '금', '토'];

/** 'YYYY-MM-DD' → 날 · 요일 (날짜 배지) */
export function dayParts(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  const w = d.getUTCDay();
  return { m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: WD[w], sun: w === 0, sat: w === 6 };
}

/** 'YYYY-MM-DD' → '12월 24일 목요일' */
export function longDate(day: string) {
  const p = dayParts(day);
  return `${p.m}월 ${p.d}일 ${p.wd}요일`;
}

/** 분 → 숫자는 크게, 단위는 작게 (예: 1시간 23분) */
export function BigDur({ min }: { min: number }) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return (
    <>
      {h ? (
        <>
          {h}
          <small>시간</small>
        </>
      ) : null}
      {h && !m ? null : (
        <>
          {m}
          <small>분</small>
        </>
      )}
    </>
  );
}
