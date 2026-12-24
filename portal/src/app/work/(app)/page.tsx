'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '@the-besir/ui';
import { LoadFail, PageH, Sec, St } from '@/components/on';
import { dLabel } from '@/lib/format';
import { distanceM, dur, getFix, hm, kstToday, staffApi, useStaff, type Fix, type StaffStore } from '@/lib/staff';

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
  if (!me || consent === null) return <div className="on-pg" aria-busy="true" />;

  const agree = () => {
    try {
      localStorage.setItem(CONSENT, '1');
    } catch {}
    setConsent(true);
  };

  if (!consent)
    return (
      <div className="on-pg">
        <PageH title="위치 정보 동의" />
        <div className="on-hero wk-consent">
          <p>
            출근 · 퇴근을 누를 때 <b>매장 근처에 있는지</b> 확인하려고 지금 위치를 읽어요.
          </p>
          <dl className="wk-kv">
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
          <p className="on-cap">동의하지 않으면 출퇴근을 앱으로 찍을 수 없어요. 그때는 매장 관리자에게 말해 주세요.</p>
        </div>
        <button type="button" className="tb-btn tb-btn-pri wk-big" onClick={agree}>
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

  return (
    <div className="on-pg">
      <PageH title="출퇴근" sub={`${dLabel(today)} · ${me.name}님`} />

      <div className={`on-hero wk-hero ${open ? 'is-on' : ''}`}>
        <div className="on-hero-l">{open ? '근무 중' : '출근 전'}</div>
        <div className="on-hero-v">
          {open ? (
            <>
              {dur(openMin)}
              <small> 째</small>
            </>
          ) : todayMin ? (
            <>
              {dur(todayMin)}
              <small> 일했어요</small>
            </>
          ) : (
            '오늘도 힘내요'
          )}
        </div>
        <div className="on-hero-s">{open ? `${hm(open.inAt)} 출근 · ${storeName(me.stores, open.storeId)}` : '매장 근처에서 출근을 눌러 주세요'}</div>
        <div className="wk-where">
          {!me.stores.length ? (
            <St tone="danger">일하는 매장이 없어요 · 매장 관리자에게 말해 주세요</St>
          ) : fixErr ? (
            <St tone="danger">{fixErr}</St>
          ) : !fix ? (
            <St tone="neutral">위치 확인 중…</St>
          ) : near?.dist == null ? (
            <St tone="warning">매장 위치가 아직 없어요 · 본사에 알려 주세요</St>
          ) : (
            <St tone={inRange ? 'success' : 'warning'}>
              {near.s.name}까지 {near.dist.toLocaleString('ko-KR')}m {inRange ? '· 찍을 수 있어요' : `· ${near.s.radiusM}m 안에서 찍어요`}
            </St>
          )}
          <button type="button" className="tb-btn tb-btn-text is-s" onClick={() => void locate()}>
            위치 다시 확인
          </button>
        </div>
      </div>

      <button
        type="button"
        className={`tb-btn tb-btn-pri wk-big ${open ? 'is-out' : ''}`}
        onClick={() => void punch()}
        disabled={busy || !me.stores.length}
      >
        {busy ? '위치 확인 중…' : open ? '퇴근하기' : '출근하기'}
      </button>

      <Sec title="오늘 기록" note={me.today.length ? `${me.today.length}번 · ${dur(todayMin + openMin)}` : undefined}>
        {me.today.length ? (
          <ul className="on-list">
            {me.today.map((p) => (
              <li key={p.id} className="on-li">
                <div className="on-li-x">
                  <div className="on-li-n">
                    {hm(p.inAt)} ~ {p.outAt ? hm(p.outAt) : '근무 중'}
                  </div>
                  <div className="on-li-s">{storeName(me.stores, p.storeId)}</div>
                </div>
                <div className="on-li-v">{p.outAt ? dur(p.minutes) : <St tone="success">근무 중</St>}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="on-empty">아직 오늘 기록이 없어요.</p>
        )}
      </Sec>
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
