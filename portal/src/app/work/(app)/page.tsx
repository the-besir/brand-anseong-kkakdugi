'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, toast } from '@the-besir/ui';
import { LoadFail } from '@/components/on';
import { BigDur, distanceM, dur, getFix, hm, kstToday, longDate, staffApi, useStaff, type Fix, type StaffStore } from '@/lib/staff';

/** 위치 정보 동의 (이 기기). 출퇴근 버튼을 누를 때만 위치를 읽는다 */
const CONSENT = 'kk.staff.geo-ok';
/** 이보다 오차가 크면 서버가 받지 않는다 (server staff.service MAX_ACC 와 같게) */
const MAX_ACC = 200;
/** 이만큼 안에 읽은 위치면 출퇴근을 누를 때 다시 읽지 않고 쓴다 (아이폰은 새로 읽는 데 몇 초 ~ 10초 걸려서) */
const FRESH_MS = 30_000;

/**
 * 직원 앱 첫 화면: 매장까지 거리 · [출근] / [퇴근].
 * 판단은 서버가 한다(반경 · 가짜 위치 · 오차). 화면 거리는 안내용
 */
export default function PunchPage() {
  const { me, err, reload } = useStaff();
  const [fix, setFix] = useState<Fix | null>(null);
  const [fixErr, setFixErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState<boolean | null>(null);
  const [now, setNow] = useState(Date.now());
  const watching = useRef(false);
  /** 위치를 읽는 중 (다시 확인 버튼이 돌게) */
  const [locating, setLocating] = useState(false);
  /** 늦게 온 이전 결과가 새 결과를 덮지 않게 */
  const seq = useRef(0);
  /** 누른 확인이 진행 중이면 자동 확인이 끼어들지 않게 */
  const manualBusy = useRef(false);

  useEffect(() => {
    try {
      setConsent(localStorage.getItem(CONSENT) === '1');
    } catch {
      setConsent(false);
    }
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  /**
   * 위치를 읽어 거리를 보여 준다. manual 은 사람이 위치 줄을 눌렀을 때:
   * 읽는 동안 아이콘이 돌고, 끝나면 결과를 토스트로 알려 준다 (거리가 같으면 화면이 그대로라 안 눌린 것처럼 보여서)
   */
  const locate = useCallback(async (manual = false) => {
    if (!manual && manualBusy.current) return;
    manualBusy.current = manual;
    const n = ++seq.current;
    // 20초마다 자동으로 읽을 때는 조용히, 누른 때만 돈다
    setLocating(manual);
    try {
      const f = await getFix();
      if (n !== seq.current) return;
      setFix(f);
      setFixErr('');
      if (manual) toast('위치를 다시 확인했어요');
    } catch (e) {
      if (n !== seq.current) return;
      setFixErr((e as Error).message);
      if (manual) toast((e as Error).message);
    } finally {
      if (n === seq.current) {
        setLocating(false);
        manualBusy.current = false;
      }
    }
  }, []);
  useEffect(() => {
    if (consent && me && !watching.current) {
      watching.current = true;
      void locate();
    }
  }, [consent, me, locate]);
  // 화면을 보고 있는 동안 20초마다 위치를 다시 읽는다 (매장에 들어서면 버튼이 켜지게)
  useEffect(() => {
    if (!consent || !me) return;
    const t = setInterval(() => document.visibilityState === 'visible' && void locate(), 20_000);
    return () => clearInterval(t);
  }, [consent, me, locate]);

  if (err) return <LoadFail msg={err} retry={reload} />;
  if (!me || consent === null) return <div className="sw-pg" aria-busy="true" />;

  const agree = () => {
    try {
      localStorage.setItem(CONSENT, '1');
    } catch {}
    setConsent(true);
  };

  if (!consent)
    return (
      <div className="sw-pg">
        <div className="sw-card sw-consent">
          <span className="sw-consent-ic">
            <Icon name="pin" size={24} />
          </span>
          <h2>출퇴근할 때 위치를 확인해요</h2>
          <p>
            출근 · 퇴근을 누를 때 <b>매장 근처에 있는지</b> 확인하려고 지금 위치를 읽어요.
          </p>
          <dl className="sw-kv">
            <div>
              <dt>읽는 때</dt>
              <dd>출퇴근 화면을 열거나 버튼을 누를 때만</dd>
            </div>
            <div>
              <dt>남기는 것</dt>
              <dd>누른 순간의 위치 · 매장까지 거리</dd>
            </div>
            <div>
              <dt>쓰는 곳</dt>
              <dd>출퇴근 기록 확인 · 급여 계산</dd>
            </div>
            <div>
              <dt>보관</dt>
              <dd>근로 기록 보존 기간(3년) 동안</dd>
            </div>
          </dl>
          <p className="sw-note">동의하지 않으면 출퇴근을 앱으로 찍을 수 없어요. 그때는 매장 관리자에게 말해 주세요.</p>
        </div>
        <button type="button" className="sw-punch" onClick={agree}>
          동의하고 시작하기
        </button>
      </div>
    );

  const open = me.open;
  const near = nearest(me.stores, fix, open?.storeId);
  const inRange = near && near.dist != null ? near.dist <= near.s.radiusM : null;

  // 오차가 크면 대략적인 위치다 (휴대폰의 '정확한 위치'가 꺼져 있으면 몇 km 씩 어긋난다)
  const acc = fix ? Math.round(fix.acc) : null;
  const rough = acc != null && acc > MAX_ACC;

  // 반경 안이고 위치가 정확할 때만 누를 수 있다 (서버도 같은 조건으로만 받는다)
  const canPunch = !!me.stores.length && inRange === true && !rough;

  const punch = async () => {
    if (busy || !canPunch) return;
    setBusy(true);
    try {
      // 방금 읽은 위치가 있으면 바로 쓴다. 오래됐으면 새로 읽는다 (화면을 오래 열어 둔 사이 움직였을 수 있어서)
      const fresh = fix && Date.now() - fix.at < FRESH_MS && fix.acc <= MAX_ACC ? fix : null;
      const f = fresh ?? (await getFix());
      seq.current++;
      manualBusy.current = false;
      setLocating(false);
      setFix(f);
      setFixErr('');
      const body = { lat: f.lat, lng: f.lng, acc: Math.round(f.acc), mock: f.mock, storeId: open ? undefined : near?.s.id };
      if (open) {
        const r = await staffApi<{ minutes: number }>('punch/out', { body });
        toast(`퇴근했어요 · 오늘 ${dur(r.minutes)} 일했어요`);
      } else {
        const r = await staffApi<{ storeName: string }>('punch/in', { body });
        toast(`${r.storeName} 출근했어요`);
      }
      reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const today = kstToday();
  const todayMin = me.today.reduce((s, p) => s + p.minutes, 0);
  const openMin = open ? Math.max(0, Math.floor((now - new Date(open.inAt).getTime()) / 60_000)) : 0;

  // 위치 줄: 상태 · 큰 글 · 작은 글
  const loc: { tone: 'ok' | 'warn' | 'bad' | 'wait'; b: string; s?: string } = !me.stores.length
    ? { tone: 'bad', b: '일하는 매장이 없어요', s: '매장 관리자에게 말해 주세요' }
    : fixErr
      ? { tone: 'bad', b: '위치를 확인하지 못했어요', s: fixErr }
      : !fix
        ? { tone: 'wait', b: '위치 확인 중' }
        : near?.dist == null
          ? { tone: 'warn', b: '매장 위치가 아직 없어요', s: '본사에 알려 주세요' }
          : rough
            ? {
                tone: 'bad',
                b: `위치가 정확하지 않아요 (오차 약 ${meters(acc!)})`,
                s: '휴대폰 설정에서 이 앱의 위치를 "정확한 위치" 켬으로 바꾼 뒤 다시 확인해 주세요',
              }
            : {
                tone: inRange ? 'ok' : 'warn',
                b: `${near.s.name}까지 ${near.dist.toLocaleString('ko-KR')}m`,
                s: `${inRange ? '지금 찍을 수 있어요' : `${near.s.radiusM}m 안으로 가면 찍을 수 있어요`} · 오차 ${meters(acc!)}`,
              };

  return (
    <div className="sw-pg">
      <header className="sw-head">
        <div>
          <p className="sw-eyebrow">{longDate(today)}</p>
          <h1 className="sw-title">{open ? '지금 근무 중이에요' : `${me.name}님, 오늘도 힘내요`}</h1>
        </div>
      </header>

      <section className={`sw-card sw-clock ${open ? 'is-on' : ''}`}>
        <div className="sw-clock-top">
          <span className={`sw-chip ${open ? 'is-on' : ''}`}>
            <i aria-hidden="true" />
            {open ? '근무 중' : '출근 전'}
          </span>
          <span className="sw-clock-store">{open ? storeName(me.stores, open.storeId) : me.stores.map((s) => s.name).join(' · ')}</span>
        </div>
        <div className="sw-clock-l">{open ? '일한 시간' : todayMin ? '오늘 일한 시간' : '지금 시각'}</div>
        <div className="sw-clock-v">{open ? <BigDur min={openMin} /> : todayMin ? <BigDur min={todayMin} /> : hm(new Date(now))}</div>
        <div className="sw-clock-s">{open ? `${hm(open.inAt)}에 출근했어요` : '매장 근처에서 출근을 눌러 주세요'}</div>
        <button
          type="button"
          className={`sw-loc is-${loc.tone} ${locating ? 'is-locating' : ''}`}
          onClick={() => {
            if (locating) return;
            reload(); // 매장 위치가 바뀌었을 수 있어서 같이 받는다
            void locate(true);
          }}
          aria-label="위치 다시 확인"
          aria-busy={locating}
        >
          <span className="sw-loc-ic">
            <Icon name={loc.tone === 'wait' ? 'refresh' : 'pin'} size={18} />
          </span>
          <span className="sw-loc-x">
            <b>{loc.b}</b>
            {locating && loc.tone !== 'wait' ? <small>위치를 다시 읽고 있어요</small> : loc.s ? <small>{loc.s}</small> : null}
          </span>
          {loc.tone !== 'wait' ? (
            <span className="sw-loc-re">
              <Icon name="refresh" size={16} />
            </span>
          ) : null}
        </button>
      </section>

      <button
        type="button"
        className={`sw-punch ${open ? 'is-out' : ''} ${busy ? 'is-busy' : ''}`}
        onClick={() => void punch()}
        disabled={busy || !canPunch}
      >
        {busy ? (
          <>
            <span className="sw-spin" aria-hidden="true" />
            {open ? '퇴근하는 중' : '출근하는 중'}
          </>
        ) : (
          <>
            <Icon name={open ? 'logout' : 'clock'} size={20} />
            {open ? '퇴근하기' : '출근하기'}
          </>
        )}
      </button>

    </div>
  );
}

/** 1,000m 이상은 km 로 */
const meters = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`);

const storeName = (stores: StaffStore[], id: string) => stores.find((s) => s.id === id)?.name ?? '';

/** 가장 가까운 매장 (퇴근이면 출근한 매장) */
function nearest(stores: StaffStore[], fix: Fix | null, openStore?: string) {
  const list = openStore ? stores.filter((s) => s.id === openStore) : stores;
  if (!list.length) return null;
  const withD = list.map((s) => ({
    s,
    dist: fix && s.lat != null && s.lng != null ? distanceM({ lat: fix.lat, lng: fix.lng }, { lat: s.lat, lng: s.lng }) : null,
  }));
  return withD.sort((a, b) => (a.dist ?? 1e12) - (b.dist ?? 1e12))[0];
}
