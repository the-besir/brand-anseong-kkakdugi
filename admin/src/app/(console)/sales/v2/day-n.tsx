'use client';

import { useRef, useState } from 'react';
import { Icon, toast, TbDelta, TbPanel, TbSelect, TbStepper, TbTag, TbTrendChart, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { KK_NONFOOD, LD_FROM, hAvg, hOf, ldSum, type HX } from '../day';
import {
  DOW, HR_FROM, addDays, addYm, dLabel, dailyOf, dayxOf, dow, fmt, hrsOf, kstHour, liveAgo, liveToday, man, storeOrder, sum, today, ymNow,
  type SalesData, type SetSub, type Sub,
} from '../sales-data';
import { SalesSk, salesStoresAll } from '../ui';
import { Won, ldModel } from './month';
import { LdRows } from './month-n';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 일매출 2차 시안: 월매출 2차와 같은 틀.
 *   오늘 실시간 → ① 이달 대표 숫자 + 일별 달력(사용자 선택 B, 2026-12-18) → ② 고른 날의 매장별 · 매출 구성 · 메뉴
 *   → ③ 시간대별 흐름 → ④ 점심 · 저녁 → 직접 입력 · 입력 내역(접힘)
 * 계산은 원본(day.tsx)과 같은 값. 금액은 만원 단위.
 * ===================================================================== */

type P = { data: SalesData; sub: Sub; set: SetSub };
/** 만원 값 → 1억 2,345만 (100만 아래는 소수 한 자리) */
const won1 = (v: number) => man(v >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
/** 원 → 만원 표기 */
const wonW = (v: number) => won1(v / 10_000);
const pct = (a: number, b: number) => (b ? (a / b - 1) * 100 : null);
const dayName = (d: string) => `${Number(d.slice(8))}일 (${DOW[dow(d)]})`;

/* ---------- 계산 (원본 SalesDayView 와 같은 값) ---------- */
function dayModel(data: SalesData, sub: Sub) {
  const cur = (sub.dsYm as string) || ymNow();
  if (data.days(cur) === undefined) return null;
  const [cy, cm] = cur.split('-').map(Number);
  const stf = (sub.dsSt as string) || '';
  const pym = addYm(cur, -1);
  const all = [...dailyOf(data, pym), ...dailyOf(data, cur)];
  const D0 = all.filter((r) => !stf || r.store === stf);
  const dayTot: Record<string, number> = {};
  const dayBy: Record<string, Record<string, number>> = {};
  D0.forEach((r) => {
    dayTot[r.date] = (dayTot[r.date] || 0) + r.amount;
    (dayBy[r.date] = dayBy[r.date] || {})[r.store] = (dayBy[r.date][r.store] || 0) + r.amount;
  });
  const last = new Date(cy, cm, 0).getDate();
  const mdays = Array.from({ length: last }, (_, i) => `${cur}-${String(i + 1).padStart(2, '0')}`);
  const liveD = new Set(D0.filter((r) => r.live).map((r) => r.date));
  const rec = mdays.filter((d) => dayTot[d]);
  const done = rec.filter((d) => !liveD.has(d));
  const tot = sum(rec.map((d) => dayTot[d]));
  // 전월 같은 기간: 이달 마지막 기록일까지
  const upto = rec.length ? Number(rec[rec.length - 1].slice(8)) : 0;
  const ptot = sum(Object.entries(dayTot).filter(([d]) => d.slice(0, 7) === pym && Number(d.slice(8)) <= upto).map(([, v]) => v));
  const td = today();
  const dsDay = (sub.dsDay as string) || '';
  const sel = dsDay && dsDay.slice(0, 7) === cur ? dsDay : rec[rec.length - 1] || (td.slice(0, 7) === cur ? td : mdays[0]);
  // 요일별 평균 (다 찬 날만)
  const w = [0, 0, 0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0, 0, 0];
  done.forEach((d) => { w[dow(d)] += dayTot[d]; n[dow(d)]++; });
  const wAvg = w.map((v, i) => (n[i] ? v / n[i] : 0));
  const wBest = Math.max(...wAvg) ? wAvg.indexOf(Math.max(...wAvg)) : -1;
  const best = done.slice().sort((a, b) => dayTot[b] - dayTot[a])[0];
  return { cur, cy, cm, pym, stf, all, D0, dayTot, dayBy, mdays, liveD, rec, done, tot, upto, ptot, sel, td, wAvg, wBest, best };
}
type DM = NonNullable<ReturnType<typeof dayModel>>;

/* ---------- 고르는 줄: 달 · 매장 ---------- */
function Controls({ m, data, set }: { m: DM; data: SalesData; set: SetSub }) {
  const names = salesStoresAll(data);
  const options: TbOption[] = [
    { value: '', label: '전체 매장' },
    ...names.map((n) => ({ value: n, label: storeShort(n), hint: data.stores?.find((s) => s.name === n)?.type === 'DIRECT' ? '직영' : undefined })),
  ];
  return (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" nextOff={m.cur >= ymNow()} onPrev={() => set({ dsYm: addYm(m.cur, -1), dsDay: '' })} onNext={() => set({ dsYm: addYm(m.cur, 1), dsDay: '' })}>
        {m.cy}년 {m.cm}월
      </TbStepper>
      {m.cur !== ymNow() ? (
        <button type="button" className="tb-btn" onClick={() => set({ dsYm: '', dsDay: '' })}>
          이번 달
        </button>
      ) : null}
      <TbSelect label="매장" value={m.stf} options={options} onChange={(v) => set({ dsSt: v })} searchable />
    </div>
  );
}

/* ---------- 매출 구성 (홀 · 배달 · 포장): 한 색 막대 셋 ---------- */
function Mix({ parts }: { parts: [string, number][] }) {
  const T = sum(parts.map((p) => p[1])) || 1;
  const mx = Math.max(1, ...parts.map((p) => p[1]));
  return (
    <div className="tb-mix">
      {parts.map(([n, v]) => (
        <div key={n} className="tb-mix-r">
          <span className="n">{n}</span>
          <span className="tb-st-b"><i style={{ width: `${((v / mx) * 100).toFixed(1)}%` }} /></span>
          <span className="v">{wonW(v)}</span>
          <span className="s">{Math.round((v / T) * 100)}%</span>
        </div>
      ))}
    </div>
  );
}
function TopMenu({ items }: { items: [string, number][] }) {
  if (!items.length) return <p className="tb-empty">아직 없어요</p>;
  return (
    <ol className="tb-top5">
      {items.map(([name, q], i) => (
        <li key={name}>
          <span className="i">{i + 1}</span>
          <span className="n">{name}</span>
          <span className="v">{fmt(q)}개</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- 오늘 실시간 ---------- */
function Live({ data }: { data: SalesData }) {
  const x = liveToday(data);
  const refresh = (
    <button type="button" className="tb-btn" onClick={() => data.reload('live')}>
      <Icon name="refresh" size={16} />
      새로고침
    </button>
  );
  if (data.live() === undefined)
    return (
      <TbPanel title="오늘 실시간 매출" note="불러오는 중이에요">
        <p className="tb-empty">실시간 매출을 불러오는 중이에요</p>
      </TbPanel>
    );
  if (!x)
    return (
      <TbPanel title={<><i className="tb-live-dot" />오늘 실시간 매출</>} note={kstHour() < 10 ? '10시부터 10분마다 POS에서 가져와요' : '데이터를 기다리는 중이에요'} actions={refresh}>
        <p className="tb-empty">아직 들어온 결제가 없어요</p>
      </TbPanel>
    );
  const top: Record<string, number> = {};
  x.S.forEach((s) => (s.topMenus || []).forEach(([mn, q]) => { top[mn] = (top[mn] || 0) + Number(q); }));
  const tops = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <TbPanel title={<><i className="tb-live-dot is-on" />오늘 실시간 매출</>} note={`POS ${x.S.length}곳 · ${liveAgo(x.at)} 업데이트`} actions={refresh}>
      <div className="tb-live">
        <div className="tb-live-k">
          <p className="l">결제 완료</p>
          <p className="v"><Won v={x.amt / 10_000} /></p>
          <p className="s">{fmt(x.cnt)}건 · 손님 {fmt(x.persons)}명{x.cnt ? ` · 객단가 ${fmt(Math.round(x.amt / Math.max(1, x.persons) / 100) * 100)}원` : ''}</p>
          {x.hasOpen ? (
            <>
              <p className="l">지금 주문 중 (아직 결제 전)</p>
              <p className="v2">{wonW(x.openAmt)}</p>
              <p className="s">{x.openCnt} / {x.tableCnt} 테이블 사용 중</p>
            </>
          ) : null}
        </div>
        <div>
          <h3 className="tb-h3">매출 구성</h3>
          <Mix parts={[['홀', x.hall], ['배달', x.dlv], ['포장', x.pack]]} />
        </div>
        <div>
          <h3 className="tb-h3">지금까지 많이 팔린 메뉴</h3>
          <TopMenu items={tops} />
        </div>
      </div>
    </TbPanel>
  );
}

/* ---------- ① 이달 대표 숫자 + 일별 흐름 ---------- */
function Calendar({ m, set }: { m: DM; set: SetSub }) {
  const lead = new Date(m.cy, m.cm - 1, 1).getDay();
  // 진하기는 이 달의 가장 낮은 날 ~ 가장 높은 날 사이에서 다섯 단계 (0부터 재면 거의 같은 색이 된다)
  const vs = m.done.map((d) => m.dayTot[d]);
  const lo = vs.length ? Math.min(...vs) : 0, hi = vs.length ? Math.max(...vs) : 1;
  const lv = (v: number) => (v ? Math.max(1, Math.min(5, 1 + Math.floor(((v - lo) / Math.max(1, hi - lo)) * 5 - 0.0001))) : 0);
  return (
    <div className="tb-cal" role="grid" aria-label={`${m.cm}월 달력`}>
      {DOW.map((x) => <span key={x} className="tb-cal-h" role="columnheader">{x}</span>)}
      {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
      {m.mdays.map((d) => {
        const v = m.dayTot[d] || 0;
        const live = m.liveD.has(d);
        return (
          <button
            key={d}
            type="button"
            className={`tb-cal-c h${live ? 0 : lv(v)} ${live ? 'is-live' : ''}`}
            aria-pressed={d === m.sel}
            onClick={() => set({ dsYm: m.cur, dsDay: d })}
            aria-label={`${dayName(d)} ${v ? won1(v) : '기록 없음'}${live ? ' (진행 중)' : ''}`}
          >
            <span className="d">{Number(d.slice(8))}{d === m.td ? <em>오늘</em> : null}</span>
            {v ? <b>{won1(v)}</b> : d < m.td ? <span className="x">기록 없음</span> : null}
          </button>
        );
      })}
    </div>
  );
}
function Hero({ m, set }: { m: DM; set: SetSub }) {
  const sv = m.dayTot[m.sel] || 0;
  const wv = m.dayTot[addDays(m.sel, -7)];
  const avg = m.done.length ? sum(m.done.map((d) => m.dayTot[d])) / m.done.length : 0;
  const liveDay = m.rec.find((d) => m.liveD.has(d));
  const pm = Number(m.pym.slice(5));
  return (
    <section className="tb-panel tb-hero">
      <div className="tb-hero-k">
        <p className="tb-hero-l">
          {m.cm}월 누적 매출{m.stf ? <TbTag>{storeShort(m.stf)}</TbTag> : null}
        </p>
        <p className="tb-hero-v">
          <Won v={m.tot} />
        </p>
        <p className="tb-hero-d">
          <TbDelta chip v={m.ptot ? pct(m.tot, m.ptot) : null} />
          {m.ptot ? <span>{pm}월 1~{m.upto}일 대비</span> : <span>전월 기록이 없어요</span>}
        </p>
        <dl className="tb-kv">
          <div>
            <dt>하루 평균</dt>
            <dd>{avg ? won1(avg) : '—'}</dd>
          </div>
          <div>
            <dt>가장 높은 날</dt>
            <dd>{m.best ? <><span>{dayName(m.best)}</span>{won1(m.dayTot[m.best])}</> : '—'}</dd>
          </div>
          <div>
            <dt>잘 되는 요일</dt>
            <dd>{m.wBest >= 0 ? <><span>{DOW[m.wBest]}요일 평균</span>{won1(m.wAvg[m.wBest])}</> : '—'}</dd>
          </div>
          {liveDay ? (
            <div>
              <dt>진행 중인 날</dt>
              <dd><span>{dayName(liveDay)}</span>{won1(m.dayTot[liveDay])}</dd>
            </div>
          ) : (
            <div>
              <dt>기록한 날</dt>
              <dd>{m.rec.length}일</dd>
            </div>
          )}
        </dl>
      </div>
      <div className="tb-hero-c">
        <header className="tb-sec-h">
          <h2>일별 달력</h2>
          <span className="tb-legend">
            <span>적음</span>
            <span className="tb-heat-leg">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={`h${k}`} />)}</span>
            <span>많음</span>
          </span>
          <div className="tb-sec-a">
            <span className="tb-readout">
              <b>{dayName(m.sel)}</b>
              {sv ? won1(sv) : '기록 없음'}
              {m.liveD.has(m.sel) && sv ? <span>진행 중</span> : wv && sv ? <><TbDelta v={pct(sv, wv)} /><span>지난주 같은 요일</span></> : null}
            </span>
          </div>
        </header>
        <Calendar m={m} set={set} />
      </div>
    </section>
  );
}

/* ---------- ② 고른 날: 매장별 · 매출 구성 · 메뉴 ---------- */
function Day({ m, data }: { m: DM; data: SalesData }) {
  const sel = m.sel;
  const by = m.dayBy[sel] || {};
  const wBy = m.dayBy[addDays(sel, -7)] || {};
  const dv = m.dayTot[sel] || 0;
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const mx = Math.max(1, ...rows.map((r) => r[1]));
  const R = dayxOf(data, sel.slice(0, 7)).filter((r) => r.date === sel && (!m.stf || r.store === m.stf));
  const X = R.length
    ? (() => {
        const o = { n: R.length, tot: 0, hall: 0, dlv: 0, pack: 0, top: {} as Record<string, number> };
        R.forEach((r) => {
          o.tot += r.tot; o.hall += r.hall + r.lunch; o.dlv += r.dlv; o.pack += r.pack;
          r.top.forEach(([mn, q]) => { o.top[mn] = (o.top[mn] || 0) + (Number(q) || 0); });
        });
        return { ...o, food: Object.entries(o.top).filter(([mn]) => !KK_NONFOOD.test(mn)).sort((a, b) => b[1] - a[1]).slice(0, 5) };
      })()
    : null;
  const live = m.liveD.has(sel);
  return (
    <TbPanel
      title={`${dLabel(sel)} 매장별 매출`}
      note={live ? '실시간 수집 값(잠정)이에요 · 아침 6시에 POS 확정 값으로 바뀌어요' : `${rows.length}곳 기록 · 위에서 날짜를 고르면 바뀌어요`}
    >
      <div className={X ? 'tb-dd' : ''}>
        {rows.length ? (
          <div className="tb-st tb-st-day" role="table" aria-label={`${dLabel(sel)} 매장별 매출`}>
            <div className="tb-st-h" role="row">
              <span role="columnheader" />
              <span role="columnheader">매장</span>
              <span role="columnheader">매출</span>
              <span role="columnheader" className="r" />
              <span role="columnheader" className="r">비중</span>
              <span role="columnheader" className="r">지난주 같은 요일</span>
            </div>
            {rows.map(([n, v], i) => (
              <div key={n} className="tb-st-r" role="row">
                <span className="tb-st-i" role="cell">{i + 1}</span>
                <span className="tb-st-n" role="cell">{storeShort(n)}</span>
                <span className="tb-st-b" role="cell"><i style={{ width: `${((v / mx) * 100).toFixed(1)}%` }} /></span>
                <span className="tb-st-v" role="cell">{won1(v)}</span>
                <span className="tb-st-s" role="cell">{dv ? `${Math.round((v / dv) * 100)}%` : ''}</span>
                <span className="tb-st-d" role="cell"><TbDelta chip v={wBy[n] ? pct(v, wBy[n]) : null} /></span>
              </div>
            ))}
          </div>
        ) : (
          <p className="tb-empty">이 날은 기록된 매출이 없어요</p>
        )}
        {X ? (
          <aside className="tb-dd-a">
            <h3 className="tb-h3">매출 구성 <span>POS {X.n}곳</span></h3>
            <Mix parts={[['홀', X.hall], ['배달', X.dlv], ['포장', X.pack]]} />
            {X.food.length ? (
              <>
                <h3 className="tb-h3">메뉴 TOP 5</h3>
                <TopMenu items={X.food} />
              </>
            ) : null}
          </aside>
        ) : null}
      </div>
    </TbPanel>
  );
}

/* ---------- ③ 시간대별: 곡선 둘 (고른 날 · 비교) ---------- */
function Hours({ m, data, sub, set }: { m: DM; data: SalesData; sub: Sub; set: SetSub }) {
  const [heat, setHeat] = useState(false);
  const { sel, cur, stf, cm, td } = m;
  const { rows, loading } = hrsOf(data, [addYm(cur, -2), addYm(cur, -1), cur, sel.slice(0, 7)].filter((v, i, a) => a.indexOf(v) === i));
  const mode = (sub.hrMode as string) || 'd';
  const wd = DOW[dow(sel)];
  const days = m.mdays.filter((d) => d < td);
  let X: HX | null, C: HX | null, ttl: string, cl: string;
  if (mode === 'w') { X = hAvg(rows, [1, 2, 3, 4].map((k) => addDays(sel, -7 * k)), stf); C = hOf(rows, sel, stf); ttl = `최근 4주 ${wd}요일 평균`; cl = dLabel(sel); }
  else if (mode === 'm') { X = hAvg(rows, days, stf); C = hOf(rows, sel, stf); ttl = `${cm}월 하루 평균${X ? ` (${X.days}일)` : ''}`; cl = dLabel(sel); }
  // 이 날: 전날과 비교 (2027-01-03 요청: 어제보다 오늘 얼마나 올랐는지)
  else { X = hOf(rows, sel, stf); C = hOf(rows, addDays(sel, -1), stf); ttl = dLabel(sel); cl = `전날 ${dLabel(addDays(sel, -1))}`; }
  const chips = (
    <div className="tb-chips" role="group" aria-label="비교 기준">
      {([['d', '이 날'], ['w', '요일 평균'], ['m', '월 평균']] as const).map(([k, n]) => (
        <button key={k} type="button" className="tb-chip" aria-pressed={mode === k} onClick={() => set({ hrMode: k })}>{n}</button>
      ))}
    </div>
  );
  const liveNow = mode === 'd' && sel === td && !!X?.live;
  const note = `${stf ? storeShort(stf) : 'POS 연동 매장'} · ${liveNow ? '오늘은 10~20분마다 모은 실시간 매출 기준 (내일 아침 POS 리포트로 바뀌어요)' : '키움포스 · 오케이포스 시간대 리포트'}`;
  if (!X || !sum(X.H))
    return (
      <TbPanel title="시간대별 매출" note={note} actions={chips}>
        <p className="tb-empty">
          {loading && !rows.length && cur >= HR_FROM
            ? '시간대 매출을 불러오는 중이에요'
            : stf === '청주지웰시티점'
              ? '청주지웰시티점은 POS 연동 전이라 시간대 매출이 없어요'
              : sel === td && mode === 'd'
                ? '오늘은 아직 모인 실시간 매출이 없어요. 가게가 문을 열고 결제가 생기면 10~20분마다 채워져요'
                : `이 날은 시간대 매출 기록이 없어요 (${Number(LD_FROM.slice(0, 4))}년 ${Number(LD_FROM.slice(5, 7))}월 1일부터 있어요)`}
        </p>
      </TbPanel>
    );
  const XX = X;
  let lo = 10, hi = 22;
  for (let i = 0; i < 24; i++) if (XX.H[i] > 0 || (C && C.H[i] > 0)) { lo = Math.min(lo, i); hi = Math.max(hi, i); }
  const hrs: number[] = [];
  for (let i = lo; i <= hi; i++) hrs.push(i);
  const T = sum(XX.H);
  const pk = hrs.reduce((a, i) => (XX.H[i] > XX.H[a] ? i : a), hrs[0]);
  const part = (a: number, b: number) => { let s = 0; for (let i = a; i <= b; i++) s += XX.H[i]; return s; };
  const lu = part(11, 14), dn = part(17, 23);
  const ct = sum(XX.C);
  const ctot = C ? sum(C.H) : 0;
  // 오늘: 전날 같은 시각까지와 비교 (지금 시간대는 지난 분만큼만)
  let sameT: { now: string; prev: number } | null = null;
  if (mode === 'd' && sel === td && C && ctot) {
    const h = kstHour();
    const mi = new Date().getMinutes();
    let p = 0;
    for (let i = 0; i < h; i++) p += C.H[i];
    p += (C.H[h] * mi) / 60;
    sameT = { now: `${h}시${mi ? ` ${mi}분` : ''}`, prev: p };
  }
  const ss = storeOrder(data.stores, Object.keys(XX.by)).filter((s) => sum(XX.by[s]) > 0);
  const hm = Math.max(1, ...ss.flatMap((s) => hrs.map((i) => XX.by[s][i])));
  const lv = (v: number) => (v ? Math.min(5, 1 + Math.floor((v / hm) * 5 - 0.0001)) : 0);
  const hv = (v: number) => { v = v / 10_000; return v >= 10 ? fmt(Math.round(v)) : v > 0 ? fmt(Math.round(v * 10) / 10, 1) : ''; };
  return (
    <TbPanel title="시간대별 매출" note={note} actions={chips}>
      <dl className="tb-hk">
        <div>
          <dt>{ttl}</dt>
          <dd>{wonW(T)}</dd>
          <dd className="s">
            {sameT ? (
              <>전날 {sameT.now}까지 {wonW(sameT.prev)} <TbDelta v={pct(T, sameT.prev)} /></>
            ) : C && ctot ? (
              <>{cl} {wonW(ctot)}{mode === 'd' ? <> <TbDelta v={pct(T, ctot)} /></> : null}</>
            ) : (
              '비교할 기록이 없어요'
            )}
          </dd>
          {mode === 'd' && (sameT ? sameT.prev : ctot) ? (
            <dd className="s">
              {(() => {
                const d = T - (sameT ? sameT.prev : ctot);
                return d >= 0 ? `전날보다 ${wonW(d)} 더 팔았어요` : `전날보다 ${wonW(-d)} 덜 팔았어요`;
              })()}
            </dd>
          ) : null}
        </div>
        <div>
          <dt>가장 바쁜 시간</dt>
          <dd>{pk}시</dd>
          <dd className="s">{wonW(XX.H[pk])} · 하루의 {Math.round((XX.H[pk] / T) * 100)}%</dd>
        </div>
        <div>
          <dt>점심 11~14시</dt>
          <dd>{Math.round((lu / T) * 100)}%</dd>
          <dd className="s">{wonW(lu)}</dd>
        </div>
        <div>
          <dt>저녁 17시부터</dt>
          <dd>{Math.round((dn / T) * 100)}%</dd>
          <dd className="s">{wonW(dn)}{ct ? ` · 결제 ${fmt(Math.round(ct))}건` : ''}</dd>
        </div>
      </dl>
      <div className="tb-hours">
        <span className="tb-legend">
          <span><i className="tb-key tb-key-cur" />{ttl}</span>
          {C && ctot ? <span><i className="tb-key tb-key-prev" />{cl}</span> : null}
        </span>
        <TbTrendChart
          points={hrs.map((i) => ({ label: `${i}시`, cur: XX.H[i] / 10_000 || null, prev: C && C.H[i] ? C.H[i] / 10_000 : null }))}
          curName={ttl}
          prevName={cl}
          selected={hrs.indexOf(pk)}
          onSelect={() => {}}
          format={won1}
          formatAxis={(v) => `${fmt(Math.round(v))}만`}
          height={240}
          smooth
        />
      </div>
      {!stf && ss.length > 1 ? (
        <>
          {heat ? (
            <div className="tb-subsec">
              <div className="tb-subsec-h">
                <h3>매장별 시간대 <span className="tb-heat-leg">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={`h${k}`} />)}</span></h3>
              </div>
              <div className="tb-tw">
                <table className="tb-table tb-table-mx is-heat">
                  <thead>
                    <tr>
                      <th className="pin-l">매장</th>
                      {hrs.map((i) => <th key={i} className="r">{i}시</th>)}
                      <th className="r pin-r1">합계</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ss.map((s) => (
                      <tr key={s}>
                        <td className="pin-l">{storeShort(s)}</td>
                        {hrs.map((i) => <td key={i} className={`r h${lv(XX.by[s][i])}`}>{hv(XX.by[s][i])}</td>)}
                        <td className="r b pin-r1">{hv(sum(XX.by[s]))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
          <button type="button" className={`tb-more ${heat ? 'is-open' : ''}`} aria-expanded={heat} onClick={() => setHeat((v) => !v)}>
            매장별 시간대 {heat ? '접기' : '펼쳐 보기'}
            <Icon name="chevD" size={16} />
          </button>
        </>
      ) : null}
    </TbPanel>
  );
}

/* ---------- ④ 점심 · 저녁: 월매출 2차와 같은 줄 ---------- */
function LunchDinner({ m, data, set }: { m: DM; data: SalesData; set: SetSub }) {
  const { M, loading } = ldModel(data, m.stf);
  const days = m.mdays.filter((d) => M[d] && d <= m.td);
  const o = ldSum(M, (d) => d.slice(0, 7) === m.cur);
  const title = '점심 · 저녁';
  const note = `${m.stf ? storeShort(m.stf) : 'POS 연동 매장'} · 16시 전 결제는 점심, 16시부터는 저녁`;
  if (!days.length)
    return (
      <TbPanel title={title} note={note}>
        <p className="tb-empty">{loading ? '점심 · 저녁 매출을 불러오는 중이에요' : `이 달은 시간대 매출 기록이 없어요 (${Number(LD_FROM.slice(0, 4))}년 ${Number(LD_FROM.slice(5, 7))}월부터 있어요)`}</p>
      </TbPanel>
    );
  const sd = M[m.sel] ? m.sel : days[days.length - 1];
  const s = ldSum(M, (d) => d === sd);
  const stores = storeOrder(data.stores, Object.keys(s.by)).filter((k) => s.by[k][0] + s.by[k][1] > 0);
  const share = (a: number) => `전체의 ${Math.round((a / (o.l + o.d)) * 100)}%`;
  return (
    <TbPanel title={title} note={note}>
      <dl className="tb-ldk">
        <div>
          <dt><i className="tb-sw tb-sw-a" />{m.cm}월 점심</dt>
          <dd>{wonW(o.l)}</dd>
          <dd className="s">{share(o.l)}</dd>
        </div>
        <div>
          <dt><i className="tb-sw tb-sw-b" />{m.cm}월 저녁</dt>
          <dd>{wonW(o.d)}</dd>
          <dd className="s">{share(o.d)}</dd>
        </div>
        <div>
          <dt>점심 + 저녁</dt>
          <dd>{wonW(o.l + o.d)}</dd>
          <dd className="s">{o.n}일 · 하루 평균 {wonW((o.l + o.d) / o.n)}</dd>
        </div>
      </dl>
      <div className="tb-subsec">
        <div className="tb-subsec-h">
          <h3>일별</h3>
        </div>
        <LdRows
          first="날짜"
          rows={days.slice().reverse().map((d) => ({
            key: d,
            head: <>{Number(d.slice(8))}일<em>{DOW[dow(d)]}{d === m.td ? ' · 진행 중' : ''}</em></>,
            l: M[d].l, d: M[d].d, on: d === sd, pick: () => set({ dsYm: m.cur, dsDay: d }),
          }))}
          total={{ key: 'tot', head: `${m.cm}월 합계`, l: o.l, d: o.d, n: o.n }}
        />
      </div>
      {m.stf || stores.length < 2 ? null : (
        <div className="tb-subsec">
          <div className="tb-subsec-h">
            <h3>{dLabel(sd)} 매장별</h3>
          </div>
          <LdRows first="매장" rows={stores.map((k) => ({ key: k, head: storeShort(k), l: s.by[k][0], d: s.by[k][1] }))} />
        </div>
      )}
    </TbPanel>
  );
}

/* ---------- 직접 입력 · 입력 내역 (접힘) ---------- */
function Input({ m, data }: { m: DM; data: SalesData }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const rows = m.D0.filter((r) => r.date.slice(0, 7) === m.cur).reverse();
  const openStores = (data.stores || []).filter((s) => s.status !== 'CLOSED');
  const save = async () => {
    const f = ref.current;
    if (!f) return;
    const v: Record<string, string> = {};
    f.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[name]').forEach((el) => { v[el.name] = el.value.trim(); });
    const a = Number(v.amount);
    if (!v.date || !v.store || !isFinite(a) || a <= 0) return toast('날짜 · 매장 · 매출을 확인하세요');
    setSaving(true);
    try {
      await api('sales/daily', { body: { storeId: v.store, date: v.date, total: Math.round(a * 10000), note: v.note || undefined } });
      data.reload('d' + v.date.slice(0, 7));
      toast('시트에 기록했습니다');
    } catch (e) {
      toast('실패: ' + (e as Error).message, 4000);
    } finally {
      setSaving(false);
    }
  };
  return (
    <TbPanel title="직접 입력 · 입력 내역" note={`POS 연동이 안 된 매장만 직접 넣어요 · ${m.cm}월 기록 ${rows.length}건`}>
      {open ? (
        <>
          <div className="tb-form" ref={ref}>
            <label><span>날짜</span><DayDate key={m.sel} init={m.sel} /></label>
            <label>
              <span>매장</span>
              <select name="store">{openStores.map((s) => <option key={s.id} value={s.id}>{storeShort(s.name)}</option>)}</select>
            </label>
            <label><span>매출 (만원)</span><input name="amount" inputMode="decimal" placeholder="예: 185" /></label>
            <label><span>메모</span><input name="note" placeholder="선택" /></label>
            <button type="button" className="tb-btn tb-btn-pri" disabled={saving} onClick={save}>구글 시트에 기록</button>
          </div>
          <div className="tb-tw tb-log">
            <table className="tb-table">
              <thead>
                <tr><th>날짜</th><th>매장</th><th className="r">매출</th><th>메모</th><th>입력 시각</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.date + r.storeId}>
                    <td>{dayName(r.date)}</td><td>{storeShort(r.store)}</td><td className="r">{won1(r.amount)}</td><td>{r.note || ''}</td><td>{r.at || (r.live ? '실시간' : '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      <button type="button" className={`tb-more ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? '접기' : '입력하기 · 내역 보기'}
        <Icon name="chevD" size={16} />
      </button>
    </TbPanel>
  );
}

export function DayN({ data, sub, set }: P) {
  const m = dayModel(data, sub);
  if (!m) return <SalesSk table label="일매출을 불러오는 중" />;
  return (
    <div className="tb-stack tb-sales">
      <Controls m={m} data={data} set={set} />
      {m.cur === ymNow() ? <Live data={data} /> : null}
      <Hero m={m} set={set} />
      <Day m={m} data={data} />
      <Hours m={m} data={data} sub={sub} set={set} />
      <LunchDinner m={m} data={data} set={set} />
      <Input m={m} data={data} />
    </div>
  );
}

/** 직접 입력 폼의 날짜 칸: 2차 날짜 고르기 + 숨은 name=date 칸 (폼은 [name] 으로 값을 읽는다) */
function DayDate({ init }: { init: string }) {
  const [v, setV] = useState(init);
  return <DateField name="date" ariaLabel="날짜" value={v} onChange={setV} />;
}
