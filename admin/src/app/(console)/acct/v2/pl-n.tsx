'use client';

import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, TbDelta, TbPanel, TbStepper, TbTag, TbTrendChart, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { BRAND } from '@/design/brand';
import { useOption } from '@/design/options';
import { addYm, type BillLite, fmt, kstToday, LOGI_FEE0, logiProfit, type LogiResp, type RoyRowLite, sumOf, type SupRowLite, useLocal, ymLabel, ymNow } from '../shared';
import type { AcctCtx } from './acct-n';
import { AcctErr, AcctSk, changePct, digits, man, mLabel, pctOf, shortMan, signedMan, useWidth, Won } from './acct-kit';

/* =====================================================================
 * 본사 손익 2차: "이 달 본사가 얼마 벌고, 어디로 나가서, 얼마 남았나"를 먼저 보여 준다.
 *   조절 줄: 달 넘기기 (기본 = 지난달, 다 찬 달)
 *   ① 윗부분 왼쪽: 남은 돈(순이익) 큰 숫자 · 지난달 대비 · 수익 · 비용 · 남은 몫 · 직영점 매출
 *      윗부분 오른쪽(선택지 acct_pl): A 흐름 띠 · B 계단 막대 · C 12개월 막대
 *   ② 달마다 남은 돈 (C 를 고르면 그 자리에 흐름 띠)  ③ 손익 계산서 | 본사 비용 항목
 *   ④ 가맹점 늘고 줄 때 본사 이익  ⑤ 본사 현금 흐름
 * 계산은 옛 hq-pl.tsx 와 같다 (직영 이익 + 로열티 + 물류 수익 + 오픈비 − 본사 비용). 단위 만원.
 * 비용 항목은 회계 › 비용 입력값(acct/expenses)을 이 달만 따로 읽는다.
 * ===================================================================== */

interface SalesMonthly {
  rows: { id: string; type: string; months: (number | null)[] }[];
}
interface Expense {
  id: string;
  category: string;
  amount: number;
  fixed: boolean;
}
export interface Pl {
  ym: string;
  dSales: number;
  dProfit: number;
  dEst: boolean;
  roy: number;
  lS: number | null;
  /** 물류 수익 (원가를 아는 품목만) */
  lP: number | null;
  /** 원가 미입력 공급가 */
  lMiss: number;
  nOrders: number;
  open: number;
  exp: number;
  rev: number;
  net: number;
}
type FlowNode = { k: string; name: string; v: number; tone: 'src' | 'cost' | 'keep' | 'loss' };

const SHORT: Record<string, string> = {
  '마케팅 · 광고': '마케팅',
  '물류 운송비': '운송비',
  '물품 매입(물류 외)': '물품 매입',
  '세금 · 공과금': '세금',
  '수수료 · 이자': '수수료',
};

/** 손익 계산서 숫자: 빼는 값은 − 로 */
const num = (v: number) => (Math.round(v) < 0 ? `−${fmt(Math.abs(Math.round(v)))}` : fmt(Math.round(v)));

/* ---------- 데이터: 옛 HqPlTab 과 같은 서버 값. 고른 달이 12개월 창 안에 있으면 창은 그대로 둔다 ---------- */
function usePl(end: string, tick: number) {
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => addYm(end, i - 11)), [end]);
  const [roy, setRoy] = useState<Record<string, RoyRowLite[]>>({});
  const [sup, setSup] = useState<Record<string, SupRowLite[]>>({});
  const [sales, setSales] = useState<Record<string, SalesMonthly['rows']>>({});
  const [bills, setBills] = useState<BillLite[]>([]);
  const [logi, setLogi] = useState<Record<string, LogiResp['months'][number]>>({});
  const [expT, setExpT] = useState<Record<string, number>>({});
  const [ctl, setCtl] = useLocal('pl', { margin: 15, cost: {} as Record<string, number> });
  const [fee] = useLocal('logiFee', LOGI_FEE0);
  const [done, setDone] = useState('');
  const [logiDone, setLogiDone] = useState('');
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let dead = false;
    api<LogiResp>(`acct/logi?from=${months[0]}&to=${months[11]}${fee.est ? `&est=${fee.est}` : ''}`)
      .then((r) => !dead && setLogi((o) => ({ ...o, ...Object.fromEntries(r.months.map((m) => [m.ym, m])) })))
      .catch(() => {})
      .finally(() => !dead && setLogiDone(`${months[11]}|${fee.est ?? ''}`));
    return () => {
      dead = true;
    };
  }, [months, fee.est]);

  useEffect(() => {
    let dead = false;
    setErr('');
    const from = months[0] < addYm(ymNow(), -11) ? months[0] : addYm(ymNow(), -11);
    const years = [...new Set(months.map((m) => m.slice(0, 4)))];
    let fail = 0;
    const ok = <T,>(p: Promise<T>, fb: T) =>
      p.catch(() => {
        fail++;
        return fb;
      });
    Promise.all([
      Promise.all(months.map((m) => ok(api<{ rows: RoyRowLite[] }>(`billing/royalty?period=${m}`), { rows: [] as RoyRowLite[] }))),
      Promise.all(months.map((m) => ok(api<{ rows: SupRowLite[] }>(`billing/supply?period=${m}`), { rows: [] as SupRowLite[] }))),
      Promise.all(years.map((y) => ok(api<SalesMonthly>(`sales/monthly?year=${y}`), { rows: [] }))),
      ok(api<BillLite[]>('billing/bills?filter=all'), [] as BillLite[]),
      ok(api<Record<string, number>>(`acct/expenses/totals?from=${from}&to=${addYm(ymNow(), 1)}`), {} as Record<string, number>),
    ]).then(([r, s, sm, b, e]) => {
      if (dead) return;
      if (fail >= months.length * 2) return setErr('서버가 답하지 않아요');
      setRoy((o) => ({ ...o, ...Object.fromEntries(months.map((m, i) => [m, r[i].rows])) }));
      setSup((o) => ({ ...o, ...Object.fromEntries(months.map((m, i) => [m, s[i].rows])) }));
      setSales((o) => ({ ...o, ...Object.fromEntries(years.map((y, i) => [y, sm[i].rows])) }));
      setBills(b);
      setExpT((o) => ({ ...o, ...e }));
      setDone(months[11]);
    });
    return () => {
      dead = true;
    };
  }, [months, tick, again]);

  const pl = (m: string): Pl => {
    const sRows = sales[m.slice(0, 4)] ?? [];
    const dSales = sumOf(sRows.filter((r) => r.type === 'DIRECT').map((r) => r.months[Number(m.slice(5)) - 1] ?? 0)) / 1e4;
    const dc = ctl.cost[m];
    const dProfit = dc != null ? dSales - dc : (dSales * ctl.margin) / 100;
    const r = sumOf((roy[m] ?? []).map((x) => x.amount ?? 0)) / 1e4;
    const sp = sup[m];
    const lg = logi[m];
    // 물류 수익 탭과 같은 숫자를 쓰도록 acct/logi 집계를 먼저 쓴다
    const lS = lg?.supply != null ? lg.supply / 1e4 : sp ? sumOf(sp.map((x) => x.amount + x.jetteAmount)) / 1e4 : null;
    const nOrders = lg?.orders ?? (sp ? sumOf(sp.map((x) => x.orders + x.jetteOrders)) : 0);
    const open =
      sumOf(
        bills
          .filter((b) => b.kind === 'OPEN' && b.status === 'PAID' && (b.payments.at(-1)?.paidAt ?? '').slice(0, 7) === m)
          .map((b) => sumOf(b.items.filter((i) => i.taxable).map((i) => i.amount))),
      ) / 1e4;
    const lp = logiProfit(lg, fee.rate);
    const lP = lp == null ? null : lp / 1e4;
    const lMiss = (lg?.missingSupply ?? 0) / 1e4;
    const exp = (expT[m] ?? 0) / 1e4;
    const rev = dProfit + r + (lP ?? 0) + open;
    return { ym: m, dSales, dProfit, dEst: dc == null, roy: r, lS, lP, lMiss, nOrders, open, exp, rev, net: rev - exp };
  };
  const first = !done || !logiDone;
  const busy = done !== months[11] || !logiDone.startsWith(months[11]);
  return { months, roy, sup, bills, expT, ctl, setCtl, pl, first, busy, err, retry: () => setAgain((x) => x + 1) };
}
type D = ReturnType<typeof usePl>;

/** 이 달 비용 항목 (회계 › 비용) */
function useCats(ym: string, tick: number) {
  const [cats, setCats] = useState<Record<string, Expense[]>>({});
  useEffect(() => {
    let dead = false;
    api<Expense[]>(`acct/expenses?period=${ym}`)
      .then((r) => !dead && setCats((o) => ({ ...o, [ym]: r })))
      .catch(() => !dead && setCats((o) => ({ ...o, [ym]: [] })));
    return () => {
      dead = true;
    };
  }, [ym, tick]);
  const L = cats[ym];
  if (!L) return null;
  const by = new Map<string, { name: string; v: number; fixed: number; n: number }>();
  for (const e of L) {
    const x = by.get(e.category) ?? { name: e.category, v: 0, fixed: 0, n: 0 };
    x.v += e.amount / 1e4;
    if (e.fixed) x.fixed += e.amount / 1e4;
    x.n++;
    by.set(e.category, x);
  }
  return [...by.values()].filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
}
type Cats = NonNullable<ReturnType<typeof useCats>>;

/** 흐름 띠 · 계단 막대가 쓰는 왼쪽(들어온 돈) · 오른쪽(나간 돈 · 남은 돈) */
function flowOf(P: Pl, cats: Cats | null) {
  const src: [string, string, number][] = [
    ['d', '직영점 이익', P.dProfit],
    ['r', '로열티', P.roy],
    ['l', '물류 수익', P.lP ?? 0],
    ['o', '오픈비', P.open],
  ];
  const L: FlowNode[] = src.filter(([, , v]) => v > 0.5).map(([k, name, v]) => ({ k, name, v, tone: 'src' }));
  const R: FlowNode[] = [];
  if (cats && cats.length) {
    const top = cats.slice(0, 3);
    const rest = cats.slice(3);
    top.forEach((x) => R.push({ k: `c-${x.name}`, name: SHORT[x.name] ?? x.name, v: x.v, tone: 'cost' }));
    const rv = sumOf(rest.map((x) => x.v));
    if (rv > 0.5) R.push({ k: 'c-rest', name: `그 밖 ${rest.length}가지`, v: rv, tone: 'cost' });
  } else if (P.exp > 0.5) R.push({ k: 'c-all', name: '본사 비용', v: P.exp, tone: 'cost' });
  // 손실 난 수익원(예: 직영 원가가 매출보다 큼)은 나간 쪽으로
  src.filter(([, , v]) => v < -0.5).forEach(([k, name, v]) => R.push({ k: `n-${k}`, name: `${name} 손실`, v: -v, tone: 'cost' }));
  const inn = sumOf(L.map((x) => x.v));
  const out = sumOf(R.map((x) => x.v));
  if (inn - out > 0.5) R.push({ k: 'keep', name: '남은 돈', v: inn - out, tone: 'keep' });
  else if (out - inn > 0.5) L.push({ k: 'loss', name: '모자란 돈', v: out - inn, tone: 'loss' });
  return { L, R, mid: Math.max(inn, out) };
}

/* ---------- 조절 줄 ---------- */
function Controls({ ym, base, pick }: { ym: string; base: string; pick: (m: string) => void }) {
  const cur = ymNow();
  return (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" nextOff={ym >= cur} onPrev={() => pick(addYm(ym, -1))} onNext={() => ym < cur && pick(addYm(ym, 1))}>
        {ymLabel(ym)}
      </TbStepper>
      {ym !== base ? (
        <button type="button" className="tb-btn" onClick={() => pick(base)}>
          {mLabel(base)}로 돌아가기
        </button>
      ) : null}
    </div>
  );
}

/* ---------- ① 윗부분 왼쪽 ---------- */
function PlK({ P, PP }: { P: Pl; PP: Pl | null }) {
  const live = P.ym === ymNow();
  const loss = P.net < 0;
  const d = !live && PP ? changePct(P.net, PP.net) : null;
  const day = Number(kstToday().slice(8));
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        {mLabel(P.ym)} 본사에 {loss ? '모자란 돈' : '남은 돈'}
        {live ? <TbTag tone="accent">진행 중</TbTag> : null}
      </p>
      <p className={`tb-hero-v ${loss ? 'tb-acct-loss' : ''}`}>
        {loss ? '−' : ''}
        <Won v={Math.abs(P.net)} />
      </p>
      <p className="tb-hero-d">
        {live ? (
          <span>{day}일까지 들어온 값이에요 · 비용도 아직 덜 들어왔어요</span>
        ) : d != null && PP ? (
          <>
            <TbDelta chip v={d} />
            <span>{mLabel(PP.ym)} 대비</span>
          </>
        ) : (
          <span>{PP ? `${mLabel(PP.ym)}에는 남은 돈이 없었어요` : '지난달 기록이 없어요'}</span>
        )}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>본사 수익</dt>
          <dd>{man(P.rev)}</dd>
        </div>
        <div>
          <dt>본사 비용</dt>
          <dd>{man(P.exp)}</dd>
        </div>
        <div>
          <dt>수익 중 남은 몫</dt>
          <dd>{P.rev > 0 ? `${Math.round((P.net / P.rev) * 100)}%` : '—'}</dd>
        </div>
        <div>
          <dt>직영점 매출</dt>
          <dd>
            <span>{P.dEst ? '이익은 추정' : '실제 원가'}</span>
            {man(P.dSales)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- A 흐름 띠: 들어온 돈 → 본사 수익 → 나간 돈 · 남은 돈 ---------- */
function Flow({ P, cats }: { P: Pl; cats: Cats | null }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hl, setHl] = useState<string | null>(null);
  const { L, R, mid } = flowOf(P, cats);
  const H = 296;
  const TOP = 56;
  const G = 8;
  const NW = 10;
  // 휴대폰 폭(860 이하 · 칸 480 미만): 이름표를 이름 위 · 숫자 아래 두 줄로 좁게 세워 띠가 들어갈 자리를 남긴다
  const narrow = w > 0 && w < 480 && window.matchMedia('(max-width: 860px)').matches;
  const LH = narrow ? 40 : 20;
  const LW = narrow ? 76 : w < 600 ? 128 : 160;
  const RW = narrow ? 76 : w < 600 ? 136 : 168;
  if (!mid) return <p className="tb-empty">이 달은 들어오고 나간 돈이 없어요</p>;
  const n = Math.max(L.length, R.length);
  const k = (H - TOP - G * (n - 1)) / mid;
  const x0 = LW;
  const x2 = Math.max(x0 + (narrow ? 96 : 160), w - RW - NW);
  const x1 = Math.round((x0 + x2) / 2);
  const colH = (L2: FlowNode[]) => sumOf(L2.map((x) => x.v * k)) + G * (L2.length - 1);
  const place = (L2: FlowNode[]) => {
    let y = TOP + (H - TOP - colH(L2)) / 2;
    return L2.map((x) => {
      const h = x.v * k;
      const o = { ...x, y, h };
      y += h + G;
      return o;
    });
  };
  const PL = place(L);
  const PR = place(R);
  const my = TOP + (H - TOP - mid * k) / 2;
  const band = (xa: number, a0: number, a1: number, xb: number, b0: number, b1: number) => {
    const xm = (xa + xb) / 2;
    return `M${xa} ${a0.toFixed(1)}C${xm} ${a0.toFixed(1)} ${xm} ${b0.toFixed(1)} ${xb} ${b0.toFixed(1)}L${xb} ${b1.toFixed(1)}C${xm} ${b1.toFixed(1)} ${xm} ${a1.toFixed(1)} ${xa} ${a1.toFixed(1)}Z`;
  };
  // 이름표가 겹치지 않게 이름표 높이(LH) 간격으로 민다
  const labelY = (ps: { y: number; h: number }[]) => {
    const ys = ps.map((p) => p.y + p.h / 2 - LH / 2);
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + LH);
    const over = ys.length ? ys[ys.length - 1] + LH - H : 0;
    if (over > 0) for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.max(TOP, ys[i] - over);
    return ys;
  };
  const ly = labelY(PL);
  const ry = labelY(PR);
  let acc = my;
  const inBands = PL.map((p) => {
    const d = band(x0 + NW, p.y, p.y + p.h, x1, acc, acc + p.h);
    acc += p.h;
    return { k: p.k, tone: p.tone, d };
  });
  acc = my;
  const outBands = PR.map((p) => {
    const d = band(x1 + NW, acc, acc + p.h, x2, p.y, p.y + p.h);
    acc += p.h;
    return { k: p.k, tone: p.tone, d };
  });
  const dim = (key: string) => (hl && hl !== key ? 'is-dim' : '');
  const lab = (p: FlowNode & { y: number; h: number }, y: number, side: 'l' | 'r') => (
    <p
      key={p.k}
      className={`tb-acct-flow-t is-${side} is-${p.tone} ${dim(p.k)}`}
      style={side === 'l' ? { top: y, right: w - x0 + 8, maxWidth: LW - 8 } : { top: y, left: x2 + NW + 8, maxWidth: RW - 8 }}
      onPointerEnter={() => setHl(p.k)}
      onPointerLeave={() => setHl(null)}
    >
      <span>{p.name}</span>
      <b>{man(p.v)}</b>
    </p>
  );
  return (
    <div className={`tb-acct-flow ${narrow ? 'is-n' : ''}`} ref={ref} style={{ height: H }}>
      {w > 0 ? (
        <>
          <svg width={w} height={H} role="img" aria-label={`${mLabel(P.ym)} 들어온 돈 ${L.map((x) => `${x.name} ${man(x.v)}`).join(', ')} → 나간 돈과 남은 돈 ${R.map((x) => `${x.name} ${man(x.v)}`).join(', ')}`}>
            {inBands.map((b) => (
              <path key={b.k} className={`tb-acct-band is-${b.tone} ${dim(b.k)}`} d={b.d} onPointerEnter={() => setHl(b.k)} onPointerLeave={() => setHl(null)} />
            ))}
            {outBands.map((b) => (
              <path key={b.k} className={`tb-acct-band is-${b.tone} ${dim(b.k)}`} d={b.d} onPointerEnter={() => setHl(b.k)} onPointerLeave={() => setHl(null)} />
            ))}
            {PL.map((p) => (
              <rect key={p.k} className={`tb-acct-node is-${p.tone}`} x={x0} y={p.y} width={NW} height={Math.max(2, p.h)} rx={2} />
            ))}
            <rect className="tb-acct-node is-mid" x={x1} y={my} width={NW} height={mid * k} rx={2} />
            {PR.map((p) => (
              <rect key={p.k} className={`tb-acct-node is-${p.tone}`} x={x2} y={p.y} width={NW} height={Math.max(2, p.h)} rx={2} />
            ))}
          </svg>
          <p className="tb-acct-flow-h is-l">들어온 돈</p>
          <p className="tb-acct-flow-h is-m" style={{ left: x1 + NW / 2 }}>
            <span>본사 수익</span>
            <b>{man(P.rev)}</b>
          </p>
          <p className="tb-acct-flow-h is-r">나간 돈 · 남은 돈</p>
          {PL.map((p, i) => lab(p, ly[i], 'l'))}
          {PR.map((p, i) => lab(p, ry[i], 'r'))}
        </>
      ) : null}
    </div>
  );
}

/* ---------- B 계단 막대: 수익원마다 올라가고 비용마다 내려가서 남은 돈에 닿는다 ---------- */
function Steps({ P, cats }: { P: Pl; cats: Cats | null }) {
  const { L, R } = flowOf(P, cats);
  type Col = { k: string; name: string; a: number; b: number; kind: 'up' | 'down' | 'sum' | 'keep' | 'loss' };
  const cols: Col[] = [];
  let run = 0;
  for (const x of L.filter((x) => x.tone === 'src')) {
    cols.push({ k: x.k, name: x.name === '직영점 이익' ? '직영 이익' : x.name === '물류 수익' ? '물류' : x.name, a: run, b: run + x.v, kind: 'up' });
    run += x.v;
  }
  cols.push({ k: 'sum', name: '본사 수익', a: 0, b: run, kind: 'sum' });
  for (const x of R.filter((x) => x.tone === 'cost')) {
    cols.push({ k: x.k, name: x.name, a: run, b: run - x.v, kind: 'down' });
    run -= x.v;
  }
  cols.push({ k: 'end', name: run >= 0 ? '남은 돈' : '모자란 돈', a: 0, b: run, kind: run >= 0 ? 'keep' : 'loss' });
  const lo = Math.min(0, ...cols.map((c) => Math.min(c.a, c.b)));
  const hi = Math.max(1, ...cols.map((c) => Math.max(c.a, c.b)));
  const y = (v: number) => ((v - lo) / (hi - lo)) * 100;
  return (
    <div className="tb-acct-wf" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }} role="img" aria-label={cols.map((c) => `${c.name} ${c.kind === 'down' ? '−' : ''}${man(Math.abs(c.b - c.a))}`).join(', ')}>
      {cols.map((c) => {
        const b0 = Math.min(y(c.a), y(c.b));
        const h = Math.max(0.6, Math.abs(y(c.b) - y(c.a)));
        const v = c.b - c.a;
        return (
          <div key={c.k} className={`tb-acct-wf-c is-${c.kind}`}>
            <span className="p">
              {/* --b0 · --h: 휴대폰 폭에서는 같은 값으로 가로 막대를 그린다 (acct-n.css 아래 블록) */}
              <i style={{ bottom: `${b0.toFixed(2)}%`, height: `${h.toFixed(2)}%`, '--b0': `${b0.toFixed(2)}%`, '--h': `${h.toFixed(2)}%` } as CSSProperties} />
              <em style={{ bottom: `${(b0 + h).toFixed(2)}%`, '--e': `${(b0 + h).toFixed(2)}%` } as CSSProperties}>{c.kind === 'up' || c.kind === 'down' ? signedMan(v) : signedMan(c.b).replace('+', '')}</em>
            </span>
            <span className="n">{c.name}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- C · ② 달마다: 막대 = 본사 수익, 진한 부분 = 남은 돈. 누르면 그 달 ---------- */
function Months({ PS, ym, pick }: { PS: Pl[]; ym: string; pick: (m: string) => void }) {
  const mx = Math.max(1, ...PS.map((p) => Math.max(p.rev, p.exp)));
  const live = ymNow();
  return (
    <div className="tb-acct-mo" role="group" aria-label="달마다 본사 수익과 남은 돈">
      {PS.map((p) => {
        const keep = Math.max(0, p.net);
        const top = p.net >= 0 ? p.rev - keep : Math.max(0, p.rev);
        const lossV = p.net < 0 ? -p.net : 0;
        return (
          <button
            key={p.ym}
            type="button"
            className={`tb-acct-mo-c ${p.ym === live ? 'is-live' : ''}`}
            aria-pressed={p.ym === ym}
            onClick={() => pick(p.ym)}
            aria-label={`${ymLabel(p.ym)} 본사 수익 ${man(p.rev)}, 비용 ${man(p.exp)}, ${p.net >= 0 ? `남은 돈 ${man(p.net)}` : `모자란 돈 ${man(-p.net)}`}`}
            title={`${ymLabel(p.ym)} 본사 수익 ${man(p.rev)} = 직영 이익 ${man(p.dProfit)} + 로열티 ${man(p.roy)} + 물류 ${p.lP == null ? '—' : man(p.lP)} + 오픈비 ${man(p.open)} · 비용 ${man(p.exp)}`}
          >
            <span className={`v ${p.net < 0 ? 'is-loss' : ''}`}>{p.rev || p.exp ? shortMan(p.net) : ''}</span>
            <span className="p">
              {lossV ? <i className="x" style={{ height: `${((lossV / mx) * 100).toFixed(2)}%` }} /> : null}
              {top > 0 ? <i className="c" style={{ height: `${((top / mx) * 100).toFixed(2)}%` }} /> : null}
              {keep > 0 ? <i className="k" style={{ height: `${((keep / mx) * 100).toFixed(2)}%` }} /> : null}
            </span>
            <span className="m">
              {mLabel(p.ym)}
              {p.ym === live ? <em>진행 중</em> : null}
            </span>
            <span className="d">{p.rev > 0 && p.net > 0 ? `${pctOf(p.net, p.rev)}%` : p.net < 0 ? '적자' : '—'}</span>
          </button>
        );
      })}
    </div>
  );
}
function MonthsKey() {
  return (
    <p className="tb-legend">
      <span>
        <i className="tb-sw tb-acct-sw-k" />
        남은 돈
      </span>
      <span>
        <i className="tb-sw tb-acct-sw-c" />
        비용으로 나간 돈
      </span>
      <span>
        <i className="tb-sw tb-acct-sw-x" />
        모자란 돈
      </span>
    </p>
  );
}

/* ---------- ③ 손익 계산서 | 본사 비용 항목 ---------- */
function Statement({ P, PP, d }: { P: Pl; PP: Pl | null; d: D }) {
  const rows: { name: string; v: number | null; p: number | null; kind: '' | 'minus' | 'sub' | 'net'; note?: string }[] = [
    { name: '직영점 매출', v: P.dSales, p: PP?.dSales ?? null, kind: '' },
    { name: `직영점 원가 · 비용${P.dEst ? ' (추정)' : ''}`, v: -(P.dSales - P.dProfit), p: PP ? -(PP.dSales - PP.dProfit) : null, kind: 'minus' },
    { name: '직영점 이익', v: P.dProfit, p: PP?.dProfit ?? null, kind: '' },
    { name: '로열티', v: P.roy, p: PP?.roy ?? null, kind: '', note: '가맹점 매출 × 계약 요율' },
    {
      name: '물류 수익',
      v: P.lP,
      p: PP?.lP ?? null,
      kind: '',
      note: `발주 ${fmt(P.nOrders)}건 · 공급가 ${man(P.lS)}${P.lMiss >= 0.5 ? ` · 원가 모르는 ${man(P.lMiss)}어치는 뺐어요` : ''}`,
    },
    { name: '오픈비', v: P.open, p: PP?.open ?? null, kind: '', note: '가입비 · 교육비 입금분 (보증금 제외)' },
    { name: '본사 수익', v: P.rev, p: PP?.rev ?? null, kind: 'sub' },
    { name: '본사 비용', v: -P.exp, p: PP ? -PP.exp : null, kind: 'minus' },
    { name: P.net < 0 ? '모자란 돈 (순손실)' : '남은 돈 (순이익)', v: P.net, p: PP?.net ?? null, kind: 'net' },
  ];
  const { ctl, setCtl } = d;
  const ym = P.ym;
  return (
    <div className="tb-acct-st">
      <h3 className="tb-h3">
        손익 계산서 <span>만원</span>
      </h3>
      <div className="tb-acct-st-r is-h">
        <span />
        <span>{mLabel(ym)}</span>
        <span>{PP ? mLabel(PP.ym) : ''}</span>
      </div>
      {rows.map((r) => (
        <div key={r.name} className={`tb-acct-st-r ${r.kind ? `is-${r.kind}` : ''}`}>
          <span className="n">
            {r.name}
            {r.note ? <em>{r.note}</em> : null}
          </span>
          <span className={`v ${r.kind === 'net' && (r.v ?? 0) < 0 ? 'tb-acct-loss' : ''}`}>{r.v == null ? '—' : num(r.v)}</span>
          <span className="p">{r.p == null ? '—' : num(r.p)}</span>
        </div>
      ))}
      <div className="tb-acct-inp">
        <p className="t">직영점 원가를 넣으면 정확해져요</p>
        <label>
          <span>이익률 추정</span>
          <input
            className="tb-in"
            inputMode="numeric"
            value={ctl.margin}
            onChange={(e) => setCtl({ ...ctl, margin: Number(digits(e.target.value)) || 0 })}
            aria-label="직영점 이익률 추정 (%)"
          />
          <em>%</em>
        </label>
        <label>
          <span>{mLabel(ym)} 실제 원가</span>
          <input
            className="tb-in is-w"
            inputMode="numeric"
            placeholder="모르면 비워요"
            value={ctl.cost[ym] == null ? '' : fmt(ctl.cost[ym])}
            onChange={(e) => {
              const cost = { ...ctl.cost };
              const v = digits(e.target.value);
              if (v === '') delete cost[ym];
              else cost[ym] = Number(v);
              setCtl({ ...ctl, cost });
            }}
            aria-label={`${mLabel(ym)} 직영점 실제 원가 (만원)`}
          />
          <em>만원</em>
        </label>
      </div>
    </div>
  );
}
function CostCats({ cats, P, go }: { cats: Cats | null; P: Pl; go: AcctCtx['go'] }) {
  const mx = Math.max(1, ...(cats ?? []).map((x) => x.v));
  const fixed = sumOf((cats ?? []).map((x) => x.fixed));
  return (
    <div className="tb-acct-cost">
      <h3 className="tb-h3">
        본사 비용 어디에 썼나 <span>{man(P.exp)}</span>
      </h3>
      {cats == null ? (
        <p className="tb-empty">불러오는 중이에요</p>
      ) : !cats.length ? (
        <p className="tb-empty">이 달 넣은 비용이 없어요. 비용을 넣으면 남은 돈이 맞게 나와요.</p>
      ) : (
        <ul>
          {cats.map((x) => (
            <li key={x.name}>
              <span className="n">{x.name}</span>
              <span className="tb-st-b">
                <i style={{ width: `${((x.v / mx) * 100).toFixed(1)}%` }} />
              </span>
              <b>{man(x.v)}</b>
              <span className="s">{P.exp ? `${Math.round((x.v / P.exp) * 100)}%` : ''}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="tb-acct-cost-f">
        <span>{fixed ? `매달 나가는 고정비 ${man(fixed)}` : '고정비 표시 없음'}</span>
        <button type="button" className="tb-btn tb-btn-text" onClick={() => go('exp')}>
          비용 넣고 고치기
          <Icon name="chevR" size={16} />
        </button>
      </p>
    </div>
  );
}

/* ---------- ④ 가맹점 늘고 줄 때 본사 이익 (옛 HqSimCard 와 같은 계산) ---------- */
function Sim({ d, ym, PS }: { d: D; ym: string; PS: Pl[] }) {
  const [sim, setSim] = useLocal('sim', { mg: 10, fixed: null as number | null, openFee: 0 });
  const [dlt, setDlt] = useState(2);
  // 불러온 12개월 창 안에서, 고른 달까지 최대 6개월 (창 밖 달을 섞지 않는다)
  const iy = d.months.indexOf(ym);
  const last6 = d.months.slice(Math.max(0, (iy < 0 ? d.months.length - 1 : iy) - 5), (iy < 0 ? d.months.length - 1 : iy) + 1);
  const P6 = PS.filter((p) => last6.includes(p.ym));
  const rows = d.roy[ym] ?? [];
  const n = rows.length || 1;
  const avgRoy = P6.length ? sumOf(P6.map((p) => p.roy)) / P6.length / n : 0;
  const supM = last6.filter((m) => d.sup[m]?.length);
  const avgSup = supM.length
    ? sumOf(supM.map((m) => sumOf(d.sup[m].filter((x) => x.type === 'FRANCHISE').map((x) => x.amount + x.jetteAmount)) / 1e4)) / supM.length / n
    : 0;
  const fixed = sim.fixed ?? (P6.length ? Math.round(sumOf(P6.map((p) => p.exp)) / P6.length) : 0);
  const per = avgRoy + (avgSup * sim.mg) / 100;
  const be = per > 0 ? Math.ceil(fixed / per) : null;
  const frN = rows.length;
  const sv = rows.map((r) => r.sales).filter((x): x is number => !!x);
  const avgSales = sv.length ? sumOf(sv) / sv.length / 1e4 : 0;
  const toN = (v: string) => Number(digits(v)) || 0;
  const after = frN + dlt;
  const top = Math.max(be ?? 0, frN, after) + 4;
  const at = (v: number) => `${((Math.max(0, v) / top) * 100).toFixed(2)}%`;
  const up = dlt > 0;
  return (
    <TbPanel title="가맹점 늘고 줄 때 본사 이익" note={`최근 ${last6.length}개월 평균 (${mLabel(last6[0])}~${mLabel(last6[last6.length - 1])}) · 만원`}>
      <div className="tb-acct-sim">
        <div className="tb-acct-sim-a">
          <div className="tb-chips" role="group" aria-label="가맹점 수 바꾸기">
            {[-3, -2, -1, 1, 2, 3, 5, 10].map((x) => (
              <button key={x} type="button" className="tb-chip" aria-pressed={dlt === x} onClick={() => setDlt(x)}>
                {x > 0 ? '+' : '−'}
                {Math.abs(x)}곳
              </button>
            ))}
          </div>
          <p className="tb-acct-sim-r">
            가맹점이 {Math.abs(dlt)}곳 {up ? '늘면' : '줄면'} 한 달에{' '}
            <b className={up ? 'tb-up' : 'tb-down'}>
              {up ? '+' : '−'}
              {man(Math.abs(per * dlt))}
            </b>
          </p>
          <p className="tb-acct-sim-s">
            1년이면 {man(Math.abs(per * dlt * 12))} {up ? '늘어요' : '줄어요'}.
            {up && sim.openFee ? ` 새 매장 오픈비(가맹비 · 교육비) ${man(sim.openFee * dlt)}은 한 번 들어와요.` : ''}
          </p>
          <div className="tb-acct-be" role="img" aria-label={`손익분기 가맹점 ${be ?? '—'}곳, 지금 ${frN}곳, 바꾼 뒤 ${after}곳`}>
            <span className="tr">
              <i style={{ width: at(frN) }} />
              {be != null ? (
                <u style={{ left: at(be) }}>
                  <em>손익분기 {be}곳</em>
                </u>
              ) : null}
              <b style={{ left: at(after) }} className={up ? 'is-up' : 'is-down'} />
            </span>
            <span className="lb">
              <span>지금 {frN}곳</span>
              <span>
                바꾼 뒤 {after}곳{be != null ? (after >= be ? ' · 손익분기 넘음' : ` · ${be - after}곳 모자람`) : ''}
              </span>
            </span>
          </div>
        </div>
        <dl className="tb-kv tb-acct-sim-k">
          <div>
            <dt>가맹점 1곳이 본사에 주는 돈</dt>
            <dd>
              <span>
                로열티 {fmt(Math.round(avgRoy))} + 물류 {fmt(Math.round((avgSup * sim.mg) / 100))}
              </span>
              {man(per)} / 월
            </dd>
          </div>
          <div>
            <dt>가맹점 평균 월매출</dt>
            <dd>
              <span>
                {mLabel(ym)} · 매출 있는 {sv.length}곳
              </span>
              {man(avgSales)}
            </dd>
          </div>
          <div>
            <dt>본사 고정비</dt>
            <dd>{man(fixed)} / 월</dd>
          </div>
          <div>
            <dt>손익분기 가맹점 수</dt>
            <dd>
              <span className={be != null && frN >= be ? 'is-up' : 'is-down'}>{be == null ? '' : frN >= be ? '넘음' : `${be - frN}곳 부족`}</span>
              {be == null ? '—' : `${be}곳`}
            </dd>
          </div>
        </dl>
      </div>
      <div className="tb-acct-fields">
        <label className="tb-acct-f">
          <span>물류 마진 (원가 · 수수료 뺀 후)</span>
          <span className="f">
            <input className="tb-in" inputMode="numeric" value={sim.mg} onChange={(e) => setSim({ ...sim, mg: toN(e.target.value) })} />
            <em>%</em>
          </span>
        </label>
        <label className="tb-acct-f">
          <span>본사 월 고정비</span>
          <span className="f">
            <input className="tb-in" inputMode="numeric" value={fmt(fixed)} onChange={(e) => { const v = digits(e.target.value); setSim({ ...sim, fixed: v === '' ? null : Number(v) }); }} />
            <em>만원</em>
          </span>
        </label>
        <label className="tb-acct-f">
          <span>오픈 1곳당 가맹비 · 교육비</span>
          <span className="f">
            <input className="tb-in" inputMode="numeric" placeholder="예: 880" value={sim.openFee ? fmt(sim.openFee) : ''} onChange={(e) => setSim({ ...sim, openFee: toN(e.target.value) })} />
            <em>만원</em>
          </span>
        </label>
      </div>
      <p className="tb-foot">물류 마진은 품목 원가가 아직 없어서 직접 넣는 값이에요(기본 10%). 회계 › 물류 수익에 품목 원가를 넣으면 더 정확해져요. 고정비를 비우면 최근 6개월 비용 평균을 써요.</p>
    </TbPanel>
  );
}

/* ---------- ⑤ 본사 현금 흐름 (옛 CashFlowCard 와 같은 계산: 입금 처리한 청구서 − 넣은 비용) ---------- */
function Cash({ d, ym, pick }: { d: D; ym: string; pick: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const now = ymNow();
  const ms = Array.from({ length: 12 }, (_, i) => addYm(now, i - 11));
  const pays = d.bills.filter((b) => b.status !== 'CANCELED').flatMap((b) => b.payments);
  let acc = 0;
  const R = ms.map((m) => {
    const inn = sumOf(pays.filter((p) => p.paidAt.slice(0, 7) === m).map((p) => p.amount)) / 1e4;
    const out = (d.expT[m] ?? 0) / 1e4;
    acc += inn - out;
    return { m, inn, out, net: inn - out, acc };
  });
  const has = R.some((r) => r.inn || r.out);
  return (
    <TbPanel title="본사 현금 흐름" note="입금 처리한 청구서(로열티 · 물류비 · 오픈비) − 넣은 비용 · 최근 12개월 · 누르면 그 달로">
      {has ? (
        <>
          <div className="tb-acct-cash">
            <TbTrendChart
              points={R.map((r) => ({ label: mLabel(r.m), cur: r.inn, prev: r.out, partial: r.m === now }))}
              curName="들어온 돈"
              prevName="나간 돈"
              selected={ms.indexOf(ym)}
              partialNote="진행 중"
              onSelect={(i) => pick(ms[i])}
              format={(v) => man(v)}
              formatAxis={(v) => (v === 0 ? '0' : shortMan(v))}
              delta={(i) => <span>남은 {man(R[i].net)}</span>}
              height={232}
            />
            <dl className="tb-kv">
              <div>
                <dt>12개월 들어온 돈</dt>
                <dd>{man(sumOf(R.map((r) => r.inn)))}</dd>
              </div>
              <div>
                <dt>12개월 나간 돈</dt>
                <dd>{man(sumOf(R.map((r) => r.out)))}</dd>
              </div>
              <div>
                <dt>쌓인 돈</dt>
                <dd>{man(acc)}</dd>
              </div>
              <div>
                <dt>{mLabel(now)} (진행 중)</dt>
                <dd>
                  <span>남은</span>
                  {man(R[R.length - 1].net)}
                </dd>
              </div>
            </dl>
          </div>
          <p className="tb-legend tb-acct-cash-k">
            <span>
              <i className="tb-key tb-key-cur" />
              들어온 돈
            </span>
            <span>
              <i className="tb-key tb-key-prev" />
              나간 돈
            </span>
          </p>
          {open ? (
            <div className="tb-tw tb-acct-cash-t">
              <table className="tb-table">
                <thead>
                  <tr>
                    <th className="l">달</th>
                    <th>들어온 돈</th>
                    <th>나간 돈</th>
                    <th>남은 돈</th>
                    <th>쌓인 돈</th>
                  </tr>
                </thead>
                <tbody>
                  {R.map((r) => (
                    <tr key={r.m}>
                      <td className="l">{ymLabel(r.m)}</td>
                      <td>{fmt(Math.round(r.inn))}</td>
                      <td>{fmt(Math.round(r.out))}</td>
                      <td className={r.net < 0 ? 'tb-down' : ''}>{fmt(Math.round(r.net))}</td>
                      <td>{fmt(Math.round(r.acc))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <button type="button" className={`tb-more ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? '표 접기' : '달마다 숫자 표로 보기'}
            <Icon name="chevD" size={16} />
          </button>
        </>
      ) : (
        <p className="tb-empty">아직 입금 처리한 청구서나 넣은 비용이 없어요. 회계 › 로열티 청구 · 미수 · 입금 · 비용에 넣으면 여기서 달마다 보여요.</p>
      )}
    </TbPanel>
  );
}

/* ---------- 월 정산서 인쇄 · PDF (옛 printPL 과 같은 내용) ---------- */
function printPL(P: Pl, rows: RoyRowLite[], margin: number) {
  const w = window.open('', '_blank');
  if (!w) return toast('팝업이 막혔어요. 브라우저에서 팝업을 허용해 주세요');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const r = (n: string, v: string, b?: boolean) => `<tr><td>${esc(n)}</td><td style="text-align:right;${b ? 'font-weight:600' : ''}">${v}</td></tr>`;
  const fr = rows.filter((x) => x.amount != null);
  const ym = P.ym;
  w.document.write(
    `<html><head><meta charset="utf-8"><title>${ym} 본사 월 정산서</title><style>body{font-family:-apple-system,sans-serif;padding:28px;line-height:1.6;color:#111}h1{font-size:20px}h2{font-size:15px;margin-top:22px}.m{color:#666;font-size:12px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;font-size:13px;text-align:left}</style></head><body>` +
      `<h1>${ymLabel(ym)} 본사 월 정산서</h1><div class="m">${esc(BRAND.consoleName)} · 단위 만원 · 출력 ${kstToday()}</div><table>` +
      r('직영점 매출', fmt(Math.round(P.dSales))) +
      r(`① 직영점 이익${P.dEst ? ` (이익률 ${margin}% 추정)` : ''}`, fmt(Math.round(P.dProfit)), true) +
      r('② 로열티 수익', fmt(P.roy, 1), true) +
      r(`③ 물류 수익${P.lMiss ? ` (원가 미입력 ${fmt(Math.round(P.lMiss))} 제외)` : ''}`, P.lP == null ? '—' : fmt(Math.round(P.lP)), true) +
      r('④ 오픈비 수익', fmt(Math.round(P.open)), true) +
      r('본사 수익 합계', fmt(Math.round(P.rev)), true) +
      r('본사 비용', `−${fmt(Math.round(P.exp))}`) +
      r('본사 순이익', fmt(Math.round(P.net)), true) +
      `</table><h2>로열티 청구 내역</h2><table><tr><th>가맹점</th><th>매출</th><th>로열티</th></tr>${fr
        .map((x) => `<tr><td>${esc(x.name)}</td><td style="text-align:right">${fmt((x.sales ?? 0) / 1e4)}</td><td style="text-align:right">${fmt((x.amount ?? 0) / 1e4, 1)}</td></tr>`)
        .join('')}</table></body></html>`,
  );
  w.document.close();
  setTimeout(() => w.print(), 400);
}

export function PlN({ c }: { c: AcctCtx }) {
  const base = addYm(ymNow(), -1);
  const [ym, setYm] = useState(base);
  const [end, setEnd] = useState(base);
  // 고른 달이 12개월 창 밖으로 나갈 때만 창을 옮긴다 (막대를 눌러도 막대가 밀리지 않게)
  const pick = (m: string) => {
    const cur = ymNow();
    const x = m > cur ? cur : m;
    setYm(x);
    if (x > end) setEnd(x);
    else if (x <= addYm(end, -12)) setEnd(addYm(x, 11) > base ? (x > base ? x : base) : addYm(x, 11));
  };
  const d = usePl(end, c.tick);
  const cats = useCats(ym, c.tick);
  const v = useOption('acct_pl');
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  if (d.err || d.first)
    return (
      <div className="tb-stack tb-acct-n">
        <Controls ym={ym} base={base} pick={pick} />
        {d.err ? <AcctErr what="본사 손익" msg={d.err} retry={d.retry} /> : <AcctSk label="본사 손익을 불러오는 중" />}
      </div>
    );
  const P = d.pl(ym);
  const prev = addYm(ym, -1);
  const PP = d.months.includes(prev) ? d.pl(prev) : null;
  const PS = d.months.map(d.pl);
  const head = (
    <header className="tb-sec-h">
      <h2>어디서 벌어 어디로 나갔나</h2>
      <p>{v === 'b' ? `${mLabel(ym)} · 만원 · 더해서 본사 수익, 빼서 남은 돈` : `${mLabel(ym)} · 선이나 이름에 올리면 그 흐름만`}</p>
    </header>
  );
  const monthsPanel = (
    <TbPanel title="달마다 남은 돈" note="막대 = 본사 수익 · 진한 부분 = 남은 돈 · 누르면 그 달로">
      <Months PS={PS} ym={ym} pick={pick} />
      <MonthsKey />
    </TbPanel>
  );
  return (
    <div className={`tb-stack tb-acct-n ${d.busy ? 'is-busy' : ''}`}>
      {acts
        ? createPortal(
            <button type="button" className="tb-btn tb-acct-pdf" onClick={() => printPL(P, d.roy[ym] ?? [], d.ctl.margin)}>
              <Icon name="download" size={16} />
              월 정산서 PDF
            </button>,
            acts,
          )
        : null}
      <Controls ym={ym} base={base} pick={pick} />
      <TbPanel className="tb-hero tb-acct-hero">
        <PlK P={P} PP={PP} />
        <div className="tb-hero-c">
          {v === 'c' ? (
            <>
              <header className="tb-sec-h">
                <h2>달마다 남은 돈</h2>
                <p>막대 = 본사 수익 · 진한 부분 = 남은 돈 · 누르면 그 달로</p>
              </header>
              <Months PS={PS} ym={ym} pick={pick} />
              <MonthsKey />
            </>
          ) : (
            <>
              {head}
              {v === 'b' ? <Steps P={P} cats={cats} /> : <Flow P={P} cats={cats} />}
            </>
          )}
        </div>
      </TbPanel>
      {v === 'c' ? (
        <TbPanel title="어디서 벌어 어디로 나갔나" note={`${mLabel(ym)} · 선이나 이름에 올리면 그 흐름만`}>
          <Flow P={P} cats={cats} />
        </TbPanel>
      ) : (
        monthsPanel
      )}
      <TbPanel className="tb-acct-pl">
        <Statement P={P} PP={PP} d={d} />
        <CostCats cats={cats} P={P} go={c.go} />
      </TbPanel>
      <Sim d={d} ym={ym} PS={PS} />
      <Cash d={d} ym={ym} pick={pick} />
      <p className="tb-foot">
        직영점 · 가맹점 매출은 매출 기록, 오픈비는 회계에서 입금 처리한 청구서, 비용은 회계 › 비용에 넣은 값이에요. 직영점 원가를 모르면 이익률로 추정해서 &apos;추정&apos;으로 적어요. 물류 수익은 매입단가를 넣은 품목만 계산해요(회계 › 물류 수익). 이익률 · 실제 원가는 서버에 저장돼 다른 기기에서도 보여요.
      </p>
    </div>
  );
}
