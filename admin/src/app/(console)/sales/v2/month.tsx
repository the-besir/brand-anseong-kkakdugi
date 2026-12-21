'use client';

import { useState, type ReactNode } from 'react';
import { Icon, TbDelta, TbSection, TbSelect, TbStats, TbStepper, TbTag, type TbOption } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { LD_CUT, LD_FROM, ldSum, type LdDay, type LdSum } from '../day';
import { addYm, fmt, hrsOf, man, monthTot, storeOrder, sum, ymNow, type SalesData, type SetSub, type Sub } from '../sales-data';
import { SalesSk, salesStoresAll } from '../ui';

/* =====================================================================
 * 월매출 (리뉴얼). 계산은 기존 month.tsx · day.tsx(LdCard) 와 같고 모양만 새로 만든다.
 *  - MonthA: 조절 줄 → 숫자 띠 → 월별 차트 + 그 달 매장 순위 → 점심 · 저녁 → 매장 × 월 표
 * 금액은 모두 만원 단위로 다룬다.
 * ===================================================================== */

type P = { data: SalesData; sub: Sub; set: SetSub };
const thisYear = () => Number(ymNow().slice(0, 4));
export const pad2 = (n: number) => String(n).padStart(2, '0');

/** "184억 4,026만" 에서 단위 글자(억 · 만)만 한 단계 작게 */
export function Won({ v }: { v: number | null | undefined }) {
  if (v == null || !isFinite(v) || !v) return <>—</>;
  return (
    <>
      {man(Math.round(v))
        .split(/(억|만)/)
        .map((s, i) => (s === '억' || s === '만' ? <span key={i} className="tb-u">{s}</span> : s))}
    </>
  );
}
/** 좁은 칸용 짧은 금액: 10억 이상은 16.6억, 아래는 14,100만 (작은 값은 억으로 줄이면 달마다 같아 보인다) */
export const shortWon = (v: number) => (v >= 100_000 ? (v / 10_000).toFixed(1) + '억' : fmt(Math.round(v)) + '만');
/** 부호가 붙은 퍼센트: +2.5% · −0.1% */
export const signed = (p: number, d = 1) => (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(d) + '%';

/* ---------- 계산 (기존 SalesMonthView 와 같은 값) ---------- */
export function monthModel(data: SalesData, sub: Sub) {
  const cy = Number(sub.dsY || thisYear());
  const stf = (sub.dsSt as string) || '';
  const yNow = thisYear();
  const mNow = Number(ymNow().slice(5, 7));
  const MM = data.monthly(cy);
  const PP = data.monthly(cy - 1);
  if (MM === undefined) return null;
  const M = Array.from({ length: 12 }, (_, i) => monthTot(MM, cy, i, stf));
  const Pv = Array.from({ length: 12 }, (_, i) => monthTot(PP, cy - 1, i, stf));
  const vals = M.map((x) => (x ? x.tot : 0));
  const tot = sum(vals);
  const cnt = vals.filter((v) => v > 0).length;
  // 전년 비교는 두 해 모두 월매출이 확정된 달끼리만
  const both = (i: number) => !!M[i] && !!Pv[i] && M[i]!.src === 'm' && Pv[i]!.src === 'm';
  const ptot = sum(Pv.map((x, i) => (both(i) ? x!.tot : 0)));
  const ctot = sum(M.map((x, i) => (both(i) ? x!.tot : 0)));
  const bi = vals.indexOf(Math.max(...vals));
  const sel = sub.dsMi != null && sub.dsMy === cy ? Number(sub.dsMi) : cy === yNow ? mNow - 1 : 11;
  const live = (i: number) => cy === yNow && i + 1 === mNow;
  const future = (i: number) => cy > yNow || (cy === yNow && i + 1 > mNow);
  const by: [string, number][] = (MM?.rows || [])
    .map((r) => [r.name, (r.months[sel] || 0) / 10_000] as [string, number])
    .filter((x) => x[1] > 0 && (!stf || x[0] === stf))
    .sort((a, b) => b[1] - a[1]);
  return {
    cy, stf, yNow, mNow, MM, PP, M, Pv, vals, tot, cnt, both, ptot, bi, sel, live, future, by,
    yoyAll: ptot ? (ctot / ptot - 1) * 100 : null,
    /** 전년과 비교한 달의 범위: "1~11월끼리" */
    cmp: (() => {
      const ix = M.map((_, i) => i).filter(both);
      if (!ix.length) return '';
      return ix.length === 1 ? `${ix[0] + 1}월끼리` : ix[ix.length - 1] - ix[0] + 1 === ix.length ? `${ix[0] + 1}~${ix[ix.length - 1] + 1}월끼리` : `확정된 ${ix.length}개월끼리`;
    })(),
    yoy: (i: number) => (both(i) && Pv[i]!.tot ? (M[i]!.tot / Pv[i]!.tot - 1) * 100 : null),
  };
}
export type Model = NonNullable<ReturnType<typeof monthModel>>;

/* ---------- 조절 줄: 언제(연도) → 어디(매장). 아래 모든 내용에 적용된다 ---------- */
export function Controls({ m, data, set }: { m: Model; data: SalesData; set: SetSub }) {
  const names = salesStoresAll(data);
  const options: TbOption[] = [
    { value: '', label: '전체 매장' },
    ...names.map((n) => ({ value: n, label: storeShort(n), hint: data.stores?.find((s) => s.name === n)?.type === 'DIRECT' ? '직영' : undefined })),
  ];
  return (
    <div className="tb-ctl">
      <TbStepper prev="이전 해" next="다음 해" nextOff={m.cy >= m.yNow} onPrev={() => set({ dsY: m.cy - 1 })} onNext={() => set({ dsY: m.cy + 1 })}>
        {m.cy}년
      </TbStepper>
      <TbSelect label="매장" value={m.stf} options={options} onChange={(v) => set({ dsSt: v })} searchable />
    </div>
  );
}

/* ---------- 숫자 띠 ---------- */
function Summary({ m }: { m: Model }) {
  return (
    <TbStats
      items={[
        { label: `${m.cy}년 누적`, value: <Won v={m.tot} />, sub: `${m.cnt}개월 기록` },
        { label: '월 평균', value: <Won v={m.cnt ? m.tot / m.cnt : null} />, sub: m.stf ? storeShort(m.stf) : '전체 매장' },
        { label: '최고 월', value: m.tot ? `${m.bi + 1}월` : '—', sub: m.tot ? man(Math.round(m.vals[m.bi])) : undefined },
        {
          label: '전년 같은 기간',
          value: m.yoyAll == null ? '—' : signed(m.yoyAll),
          tone: m.yoyAll == null || Math.abs(m.yoyAll) < 0.05 ? undefined : m.yoyAll > 0 ? 'up' : 'down',
          sub: m.ptot ? `${m.cmp} · ${m.cy - 1}년 ${man(Math.round(m.ptot))}` : '비교할 기록이 없어요',
        },
      ]}
    />
  );
}

/* ---------- 월별 차트: 막대 아래에 같은 달의 값과 전년비가 정렬된다 ---------- */
function MonthChart({ m, set }: { m: Model; set: SetSub }) {
  const mx = Math.max(1, ...m.vals, ...m.Pv.map((x, i) => (m.both(i) ? x!.tot : 0)));
  const toDaily = (i: number) => set({ sales: 'daily', dsYm: `${m.cy}-${pad2(i + 1)}`, dsDay: '' });
  return (
    <TbSection
      title="월별 매출"
      note="달을 누르면 아래에 그 달의 매장별 매출이 나와요"
      actions={
        <>
          <span className="tb-legend">
            <span><i className="tb-sw tb-sw-bar" />{m.cy}년</span>
            <span><i className="tb-sw tb-sw-line" />{m.cy - 1}년</span>
          </span>
          <button type="button" className="tb-btn tb-btn-text" onClick={() => toDaily(m.sel)}>
            {m.sel + 1}월 일별 매출
            <Icon name="chevR" size={16} />
          </button>
        </>
      }
    >
      <div className="tb-mchart">
        {m.vals.map((v, i) => {
          const yoy = m.yoy(i);
          const prev = m.both(i) ? m.Pv[i]!.tot : 0;
          const lab = `${i + 1}월 ${v ? man(Math.round(v)) : '기록 없음'}`;
          return (
            <button
              key={i}
              type="button"
              className={`tb-mcol ${m.live(i) ? 'is-live' : ''}`}
              aria-pressed={i === m.sel}
              aria-label={lab}
              title={lab}
              disabled={!v}
              onClick={() => set({ dsMy: m.cy, dsMi: i })}
              onDoubleClick={() => toDaily(i)}
            >
              <span className="tb-mcol-plot">
                {v ? <i className="tb-mcol-bar" style={{ height: `${Math.max(2, (v / mx) * 100).toFixed(1)}%` }} /> : null}
                {prev ? <i className="tb-mcol-prev" style={{ bottom: `${((prev / mx) * 100).toFixed(1)}%` }} /> : null}
              </span>
              <span className="tb-mcol-m">{i + 1}월</span>
              <span className="tb-mcol-v">{v ? shortWon(v) : m.future(i) ? '' : '—'}</span>
              <span className="tb-mcol-d">{m.live(i) && v ? '진행 중' : yoy != null ? <TbDelta v={yoy} /> : ''}</span>
            </button>
          );
        })}
      </div>
    </TbSection>
  );
}

/* ---------- 고른 달의 매장 순위: 이름 · 막대 · 값이 한 줄에. 세 단으로 위에서 아래로 읽는다 ---------- */
function MonthRank({ m }: { m: Model }) {
  const st = sum(m.by.map((x) => x[1]));
  const bm = Math.max(1, ...m.by.map((x) => x[1]));
  return (
    <TbSection
      title={`${m.sel + 1}월 매장별 매출`}
      note={`합계 ${man(Math.round(st))} · 단위 만원 · ${m.live(m.sel) ? '진행 중이라 일매출을 더한 값' : '월매출 표 기준'}`}
    >
      {m.by.length ? (
        <ol className="tb-rank" style={{ gridTemplateRows: `repeat(${Math.ceil(m.by.length / 3)}, auto)` }}>
          {m.by.map(([n, v], i) => (
            <li key={n}>
              <span className="tb-rank-i">{i + 1}</span>
              <span className="tb-rank-n">{storeShort(n)}</span>
              <span className="tb-rank-b"><i style={{ width: `${((v / bm) * 100).toFixed(1)}%` }} /></span>
              <span className="tb-rank-v">{fmt(Math.round(v))}</span>
              <span className="tb-rank-p">{st ? ((v / st) * 100).toFixed(1) : '0.0'}%</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="tb-empty">이 달은 기록이 없어요</p>
      )}
    </TbSection>
  );
}

/* ---------- 점심 · 저녁 (기존 LdCard kind="m" 과 같은 값) ---------- */
export function ldModel(data: SalesData, stf: string) {
  const yms: string[] = [];
  for (let ym = LD_FROM.slice(0, 7); ym <= ymNow(); ym = addYm(ym, 1)) yms.push(ym);
  const { rows, loading } = hrsOf(data, yms);
  const M: Record<string, LdDay> = {};
  rows.forEach((x) => {
    if (stf && x.store !== stf) return;
    let l = 0, d = 0;
    x.h.forEach((v, i) => { if (i >= 6 && i < LD_CUT) l += v; else d += v; });
    if (!l && !d) return;
    const o = M[x.date] || (M[x.date] = { l: 0, d: 0, by: {} });
    o.l += l; o.d += d; o.by[x.store] = [l, d];
  });
  return { M, loading };
}
/** 원 → 만원. 100만 아래는 소수 한 자리 */
export const manOf = (won: number) => { const v = won / 10_000; return v >= 100 ? fmt(Math.round(v)) : fmt(Math.round(v * 10) / 10, 1); };

function LdBar({ l, d, mx }: { l: number; d: number; mx: number }) {
  const t = l + d;
  if (!t) return null;
  const lp = Math.round((l / t) * 100);
  return (
    <span className="tb-ld">
      <span className="tb-ld-r">{lp} : {100 - lp}</span>
      <span className="tb-ld-b" style={{ width: `${Math.max(8, (t / mx) * 100).toFixed(1)}%` }} role="img" aria-label={`점심 ${lp}% 저녁 ${100 - lp}%`}>
        <i className="l" style={{ width: `${lp}%` }} />
        <i className="d" />
      </span>
    </span>
  );
}

function LdTable({ first, rows, total }: { first: string; rows: { key: string; head: ReactNode; l: number; d: number; n?: number; on?: boolean; pick?: () => void }[]; total?: { head: string; l: number; d: number; n?: number } }) {
  const mx = Math.max(1, ...rows.map((r) => r.l + r.d));
  const avg = (l: number, d: number, n?: number) => (n ? manOf((l + d) / n) : '');
  return (
    <div className="tb-tw">
      <table className="tb-table tb-table-ld">
        <thead>
          <tr>
            <th className="l">{first}</th>
            <th>점심</th>
            <th>저녁</th>
            <th>합계</th>
            <th>일평균</th>
            <th className="l tb-ld-h">점심 : 저녁</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`${r.on ? 'is-on' : ''} ${r.pick ? 'is-pick' : ''}`} onClick={r.pick}>
              <td className="l">{r.head}</td>
              <td>{manOf(r.l)}</td>
              <td>{manOf(r.d)}</td>
              <td className="b">{manOf(r.l + r.d)}</td>
              <td>{avg(r.l, r.d, r.n)}{r.n ? <span className="tb-cell-s"> · {r.n}일</span> : null}</td>
              <td className="l"><LdBar l={r.l} d={r.d} mx={mx} /></td>
            </tr>
          ))}
          {total ? (
            <tr className="tot">
              <td className="l">{total.head}</td>
              <td>{manOf(total.l)}</td>
              <td>{manOf(total.d)}</td>
              <td>{manOf(total.l + total.d)}</td>
              <td>{avg(total.l, total.d, total.n)}{total.n ? <span className="tb-cell-s"> · {total.n}일</span> : null}</td>
              <td className="l"><LdBar l={total.l} d={total.d} mx={total.l + total.d} /></td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function LunchDinner({ m, data, set }: { m: Model; data: SalesData; set: SetSub }) {
  const { M, loading } = ldModel(data, m.stf);
  const ms = Array.from({ length: 12 }, (_, i) => ({ i, x: ldSum(M, (d) => d.slice(0, 7) === `${m.cy}-${pad2(i + 1)}`) })).filter((o) => o.x.n);
  const o: LdSum = ldSum(M, (d) => d.slice(0, 4) === String(m.cy));
  const sm = ms.find((x) => x.i === m.sel);
  const pct = (a: number, t: number) => (t ? `전체의 ${Math.round((a / t) * 100)}%` : '');
  const title = '월별 점심 · 저녁';
  const note = `${m.stf ? storeShort(m.stf) : 'POS 연동 매장'} · 단위 만원 · 점심은 16시 전 결제, 저녁은 16시부터`;
  if (!ms.length)
    return (
      <TbSection title={title} note={note}>
        <p className="tb-empty">{loading ? '점심 · 저녁 매출을 불러오는 중이에요' : `이 기간은 시간대 매출 기록이 없어요 (${Number(LD_FROM.slice(0, 4))}년 ${Number(LD_FROM.slice(5, 7))}월부터 있어요)`}</p>
      </TbSection>
    );
  const stores = sm ? storeOrder(data.stores, Object.keys(sm.x.by)).filter((s) => sm.x.by[s][0] + sm.x.by[s][1] > 0) : [];
  return (
    <TbSection
      title={title}
      note={note}
      actions={
        <span className="tb-legend">
          <span><i className="tb-sw tb-sw-l" />점심</span>
          <span><i className="tb-sw tb-sw-d" />저녁</span>
        </span>
      }
    >
      <TbStats
        size="s"
        items={[
          { label: `${m.cy}년 점심`, value: <Won v={o.l / 10_000} />, sub: pct(o.l, o.l + o.d) },
          { label: `${m.cy}년 저녁`, value: <Won v={o.d / 10_000} />, sub: pct(o.d, o.l + o.d) },
          { label: '점심 + 저녁', value: <Won v={(o.l + o.d) / 10_000} />, sub: o.n ? `${o.n}일 · 일평균 ${man(Math.round((o.l + o.d) / o.n / 1000) / 10)}` : undefined },
        ]}
      />
      <LdTable
        first="월"
        rows={ms.slice().reverse().map(({ i, x }) => ({
          key: String(i),
          head: <>{i + 1}월{m.live(i) ? <span className="tb-cell-s"> 진행 중</span> : null}</>,
          l: x.l, d: x.d, n: x.n, on: i === m.sel, pick: () => set({ dsMy: m.cy, dsMi: i }),
        }))}
        total={{ head: `${m.cy}년 합계`, l: o.l, d: o.d, n: o.n }}
      />
      {!m.stf && (
        <div className="tb-subsec">
          <div className="tb-subsec-h">
            <h3>{sm ? `${m.sel + 1}월 매장별` : '매장별'}</h3>
            <div className="tb-chips" role="group" aria-label="월 고르기">
              {ms.map(({ i }) => (
                <button key={i} type="button" className="tb-chip" aria-pressed={i === m.sel} onClick={() => set({ dsMy: m.cy, dsMi: i })}>
                  {i + 1}월
                </button>
              ))}
            </div>
          </div>
          {sm && stores.length > 1 ? (
            <LdTable first="매장" rows={stores.map((s) => ({ key: s, head: storeShort(s), l: sm.x.by[s][0], d: sm.x.by[s][1], n: sm.x.by[s][2] }))} />
          ) : (
            <p className="tb-empty">{m.sel + 1}월은 시간대 매출 기록이 없어요. 위에서 월을 골라 주세요.</p>
          )}
        </div>
      )}
    </TbSection>
  );
}

/* ---------- 매장 한 줄: 열두 달(만원) · 합계 · 전년비 (기존 SalesMonthTable 과 같은 값) ---------- */
const nn = (a: (number | null)[]) => a.filter((x): x is number => x != null);
export function storeRows(m: Model, data: SalesData) {
  const w = (v: number | null) => (v == null ? null : v / 10_000);
  return (m.MM?.rows || []).map((r, order) => {
    const ms = r.months.map(w);
    const t = sum(nn(ms));
    const pr = m.PP?.rows.find((x) => x.name === r.name);
    const cnt = nn(ms).length;
    const pt = pr ? sum(nn(pr.months.slice(0, cnt).map(w))) : null;
    const st = data.stores?.find((s) => s.id === r.id);
    return { r, order, ms, t, yoy: pt ? (t / pt - 1) * 100 : null, st, closed: r.status === 'CLOSED' ? st?.closeNote || '폐업' : '', firstNull: ms.findIndex((x) => x == null) };
  });
}

/* ---------- 매장 × 월 표: 이름 열과 합계 · 전년비 열은 붙박이 ---------- */
type SortKey = 'order' | 'total' | number;
export function Matrix({ m, data, set, heat }: { m: Model; data: SalesData; set: SetSub; heat?: boolean }) {
  // 시안 B(heat): 칸 바탕 밝기로 높낮이를 보이고, 머리글을 누르면 그 열로 줄을 세운다
  const [sort, setSort] = useState<SortKey>(heat ? 'total' : 'order');
  const [scope, setScope] = useState<'row' | 'all'>('row');
  const S = m.MM;
  const title = `${m.cy}년 매장별 월매출`;
  if (!S || !S.rows.length)
    return (
      <TbSection title={title}>
        <p className="tb-empty">{m.cy}년은 매장별 월매출 표가 없어요 (키움포스 일매출만 있어요)</p>
      </TbSection>
    );
  const rows = storeRows(m, data);
  const tot = Array.from({ length: 12 }, (_, k) => { const v = nn(rows.map((x) => x.ms[k])); return v.length ? sum(v) : null; });
  const sorted = rows.slice().sort((a, b) => (sort === 'order' ? a.order - b.order : sort === 'total' ? b.t - a.t : (b.ms[sort] ?? -1) - (a.ms[sort] ?? -1)));
  // 밝기 단계(1~5). 진행 중인 달은 다 차지 않은 값이라 기준에서 뺀다
  const done = (k: number) => !m.live(k);
  const range = (a: (number | null)[]) => { const v = nn(a.filter((_, k) => done(k))); return v.length ? [Math.min(...v), Math.max(...v)] : [0, 0]; };
  const allR = range(rows.flatMap((x) => x.ms.map((v, k) => (done(k) ? v : null))));
  const step = (v: number | null, k: number, [lo, hi]: number[]) => (!heat || v == null || !done(k) || hi <= lo ? 0 : 1 + Math.round(((v - lo) / (hi - lo)) * 4));
  const head = (k: SortKey, label: ReactNode, cls = '') =>
    heat ? (
      <th className={cls} aria-sort={sort === k ? 'descending' : undefined}>
        <button type="button" className="tb-th" onClick={() => { setSort(sort === k ? 'order' : k); if (typeof k === 'number') set({ dsMy: m.cy, dsMi: k }); }}>
          {label}
          <svg className="tb-th-s" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true"><path d="M1 2.5h6L4 7z" /></svg>
        </button>
      </th>
    ) : (
      <th className={cls}>{label}</th>
    );
  const totalRow = (
    <tr className="tot">
      <td className="l pin-l">{heat ? '전체' : '합계'}</td>
      {tot.map((v, k) => <td key={k} className={`${m.live(k) ? 'now' : ''} ${heat ? `h${step(v, k, range(tot))}` : ''}`}>{v == null ? '' : fmt(v)}</td>)}
      <td className="pin-r2">{fmt(sum(nn(tot)))}</td>
      <td className="pin-r1"><TbDelta v={m.yoyAll} /></td>
    </tr>
  );
  const liveNow = m.cy === m.yNow;
  return (
    <TbSection
      title={title}
      note={`단위 만원${liveNow ? ` · ${m.mNow}월은 진행 중` : ''}${heat ? ' · 달 이름을 누르면 그 달 순서로 세워요' : ''}`}
      actions={
        heat ? (
          <>
            <span className="tb-legend"><span>낮음</span><span className="tb-heat-leg">{[1, 2, 3, 4, 5].map((s) => <i key={s} className={`h${s}`} />)}</span><span>높음</span></span>
            <div className="tb-chips" role="group" aria-label="색 기준">
              <button type="button" className="tb-chip" aria-pressed={scope === 'row'} onClick={() => setScope('row')}>매장 안에서</button>
              <button type="button" className="tb-chip" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>전체에서</button>
            </div>
          </>
        ) : undefined
      }
    >
      <div className="tb-tw">
        <table className={`tb-table tb-table-mx ${heat ? 'is-heat' : ''}`}>
          <thead>
            <tr>
              {head('order', '매장', 'l pin-l')}
              {Array.from({ length: 12 }, (_, k) => <FragmentTh key={k}>{head(k, `${k + 1}월`, m.live(k) ? 'now' : '')}</FragmentTh>)}
              {head('total', '합계', 'pin-r2')}
              <th className="pin-r1">전년비</th>
            </tr>
          </thead>
          <tbody>
            {heat ? totalRow : null}
            {sorted.map((x, i) => {
              const rg = scope === 'row' ? range(x.ms) : allR;
              return (
                <tr key={x.r.id} className={m.stf === x.r.name ? 'is-on' : ''}>
                  <td className="l pin-l">
                    {heat && sort !== 'order' ? <span className="tb-rank-i">{i + 1}</span> : null}
                    {storeShort(x.r.name)}
                    {x.st?.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
                  </td>
                  {x.ms.map((v, k) => (
                    <td key={k} className={`${m.live(k) ? 'now' : ''} ${heat ? `h${step(v, k, rg)}` : ''}`}>
                      {v == null ? (x.closed && k === x.firstNull ? <span className="tb-cell-s">{x.closed}</span> : '') : fmt(v)}
                    </td>
                  ))}
                  <td className="pin-r2 b">{fmt(x.t)}</td>
                  <td className="pin-r1"><TbDelta v={x.yoy} /></td>
                </tr>
              );
            })}
            {heat ? null : totalRow}
          </tbody>
        </table>
      </div>
    </TbSection>
  );
}
/** 머리글 칸을 map 안에서 key 와 함께 쓰기 위한 껍데기 */
function FragmentTh({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/* ---------- 시안 A: 관습대로 ---------- */
export function MonthA({ data, sub, set }: P) {
  const m = monthModel(data, sub);
  if (!m) return <SalesSk label="월매출을 불러오는 중" />;
  return (
    <>
      <Controls m={m} data={data} set={set} />
      <Summary m={m} />
      <MonthChart m={m} set={set} />
      {m.stf ? null : <MonthRank m={m} />}
      <Matrix m={m} data={data} set={set} />
      <LunchDinner m={m} data={data} set={set} />
    </>
  );
}

