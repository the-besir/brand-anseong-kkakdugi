'use client';

import { useState } from 'react';
import { Icon, TbDelta, TbPanel, TbSelect, TbSpark, TbTag, type TbOption } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { fmt, man, monthTot, sum, today, type Monthly, type SalesData, type SetSub, type Sub } from '../sales-data';
import { SalesSk, salesStoresAll } from '../ui';
import { Won, monthModel, shortWon, storeRows, type Model } from './month';
import { LunchDinner } from './month-n';

/* =====================================================================
 * 연매출 2차: 월매출 2차와 같은 틀.
 *   ① 고른 해 큰 숫자 | 해마다 연도 막대
 *   ② 고른 해 매장별 (연도별 흐름선 · 막대 · 월 평균 · 전년비), 연도별 숫자 표는 펼쳐야 나온다
 *   ③ 점심 · 저녁 (월매출과 같은 부품, 고른 해 기준)
 * 고른 해는 월매출과 같은 값(dsY)을 쓴다. 금액은 만원 단위.
 * ===================================================================== */

type P = { data: SalesData; sub: Sub; set: SetSub };
const won = (v: number) => man(Math.round(v));

type Yr = { y: number; v: number[]; src: ('m' | 'd' | '')[]; t: number; n: number; M: Monthly | null; yoy: number | null };

/** 기록이 있는 해마다 합계. 전년 비교는 두 해 모두 월매출이 확정된 달끼리 (기존 연매출과 같은 계산) */
function yearsModel(data: SalesData, m: Model) {
  const ys = data.monthly(m.yNow)?.years || [];
  let loading = data.monthly(m.yNow) === undefined;
  const base = ys.map((y) => {
    const M = data.monthly(y);
    if (M === undefined) loading = true;
    const ms = Array.from({ length: 12 }, (_, i) => monthTot(M, y, i, m.stf));
    const v = ms.map((x) => (x ? x.tot : 0));
    return { y, v, src: ms.map((x) => (x ? x.src : '')) as Yr['src'], t: sum(v), n: v.filter((x) => x > 0).length, M: M ?? null };
  });
  const Y: Yr[] = base
    .map((o) => {
      const pv = base.find((q) => q.y === o.y - 1);
      const idx = pv ? o.v.map((_, i) => i).filter((i) => o.src[i] === 'm' && pv.src[i] === 'm') : [];
      const p = sum(idx.map((i) => pv!.v[i]));
      return { ...o, yoy: p ? (sum(idx.map((i) => o.v[i])) / p - 1) * 100 : null };
    })
    .filter((o) => o.t > 0);
  return { Y, loading };
}

/* ---------- 조절 줄: 매장만. 해는 아래 칸 · 막대에서 고른다 ---------- */
function Controls({ m, data, set }: { m: Model; data: SalesData; set: SetSub }) {
  const options: TbOption[] = [
    { value: '', label: '전체 매장' },
    ...salesStoresAll(data).map((n) => ({ value: n, label: storeShort(n), hint: data.stores?.find((s) => s.name === n)?.type === 'DIRECT' ? '직영' : undefined })),
  ];
  return (
    <div className="tb-ctl">
      <TbSelect label="매장" value={m.stf} options={options} onChange={(v) => set({ dsSt: v })} searchable />
    </div>
  );
}

/* ---------- ① 왼쪽: 고른 해 매출 ---------- */
function YearK({ m, Y, data }: { m: Model; Y: Yr[]; data: SalesData }) {
  const live = m.cy === m.yNow;
  const done = m.vals.filter((v, i) => v > 0 && !m.live(i));
  const pv = Y.find((o) => o.y === m.cy - 1);
  const open = storeRows(m, data).filter((x) => x.t > 0).length;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        {m.cy}년 매출{live ? <TbTag tone="accent">진행 중</TbTag> : null}{m.stf ? <TbTag>{storeShort(m.stf)}</TbTag> : null}
      </p>
      <p className="tb-hero-v">
        <Won v={m.tot} />
      </p>
      <p className="tb-hero-d">
        {m.yoyAll != null ? (
          <><TbDelta chip v={m.yoyAll} /><span>{m.cmp === '1~12월끼리' ? '전년 대비' : `전년 ${m.cmp.replace('끼리', '')} 대비`}</span></>
        ) : (
          <span>{pv ? '전년과 비교할 달이 없어요' : '첫 기록 연도'}</span>
        )}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>월 평균</dt>
          <dd>{done.length ? won(sum(done) / done.length) : '—'}</dd>
        </div>
        <div>
          <dt>가장 높은 달</dt>
          <dd>{m.tot ? <><span>{m.bi + 1}월</span>{won(m.vals[m.bi])}</> : '—'}</dd>
        </div>
        {!m.stf ? (
          <div>
            <dt>매출이 있는 매장</dt>
            <dd>{open}곳</dd>
          </div>
        ) : null}
        <div>
          <dt>{m.cy - 1}년 전체</dt>
          <dd>{pv ? won(pv.t) : '—'}</dd>
        </div>
      </dl>
    </div>
  );
}

function Head({ m, set }: { m: Model; set: SetSub }) {
  return (
    <header className="tb-sec-h">
      <h2>해마다</h2>
      <div className="tb-sec-a">
        <button type="button" className="tb-btn" onClick={() => set({ sales: 'month', dsY: m.cy })}>
          {m.cy}년 월별로 보기
          <Icon name="chevR" size={16} />
        </button>
      </div>
    </header>
  );
}

/** 진행 중인 해의 연말 예상: 다 찬 달 + 이번 달을 지금 속도로 채운 값 */
function projected(o: Yr) {
  const mi = Number(today().slice(5, 7)) - 1;
  const d = Number(today().slice(8));
  const dim = new Date(o.y, mi + 1, 0).getDate();
  return sum(o.v.filter((_, i) => i !== mi)) + (o.v[mi] / Math.max(1, d)) * dim;
}

/* ---------- ① 오른쪽: 연도 막대 (사용자 선택 B, 2026-12-18). 높이 = 그 해 합계, 고른 해는 진한 주홍 ----------
 * 진행 중인 해는 지금까지를 채운 막대 + 연말 예상까지 점선 상자 (사용자 선택 C) */
function YearBars({ m, Y, set }: { m: Model; Y: Yr[]; set: SetSub }) {
  const cur = Y.find((o) => o.y === m.yNow);
  const proj = cur ? projected(cur) : 0;
  const mx = Math.max(1, ...Y.map((o) => o.t), proj);
  const h = (v: number) => `${Math.max(2, (v / mx) * 100).toFixed(1)}%`;
  return (
    <div className="tb-hero-c">
      <Head m={m} set={set} />
      <div className="tb-ybar" role="group" aria-label="해마다 매출">
        {Y.map((o) => {
          const live = o.y === m.yNow;
          return (
            <button
              key={o.y}
              type="button"
              className={`tb-ybar-c ${live ? 'is-live' : ''}`}
              aria-pressed={o.y === m.cy}
              onClick={() => set({ dsY: o.y })}
              aria-label={`${o.y}년 ${won(o.t)}${live ? ' (진행 중)' : ''}${live && proj ? ` 연말 예상 ${won(proj)}` : ''}${o.yoy != null ? ` 전년 같은 기간 대비 ${o.yoy.toFixed(1)}%` : ''}`}
            >
              <span className="v">{shortWon(o.t)}</span>
              <span className="b">
                {live && proj ? (
                  <i className="p" style={{ height: h(proj) }}>
                    <u style={{ height: `${((o.t / proj) * 100).toFixed(1)}%` }} />
                  </i>
                ) : (
                  <i style={{ height: h(o.t) }} />
                )}
              </span>
              <span className="y">{o.y}{live ? <em>진행 중</em> : null}</span>
              <span className="d">
                {live && proj ? `예상 ${shortWon(proj)}` : o.yoy != null ? <TbDelta v={o.yoy} /> : o.n < 12 ? `${o.n}개월` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Hero({ m, Y, data, set }: { m: Model; Y: Yr[]; data: SalesData; set: SetSub }) {
  return (
    <TbPanel className="tb-hero">
      <YearK m={m} Y={Y} data={data} />
      <YearBars m={m} Y={Y} set={set} />
    </TbPanel>
  );
}

/* ---------- ② 매장별: 고른 해 매출. 흐름선은 해마다 합계 ---------- */
function Stores({ m, Y, data }: { m: Model; Y: Yr[]; data: SalesData }) {
  const [open, setOpen] = useState(false);
  const rows = storeRows(m, data).filter((x) => x.t > 0).sort((a, b) => b.t - a.t);
  if (!rows.length) return null;
  const all = sum(rows.map((x) => x.t));
  const mx = Math.max(1, ...rows.map((x) => x.t));
  const ys = Y.filter((o) => o.y <= m.cy);
  const yearOf = (name: string, o: Yr) => {
    const r = o.M?.rows.find((x) => x.name === name);
    const v = r ? sum(r.months.filter((x): x is number => x != null)) / 10_000 : 0;
    return v || null;
  };
  const live = m.cy === m.yNow;
  return (
    <TbPanel title={`${m.cy}년 매장별 매출`} note={`${rows.length}개 매장 · 합계 ${won(all)}${live ? ' · 진행 중' : ''}`}>
      <div className="tb-st" role="table" aria-label={`${m.cy}년 매장별 매출`}>
        <div className="tb-st-h" role="row">
          <span role="columnheader" />
          <span role="columnheader">매장</span>
          <span role="columnheader">{ys[0]?.y}~{m.cy} 흐름</span>
          <span role="columnheader">{m.cy}년 매출</span>
          <span role="columnheader" className="r" />
          <span role="columnheader" className="r">비중</span>
          <span role="columnheader" className="r">월 평균</span>
          <span role="columnheader" className="r">전년비</span>
        </div>
        {rows.map((x, i) => {
          const name = storeShort(x.r.name);
          const n = x.ms.filter((v, k) => v != null && !m.live(k)).length;
          const done = sum(x.ms.filter((v, k): v is number => v != null && !m.live(k)));
          const first = ys.findIndex((o) => yearOf(x.r.name, o) != null);
          return (
            <div key={x.r.id} className="tb-st-r" role="row">
              <span className="tb-st-i" role="cell">{i + 1}</span>
              <span className="tb-st-n" role="cell">
                {name}
                {x.st?.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
                {ys[first]?.y === m.cy ? <TbTag tone="accent">새 매장</TbTag> : null}
                {x.closed ? <TbTag>{x.closed}</TbTag> : null}
              </span>
              <span role="cell">
                <TbSpark values={ys.map((o) => (o.y === m.yNow ? null : yearOf(x.r.name, o)))} at={live ? undefined : ys.length - 1} label={`${name} 해마다 흐름`} variant="line" />
              </span>
              <span className="tb-st-b" role="cell"><i style={{ width: `${((x.t / mx) * 100).toFixed(1)}%` }} /></span>
              <span className="tb-st-v" role="cell">{won(x.t)}</span>
              <span className="tb-st-s" role="cell">{((x.t / all) * 100).toFixed(1)}%</span>
              <span className="tb-st-t" role="cell">{n ? won(done / n) : '—'}</span>
              <span className="tb-st-d" role="cell"><TbDelta chip v={x.yoy} /></span>
            </div>
          );
        })}
      </div>
      {open ? <YearTable m={m} Y={ys} names={rows.map((x) => x.r.name)} yearOf={yearOf} /> : null}
      <button type="button" className={`tb-more ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        연도별 숫자 표 {open ? '접기' : '펼쳐 보기'}
        <Icon name="chevD" size={16} />
      </button>
    </TbPanel>
  );
}

/** 매장 × 해 숫자 표. 칸 바탕 = 그 매장 안에서 낮은 해~높은 해 (진행 중인 해는 뺀다) */
function YearTable({ m, Y, names, yearOf }: { m: Model; Y: Yr[]; names: string[]; yearOf: (n: string, o: Yr) => number | null }) {
  return (
    <div className="tb-tw">
      <table className="tb-table tb-table-mx is-heat">
        <thead>
          <tr>
            <th className="l pin-l">매장</th>
            {Y.map((o) => <th key={o.y} className={o.y === m.yNow ? 'now' : ''}>{o.y}</th>)}
          </tr>
        </thead>
        <tbody>
          {names.map((n) => {
            const vs = Y.map((o) => yearOf(n, o));
            const full = vs.filter((v, k): v is number => v != null && Y[k].y !== m.yNow);
            const lo = full.length ? Math.min(...full) : 0, hi = full.length ? Math.max(...full) : 0;
            const step = (v: number | null, k: number) => (v == null || Y[k].y === m.yNow || hi <= lo ? 0 : 1 + Math.round(((v - lo) / (hi - lo)) * 4));
            return (
              <tr key={n}>
                <td className="l pin-l">{storeShort(n)}</td>
                {vs.map((v, k) => <td key={k} className={`${Y[k].y === m.yNow ? 'now' : ''} h${step(v, k)}`}>{v == null ? '' : fmt(Math.round(v))}</td>)}
              </tr>
            );
          })}
          <tr className="is-tot">
            <td className="l pin-l b">전체</td>
            {Y.map((o) => <td key={o.y} className={`b ${o.y === m.yNow ? 'now' : ''}`}>{fmt(Math.round(o.t))}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function YearN({ data, sub, set }: P) {
  const m = monthModel(data, sub);
  const ym = m ? yearsModel(data, m) : null;
  if (!m || !ym || (ym.loading && !ym.Y.length)) return <SalesSk label="연매출을 불러오는 중" />;
  return (
    <div className="tb-stack tb-sales">
      <Controls m={m} data={data} set={set} />
      <Hero m={m} Y={ym.Y} data={data} set={set} />
      {m.stf ? null : <Stores m={m} Y={ym.Y} data={data} />}
      <LunchDinner m={m} data={data} set={set} />
    </div>
  );
}

