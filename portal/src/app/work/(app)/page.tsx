'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, toast } from '@the-besir/ui';
import { LoadFail } from '@/components/on';
import { BigDur, distanceM, dur, getFix, hm, kstToday, longDate, staffApi, useStaff, type Fix, type StaffStore } from '@/lib/staff';

/** 위치 정보 동의 (이 기기). 출퇴근 버튼을 누를 때만 위치를 읽는다 */
const CONSENT = 'kk.staff.geo-ok';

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

  /** 화면을 여는 동안 위치를 한 번 읽어 거리를 보여 준다 */
  const locate = useCallback(async () => {
    setFixErr('');
    try {
      setFix(await getFix());
    } catch (e) {
      setFixErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (consent && me && !watching.current) {
      watching.current = true;
      void locate();
    }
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

  const punch = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // 누를 때 위치를 새로 읽는다 (화면을 오래 열어 둔 사이 움직였을 수 있어서)
      const f = await getFix();
      setFix(f);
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
        ? { tone: 'wait', b: '위치 확인 중…' }
        : near?.dist == null
          ? { tone: 'warn', b: '매장 위치가 아직 없어요', s: '본사에 알려 주세요' }
          : {
              tone: inRange ? 'ok' : 'warn',
              b: `${near.s.name}까지 ${near.dist.toLocaleString('ko-KR')}m`,
              s: inRange ? '지금 찍을 수 있어요' : `${near.s.radiusM}m 안으로 가면 찍을 수 있어요`,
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
        <button type="button" className={`sw-loc is-${loc.tone}`} onClick={() => void locate()} aria-label="위치 다시 확인">
          <span className="sw-loc-ic">
            <Icon name={loc.tone === 'wait' ? 'refresh' : 'pin'} size={18} />
          </span>
          <span className="sw-loc-x">
            <b>{loc.b}</b>
            {loc.s ? <small>{loc.s}</small> : null}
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
        disabled={busy || !me.stores.length}
      >
        {busy ? (
          <>
            <span className="sw-spin" aria-hidden="true" />
            위치 확인 중…
          </>
        ) : (
          <>
            <Icon name={open ? 'logout' : 'clock'} size={20} />
            {open ? '퇴근하기' : '출근하기'}
          </>
        )}
      </button>

      <section className="sw-sec">
        <div className="sw-sec-h">
          <h2>오늘 기록</h2>
          {me.today.length ? <span>{me.today.length}번 · {dur(todayMin + openMin)}</span> : null}
        </div>
        <div className="sw-card" style={{ padding: 0 }}>
          {me.today.length ? (
            <ul className="sw-list">
              {me.today.map((p) => (
                <li key={p.id} className="sw-row">
                  <span className={`sw-row-ic ${p.outAt ? '' : 'is-on'}`}>
                    <Icon name="clock" size={18} />
                  </span>
                  <div className="sw-row-x">
                    <b>
                      {hm(p.inAt)} – {p.outAt ? hm(p.outAt) : '지금'}
                    </b>
                    <small>{storeName(me.stores, p.storeId)}</small>
                  </div>
                  <div className="sw-row-v">{p.outAt ? dur(p.minutes) : <span className="sw-tag is-on">근무 중</span>}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sw-empty">아직 오늘 기록이 없어요.</p>
          )}
        </div>
      </section>
    </div>
  );
}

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
