'use client';

import { useEffect, useMemo, useState } from 'react';
import { TbPanel, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { BRAND } from '@/design/brand';
import { useOption } from '@/design/options';
import { COMP_AT, COMP_BR } from '../comp-data';
import { fmt, josa, manF, manS, manW, median, signed, type Store } from './lib';
import { CompDialog, CompSk } from './ui-n';

/* =====================================================================
 * 경쟁 브랜드 2차: "쭈꾸미 브랜드들 사이에서 우리가 어디서 이기고 지나"를 먼저.
 *   ① 윗부분 왼쪽: 우리 가맹점 평균 월매출(큰 숫자) · 순위 · 이김/비슷/짐 개수 · 가맹점 · 1년 개점 · 종료 · 빠르게 크는 곳
 *      윗부분 오른쪽(선택지 comp_brand): A 항목별 위치 | B 이김 · 짐 | C 브랜드 지도
 *   ② 브랜드별 비교: 고른 기준(월매출 · 가맹점 수 · 개점 · 종료 · 창업 비용)의 막대. 누르면 "우리와 견주기" 창
 *      전체 표는 "표로 보기"로 펼친다
 *   ③ 이렇게 읽어요 (숫자에서 바로 만든 세 줄)
 * 다른 브랜드 값은 옛 화면과 같은 정보공개서 표(comp-data.ts).
 * 우리 값은 데모 데이터로 센다: 월매출 = 2025년 POS 매출의 매장 평균(sales/monthly), 가맹점 · 직영 = 지금 운영 매장,
 *   개점 = 2025년에 계약을 시작한 매장, 종료 = 문을 닫은 매장. 창업 비용은 정보공개서 값을 그대로 쓴다.
 * ===================================================================== */

const YEAR = 2025; // 정보공개서 기준 해
type Row = {
  name: string;
  fr: number;
  dr: number;
  open: number;
  close: number;
  /** 가맹점 평균 월매출 (만 원) */
  month: number | null;
  /** 창업 비용 (만 원) */
  cost: number | null;
  since: string;
  memo: string;
  us: boolean;
};
type MK = 'month' | 'pay' | 'cost' | 'fr' | 'net' | 'age';
type Verdict = 'win' | 'even' | 'lose';
const VD: Record<Verdict, [string, string]> = { win: ['이김', 'ok'], even: ['비슷', ''], lose: ['짐', 'risk'] };

const yearsSince = (since: string) => {
  const [y, m] = since.split('.').map(Number);
  const now = new Date();
  return (now.getFullYear() - y) + (now.getMonth() + 1 - m) / 12;
};

interface Metric {
  k: MK;
  l: string;
  /** 무엇을 견주는지 한 줄 */
  sub: string;
  /** 클수록 좋은가 */
  hi: boolean;
  get: (r: Row) => number | null;
  show: (v: number) => string;
  /** 가운데 값을 가맹점 5곳 이상 브랜드로만 (아주 작은 브랜드가 값을 흔들지 않게. 옛 화면과 같은 규칙) */
  big5?: boolean;
  /** 이 만큼 안쪽이면 비슷 */
  tol: (med: number) => number;
}
const METRICS: Metric[] = [
  { k: 'month', l: '가맹점 평균 월매출', sub: '클수록 좋아요', hi: true, get: (r) => r.month, show: manF, big5: true, tol: (m) => m * 0.05 },
  {
    k: 'pay',
    l: '창업 비용 회수',
    sub: '창업 비용 ÷ 월매출 · 짧을수록 좋아요',
    hi: false,
    get: (r) => (r.cost != null && r.month ? r.cost / r.month : null),
    show: (v) => `${v.toFixed(1)}달 치`,
    big5: true,
    tol: (m) => m * 0.05,
  },
  { k: 'cost', l: '창업 비용', sub: '적을수록 좋아요', hi: false, get: (r) => r.cost, show: manF, tol: (m) => m * 0.05 },
  { k: 'fr', l: '가맹점 수', sub: '많을수록 좋아요', hi: true, get: (r) => r.fr, show: (v) => `${fmt(v)}곳`, tol: () => 1 },
  { k: 'net', l: `${YEAR}년 순증`, sub: '개점 − 종료 · 클수록 좋아요', hi: true, get: (r) => r.open - r.close, show: (v) => `${signed(v)}곳`, tol: () => 0 },
  { k: 'age', l: '가맹 사업 기간', sub: '길수록 믿음을 줘요', hi: true, get: (r) => yearsSince(r.since), show: (v) => `${Math.floor(v)}년`, tol: () => 1 },
];

/** 우리 줄: 데모 데이터로 센다 */
function ourRow(stores: Store[], month: number | null): Row {
  const base = COMP_BR[0];
  const own = stores.filter((s) => s.type !== 'PARTNER');
  const live = own.filter((s) => s.status === 'OPEN' || s.status === 'CHECK');
  const starts = own.map((s) => s.contractStart).filter((x): x is string => !!x).sort();
  return {
    name: BRAND.name,
    fr: live.filter((s) => s.type === 'FRANCHISE').length,
    dr: live.filter((s) => s.type === 'DIRECT').length,
    open: own.filter((s) => s.contractStart?.startsWith(String(YEAR))).length,
    close: own.filter((s) => s.status === 'CLOSED').length,
    month,
    cost: base[6],
    since: starts[0] ? starts[0].slice(0, 7).replace('-', '.') : base[7],
    memo: '우리 브랜드',
    us: true,
  };
}

function model(stores: Store[], ourMonth: number | null) {
  const us = ourRow(stores, ourMonth);
  const others: Row[] = COMP_BR.slice(1).map((b) => ({
    name: b[0],
    fr: b[1],
    dr: b[2],
    open: b[3],
    close: b[4],
    month: b[5] == null ? null : b[5] / 12,
    cost: b[6] || null,
    since: b[7],
    memo: b[8],
    us: false,
  }));
  const R = [us, ...others];
  const stat = METRICS.map((m) => {
    const all = R.map((r) => ({ r, v: m.get(r) })).filter((x): x is { r: Row; v: number } => x.v != null);
    const base = m.big5 ? all.filter((x) => x.r.fr >= 5) : all;
    const med = median(base.map((x) => x.v));
    const better = (a: number, b: number) => (m.hi ? a > b : a < b);
    const rankOf = (v: number) => 1 + all.filter((x) => better(x.v, v)).length;
    const ov = m.get(us);
    let vd: Verdict | null = null;
    if (ov != null && med != null) vd = Math.abs(ov - med) <= m.tol(med) ? 'even' : better(ov, med) ? 'win' : 'lose';
    return { m, all, n: all.length, nBase: base.length, med, ov, vd, rank: ov == null ? null : rankOf(ov), rankOf };
  });
  const cnt = { win: 0, even: 0, lose: 0 } as Record<Verdict, number>;
  stat.forEach((s) => s.vd && cnt[s.vd]++);
  return { us, others, R, stat, cnt };
}
type M = ReturnType<typeof model>;
type Stat = M['stat'][number];

/** 가운데 값과 견준 한 줄 */
function say(s: Stat) {
  const { m, ov, med } = s;
  if (ov == null || med == null) return '값이 없어요';
  const d = ov - med;
  if (s.vd === 'even') return `가운데 값 ${josa(m.show(med), '과', '와')} 비슷해요`;
  switch (m.k) {
    case 'month':
      return ov / med >= 1.5 ? `가운데 값 ${manS(med)}의 ${(ov / med).toFixed(1)}배예요` : `가운데 값 ${manS(med)}보다 ${Math.round(Math.abs(ov / med - 1) * 100)}% ${d > 0 ? '높아요' : '낮아요'}`;
    case 'pay':
      return `가운데 값 ${med.toFixed(1)}달 치보다 ${d < 0 ? '빨리' : '늦게'} 돌아와요`;
    case 'cost':
      return `가운데 값 ${manS(med)}보다 ${manS(Math.abs(d))} ${d < 0 ? '적어요' : '많아요'}`;
    case 'fr':
      return `가운데 값 ${fmt(med)}곳보다 ${fmt(Math.abs(d))}곳 ${d > 0 ? '많아요' : '적어요'}`;
    case 'net':
      return `가운데 브랜드는 ${signed(med)}곳, 우리는 ${signed(ov)}곳이에요`;
    case 'age':
      return `가운데 값 ${Math.floor(med)}년보다 ${d > 0 ? '오래됐어요' : '짧아요'}`;
  }
}

function Vd({ v }: { v: Verdict | null }) {
  if (!v) return <span className="tb-lv">—</span>;
  const [l, t] = VD[v];
  return <span className={`tb-lv ${t ? `is-${t}` : ''}`}>{l}</span>;
}

/** 금액 큰 숫자: 억 · 만 은 한 단계 작게 */
function BigMan({ v }: { v: number }) {
  return (
    <>
      {manW(v)
        .split(/(억|만)/)
        .map((s, i) => (s === '억' || s === '만' ? <span key={i} className="tb-u">{s}</span> : s.trim()))}
    </>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function BrandK({ m, canSales }: { m: M; canSales: boolean }) {
  const sm = m.stat.find((s) => s.m.k === 'month')!;
  const sf = m.stat.find((s) => s.m.k === 'fr')!;
  // 매출이 가운데 값 이상인 브랜드 중 1년에 가장 많이 늘어난 곳 (작은 배달형 브랜드는 빼고)
  const grow = [...m.others]
    .filter((r) => r.month != null && sm.med != null && r.month >= sm.med)
    .sort((a, b) => b.open - b.close - (a.open - a.close))[0];
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        우리 가맹점 평균 월매출<TbTag>{YEAR}년</TbTag>
      </p>
      <p className="tb-hero-v">{m.us.month ? <BigMan v={m.us.month} /> : '—'}</p>
      <p className="tb-hero-d">
        {m.us.month && sm.rank ? (
          <>
            <TbTag tone="accent">
              {sm.n}곳 중 {sm.rank}위
            </TbTag>
            <span>{say(sm)}</span>
          </>
        ) : (
          <span>{canSales ? `${YEAR}년 POS 매출이 없어요` : '매출 보기 권한이 있어야 우리 매출이 보여요'}</span>
        )}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>견준 항목 {m.stat.filter((s) => s.vd).length}개</dt>
          <dd className="tb-comp-wl">
            <span className="is-win">이김 {m.cnt.win}</span>
            <span>비슷 {m.cnt.even}</span>
            <span className="is-lose">짐 {m.cnt.lose}</span>
          </dd>
        </div>
        <div>
          <dt>가맹점</dt>
          <dd>
            <span>{sf.rank ? `${sf.n}곳 중 ${sf.rank}위` : ''}</span>
            {m.us.fr}곳{m.us.dr ? ` + 직영 ${m.us.dr}` : ''}
          </dd>
        </div>
        <div>
          <dt>{YEAR}년 개점 · 종료</dt>
          <dd>
            <span>
              +{m.us.open} / −{m.us.close}
            </span>
            {signed(m.us.open - m.us.close)}곳
          </dd>
        </div>
        {grow ? (
          <div>
            <dt>빠르게 크는 곳</dt>
            <dd>
              <span>{grow.name}</span>
              {signed(grow.open - grow.close)}곳
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 항목별 위치 (점 띠) ---------- */
function Strips({ m }: { m: M }) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>항목별 우리 위치</h2>
        <p>점 하나 = 브랜드 · 오른쪽일수록 좋아요 · 세로선 = 가운데 값</p>
      </header>
      <ul className="tb-comp-strip">
        {m.stat.map((s) => {
          const N = s.n;
          const pos = (rank: number) => (N > 1 ? (N - rank) / (N - 1) : 0.5) * 100;
          const medPos = s.med == null ? null : pos(s.rankOf(s.med) - (s.all.some((x) => x.v === s.med) ? 0 : 0.5));
          return (
            <li key={s.m.k}>
              <div className="l">
                <p className="k">{s.m.l}</p>
                <p className="v">{s.ov == null ? '—' : s.m.show(s.ov)}</p>
              </div>
              <div className="t" role="img" aria-label={`${s.m.l}: ${N}곳 중 ${s.rank ?? '—'}위`}>
                <i className="ln" />
                {medPos != null ? <i className="md" style={{ left: `${medPos}%` }} /> : null}
                {s.all
                  .filter((x) => !x.r.us)
                  .map((x) => (
                    <i key={x.r.name} className="d" style={{ left: `${pos(s.rankOf(x.v))}%` }} title={`${x.r.name} ${s.m.show(x.v)}`} />
                  ))}
                {s.rank ? <i className="d is-us" style={{ left: `${pos(s.rank)}%` }} title={`우리 ${s.ov == null ? '' : s.m.show(s.ov)}`} /> : null}
              </div>
              <div className="r">
                <Vd v={s.vd} />
                <p>{s.rank ? `${N}곳 중 ${s.rank}위` : '—'}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="tb-legend tb-comp-strip-k">
        <span>
          <i className="tb-sw tb-comp-sw-us" />
          {BRAND.name}
        </span>
        <span>
          <i className="tb-sw tb-comp-sw-o" />
          다른 쭈꾸미 브랜드
        </span>
        <span>
          <i className="tb-comp-sw-md" />
          가운데 값
        </span>
      </p>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 이김 · 짐 ---------- */
function WinLose({ m }: { m: M }) {
  const col = (v: Verdict) => m.stat.filter((s) => s.vd === v);
  const Item = ({ s }: { s: Stat }) => (
    <li>
      <p className="k">
        {s.m.l}
        <span>{s.rank ? `${s.n}곳 중 ${s.rank}위` : ''}</span>
      </p>
      <p className="v">{s.ov == null ? '—' : s.m.show(s.ov)}</p>
      <p className="d">{say(s)}</p>
    </li>
  );
  const even = col('even');
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>이기는 곳 · 지는 곳</h2>
        <p>쭈꾸미 브랜드 가운데 값과 견줘요</p>
      </header>
      <div className="tb-comp-wlc">
        {(['win', 'lose'] as const).map((v) => (
          <section key={v} className={`is-${v}`}>
            <h3>
              {v === 'win' ? '이기는 곳' : '지는 곳'} <span>{col(v).length}</span>
            </h3>
            {col(v).length ? (
              <ul>
                {col(v).map((s) => (
                  <Item key={s.m.k} s={s} />
                ))}
              </ul>
            ) : (
              <p className="tb-comp-none">{v === 'win' ? '가운데 값보다 나은 항목이 없어요' : '가운데 값보다 못한 항목이 없어요'}</p>
            )}
          </section>
        ))}
      </div>
      {even.length ? (
        <p className="tb-comp-even">
          <b>비슷</b>
          {even.map((s) => `${s.m.l} ${s.ov == null ? '' : s.m.show(s.ov)}`).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 브랜드 지도 (창업 비용 × 월매출) ---------- */
function BrandMap({ m, onPick }: { m: M; onPick: (r: Row) => void }) {
  const L = m.R.filter((r) => r.month != null && r.cost != null) as (Row & { month: number; cost: number })[];
  const miss = m.R.filter((r) => r.month == null).map((r) => r.name);
  const xMax = Math.ceil((Math.max(...L.map((r) => r.cost)) * 1.08) / 5000) * 5000;
  const yMax = Math.ceil((Math.max(...L.map((r) => r.month)) * 1.1) / 5000) * 5000;
  const sCost = m.stat.find((s) => s.m.k === 'cost')!.med;
  const sMon = m.stat.find((s) => s.m.k === 'month')!.med;
  const top = new Set([...L].filter((r) => !r.us).sort((a, b) => b.month - a.month).slice(0, 3).map((r) => r.name));
  const size = (fr: number) => 2 * Math.round(3 + Math.sqrt(fr) * 0.8);
  // 이름표: 오른쪽 40% 안의 점은 이름을 왼쪽에. 이름 붙은 점끼리 세로로 가까우면 위 · 아래로 비켜 준다
  const lab = [...L].filter((r) => r.us || top.has(r.name)).sort((a, b) => b.month - a.month);
  const place = new Map<string, string>();
  lab.forEach((r, i) => {
    const side = r.cost / xMax > 0.6 ? 'is-l' : '';
    const prev = lab[i - 1];
    const near = prev && Math.abs(prev.month - r.month) / yMax < 0.08 && Math.abs(prev.cost - r.cost) / xMax < 0.3;
    if (near) place.set(prev.name, `${place.get(prev.name) ?? ''} is-up`);
    place.set(r.name, `${side} ${near ? 'is-dn' : ''}`);
  });
  const xt = Array.from({ length: Math.floor(xMax / 5000) + 1 }, (_, i) => i * 5000);
  const yt = Array.from({ length: Math.floor(yMax / 5000) + 1 }, (_, i) => i * 5000);
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>브랜드 지도</h2>
        <p>가로 = 창업 비용 · 세로 = 가맹점 평균 월매출 · 점 크기 = 가맹점 수</p>
      </header>
      <div className="tb-comp-map">
        <div className="pl" role="img" aria-label="창업 비용과 월매출로 본 쭈꾸미 브랜드 위치">
          {yt.map((v) => (
            <span key={`y${v}`} className="gy" style={{ bottom: `${(v / yMax) * 100}%` }}>
              <em>{v ? manS(v) : '0'}</em>
            </span>
          ))}
          {xt.map((v) => (
            <span key={`x${v}`} className="gx" style={{ left: `${(v / xMax) * 100}%` }}>
              <em>{v ? manS(v) : ''}</em>
            </span>
          ))}
          {sCost != null ? <i className="mx" style={{ left: `${(sCost / xMax) * 100}%` }} /> : null}
          {sMon != null ? <i className="my" style={{ bottom: `${(sMon / yMax) * 100}%` }} /> : null}
          <span className="q q1">적게 들고 많이 벌어요</span>
          <span className="q q4">많이 들고 적게 벌어요</span>
          {L.map((r) => {
            const sz = size(r.fr + r.dr);
            return (
              <button
                key={r.name}
                type="button"
                className={`pt ${r.us ? 'is-us' : ''}`}
                style={{ left: `${(r.cost / xMax) * 100}%`, bottom: `${(r.month / yMax) * 100}%`, width: sz, height: sz }}
                title={`${r.name} · 창업 ${manS(r.cost)} · 월 ${manS(r.month)} · 가맹 ${r.fr}곳`}
                onClick={() => !r.us && onPick(r)}
              >
                {r.us || top.has(r.name) ? <em className={place.get(r.name)}>{r.us ? `우리 · ${r.name}` : r.name}</em> : null}
              </button>
            );
          })}
        </div>
      </div>
      <p className="tb-foot">
        세로 · 가로 점선 = 가운데 값. 점을 누르면 우리와 견줘요.{miss.length ? ` 매출을 공개하지 않은 ${miss.join(' · ')}은 빠졌어요.` : ''}
      </p>
    </div>
  );
}

/* ---------- 브랜드별 비교 ---------- */
type SortK = 'month' | 'fr' | 'net' | 'cost';
const SORTS: [SortK, string][] = [
  ['month', '월매출'],
  ['fr', '가맹점 수'],
  ['net', '개점 · 종료'],
  ['cost', '창업 비용'],
];
function List({ m, onPick }: { m: M; onPick: (r: Row) => void }) {
  const [k, setK] = useState<SortK>('month');
  const [table, setTable] = useState(false);
  const val = (r: Row) => (k === 'month' ? r.month : k === 'fr' ? r.fr + r.dr : k === 'net' ? r.open - r.close : r.cost);
  const L = [...m.R].sort((a, b) => {
    const va = val(a),
      vb = val(b);
    if (va == null) return 1;
    if (vb == null) return -1;
    if (k === 'cost') return va - vb;
    if (k === 'net' && vb === va) return b.open - a.open;
    return vb - va;
  });
  const max = Math.max(...m.R.map((r) => (k === 'net' ? Math.max(r.open, r.close) : (val(r) ?? 0))));
  const medK = k === 'fr' ? 'fr' : k === 'net' ? null : k;
  const med = medK ? m.stat.find((s) => s.m.k === medK)!.med : null;
  const note: Record<SortK, string> = {
    month: '많은 순 · 세로선 = 가운데 값(가맹점 5곳 이상 브랜드)',
    fr: '많은 순 · 옅은 칸 = 직영 · 세로선 = 가운데 값',
    net: `${YEAR}년 순증 큰 순 · 왼쪽 = 종료 · 해지, 오른쪽 = 개점`,
    cost: '적은 순 · 세로선 = 가운데 값',
  };
  return (
    <TbPanel
      title="브랜드별 비교"
      note={`정보공개서 ${YEAR}년 말 기준 · ${COMP_AT.slice(5).replace('-', '/')} 수집 · 줄을 누르면 우리와 견줘요`}
      actions={
        <div className="tb-chips" role="group" aria-label="견줄 기준">
          {SORTS.map(([v, l]) => (
            <button key={v} type="button" className="tb-chip" aria-pressed={k === v} onClick={() => setK(v)}>
              {l}
            </button>
          ))}
        </div>
      }
    >
      <p className="tb-comp-bl-n">{note[k]}</p>
      <div className="tb-comp-bl" role="table" aria-label="쭈꾸미 브랜드별 비교">
        <div className="tb-comp-bl-h" role="row">
          <span role="columnheader" />
          <span role="columnheader">브랜드</span>
          <span role="columnheader">{SORTS.find((x) => x[0] === k)![1]}</span>
          <span role="columnheader" className={`c ${k === 'month' ? 'is-sel' : ''}`}>
            월매출
          </span>
          <span role="columnheader" className={`c ${k === 'fr' ? 'is-sel' : ''}`}>
            가맹점
          </span>
          <span role="columnheader" className={`c ${k === 'net' ? 'is-sel' : ''}`}>
            개점 · 종료
          </span>
          <span role="columnheader" className={`c ${k === 'cost' ? 'is-sel' : ''}`}>
            창업 비용
          </span>
        </div>
        {L.map((r, i) => {
          const v = val(r);
          return (
            <div
              key={r.name}
              role="row"
              tabIndex={r.us ? undefined : 0}
              className={`tb-comp-bl-r ${r.us ? 'is-us' : ''}`}
              onClick={() => !r.us && onPick(r)}
              onKeyDown={(e) => !r.us && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(r))}
            >
              <span role="cell" className="o">
                {v == null ? '' : i + 1}
              </span>
              <span role="cell" className="n">
                <b>{r.name}</b>
                {r.us ? <span className="tb-lv is-us">우리</span> : r.memo ? <em>{r.memo}</em> : null}
              </span>
              <span role="cell" className={`b ${k === 'net' ? 'is-div' : ''}`}>
                {k === 'net' ? (
                  <>
                    <i className="z" />
                    <i className="dn" style={{ width: `${(r.close / max) * 50}%` }} />
                    <i className="up" style={{ width: `${(r.open / max) * 50}%` }} />
                  </>
                ) : v == null ? (
                  <em>공개 안 함</em>
                ) : (
                  <>
                    <i className="f" style={{ width: `${((k === 'fr' ? r.fr : v) / max) * 100}%` }} />
                    {k === 'fr' && r.dr ? <i className="f2" style={{ width: `${(r.dr / max) * 100}%` }} /> : null}
                    {med != null ? <i className="md" style={{ left: `${(med / max) * 100}%` }} /> : null}
                  </>
                )}
              </span>
              <span role="cell" className={`c ${k === 'month' ? 'is-sel' : ''}`}>
                {r.month == null ? '—' : manF(r.month)}
              </span>
              <span role="cell" className={`c ${k === 'fr' ? 'is-sel' : ''}`}>
                {r.fr}곳{r.dr ? <em>+{r.dr}</em> : null}
              </span>
              <span role="cell" className={`c ${k === 'net' ? 'is-sel' : ''}`}>
                <b className={r.open - r.close > 0 ? 'is-up' : r.open - r.close < 0 ? 'is-down' : ''}>{signed(r.open - r.close)}</b>
                <em>
                  (+{r.open} −{r.close})
                </em>
              </span>
              <span role="cell" className={`c ${k === 'cost' ? 'is-sel' : ''}`}>
                {r.cost == null ? '—' : manF(r.cost)}
              </span>
            </div>
          );
        })}
      </div>
      {table ? <FullTable m={m} /> : null}
      <button type="button" className={`tb-more ${table ? 'is-open' : ''}`} aria-expanded={table} onClick={() => setTable((x) => !x)}>
        {table ? '표 접기' : '정보공개서 표로 보기'}
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </TbPanel>
  );
}

/** 옛 화면의 표 그대로 (가맹 시작 · 직영 · 신규 · 종료를 숫자로 다 보고 싶을 때) */
function FullTable({ m }: { m: M }) {
  const L = [...m.R].sort((a, b) => (b.month ?? -1) - (a.month ?? -1));
  return (
    <div className="tb-comp-tbl-w">
      <table className="tb-comp-tbl">
        <thead>
          <tr>
            <th>브랜드</th>
            <th className="r">가맹점</th>
            <th className="r">직영</th>
            <th className="r">{YEAR} 신규</th>
            <th className="r">종료 · 해지</th>
            <th className="r">가맹점 평균 월매출</th>
            <th className="r">창업 비용</th>
            <th>가맹 시작</th>
          </tr>
        </thead>
        <tbody>
          {L.map((r) => (
            <tr key={r.name} className={r.us ? 'is-us' : ''}>
              <td>
                {r.name}
                {r.memo ? <em>{r.memo}</em> : null}
              </td>
              <td className="r">{r.fr}</td>
              <td className="r">{r.dr || '—'}</td>
              <td className={`r ${r.open >= 10 ? 'is-up' : ''}`}>{r.open}</td>
              <td className={`r ${r.close >= 3 ? 'is-down' : ''}`}>{r.close}</td>
              <td className="r">{r.month == null ? '—' : manF(r.month)}</td>
              <td className="r">{r.cost == null ? '—' : manF(r.cost)}</td>
              <td>{r.since}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- 이렇게 읽어요 ---------- */
function Read({ m }: { m: M }) {
  const sm = m.stat.find((s) => s.m.k === 'month')!;
  const big = [...m.others].filter((r) => r.month != null).sort((a, b) => b.month! - a.month!).slice(0, 2);
  const fast = [...m.others]
    .filter((r) => !big.includes(r) && r.cost != null && r.cost < (m.stat.find((s) => s.m.k === 'cost')!.med ?? 0))
    .sort((a, b) => b.open - a.open)
    .slice(0, 2);
  const net = m.us.open - m.us.close;
  const L: string[] = [];
  if (m.us.month != null && sm.med != null)
    L.push(
      m.us.month >= sm.med
        ? `우리 가맹점 평균 월매출(약 ${manS(m.us.month)})은 쭈꾸미 브랜드 가운데 값(${manS(sm.med)})보다 높아요. 가맹 상담 때 매장 매출을 앞에 두면 좋아요.`
        : `우리 가맹점 평균 월매출(약 ${manS(m.us.month)})은 쭈꾸미 브랜드 가운데 값(${manS(sm.med)})보다 낮아요. 상담 때는 매출보다 창업 비용 대비 수익성을 앞에 두는 게 좋아요.`,
    );
  if (big.length === 2)
    L.push(
      `${josa(big.map((r) => r.name).join(' · '), '은', '는')} 큰 매장(창업 ${manS(Math.min(big[0].cost ?? 0, big[1].cost ?? 0))}~${manS(Math.max(big[0].cost ?? 0, big[1].cost ?? 0))})으로 월 ${manS(Math.min(big[0].month!, big[1].month!))} 넘게 팔아요.${
        fast.length ? ` ${josa(fast.map((r) => r.name).join(' · '), '은', '는')} 작은 돈으로 여는 매장이라 가맹점 수가 빠르게 늘어요(1년 ${fast.map((r) => `+${r.open}`).join(' · ')}).` : ''
      }`,
    );
  L.push(
    net < 0
      ? `${YEAR}년 우리는 개점 ${m.us.open} · 종료 ${m.us.close}로 줄었어요. 가맹 개설 관리와 매장 진단으로 문 닫는 매장을 줄이는 게 먼저예요.`
      : net > 0
        ? `${YEAR}년 우리는 개점 ${m.us.open} · 종료 ${m.us.close}로 늘었어요. 늘어난 매장이 자리 잡도록 첫 3개월 매출을 챙겨 주세요.`
        : `${YEAR}년 우리는 개점 · 종료가 같아 그대로예요.`,
  );
  return (
    <TbPanel title="이렇게 읽어요">
      <ul className="tb-comp-read">
        {L.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </TbPanel>
  );
}

/* ---------- 우리와 견주기 (팝업) ---------- */
function VsDialog({ m, r, onClose }: { m: M; r: Row; onClose: () => void }) {
  return (
    <CompDialog
      title={`${r.name} · 우리와 견주기`}
      note={`가맹 시작 ${r.since}${r.memo ? ` · ${r.memo}` : ''} · 정보공개서 ${YEAR}년 말 기준`}
      onClose={onClose}
      footer={
        <button type="button" className="tb-btn" onClick={onClose}>
          닫기
        </button>
      }
    >
      <div className="tb-comp-vs">
        <div className="tb-comp-vs-h">
          <span />
          <span className="us">우리</span>
          <span>{r.name}</span>
          <span />
        </div>
        {METRICS.map((mt) => {
          const a = mt.get(m.us),
            b = mt.get(r);
          let vd: Verdict | null = null;
          if (a != null && b != null) vd = Math.abs(a - b) <= mt.tol(Math.abs(b)) ? 'even' : (mt.hi ? a > b : a < b) ? 'win' : 'lose';
          const bars = mt.k !== 'net' && a != null && b != null && Math.max(a, b) > 0;
          const mx = bars ? Math.max(a!, b!) : 1;
          return (
            <div key={mt.k} className="tb-comp-vs-r">
              <p className="k">
                {mt.l}
                <em>{mt.sub}</em>
              </p>
              <p className="v us">
                {a == null ? '—' : mt.show(a)}
                {bars ? <i style={{ width: `${(a! / mx) * 100}%` }} /> : null}
              </p>
              <p className="v">
                {b == null ? '—' : mt.show(b)}
                {bars ? <i style={{ width: `${(b! / mx) * 100}%` }} /> : null}
              </p>
              <p className="j">{vd ? <Vd v={vd} /> : <span className="tb-lv">—</span>}</p>
            </div>
          );
        })}
      </div>
      <p className="tb-comp-vs-f">이김 · 짐은 우리 쪽에서 본 거예요. 가맹점 수는 직영을 빼고 셌어요.</p>
    </CompDialog>
  );
}

export function BrandN({ stores, canSales }: { stores: Store[] | null; canSales: boolean | null }) {
  const v = useOption('comp_brand');
  // 우리 월매출: 정보공개서와 같은 해(2025년)의 POS 매출을 매장 평균으로. 매출 권한이 없으면 부르지 않는다
  const [ourMonth, setOurMonth] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (canSales == null) return;
    if (!canSales) return setOurMonth(null);
    api<{ rows: { months: (number | null)[] }[] }>(`sales/monthly?year=${YEAR}`)
      .then((r) => {
        const L = r.rows.flatMap((x) => x.months).filter((x): x is number => !!x);
        setOurMonth(L.length ? L.reduce((a, x) => a + x, 0) / L.length / 10000 : null);
      })
      .catch((e: Error) => {
        toast(e.message);
        setOurMonth(null);
      });
  }, [canSales]);
  const m = useMemo(() => (stores && ourMonth !== undefined ? model(stores, ourMonth) : null), [stores, ourMonth]);
  const [pick, setPick] = useState<Row | null>(null);

  if (!m) return <CompSk label="경쟁 브랜드를 불러오는 중" />;
  return (
    <div className="tb-stack tb-comp-brand">
      <section className="tb-panel tb-hero tb-comp-hero">
        <BrandK m={m} canSales={!!canSales} />
        {v === 'b' ? <WinLose m={m} /> : v === 'c' ? <BrandMap m={m} onPick={setPick} /> : <Strips m={m} />}
      </section>
      <List m={m} onPick={setPick} />
      <Read m={m} />
      <p className="tb-foot">
        출처: 공정거래위원회 가맹사업거래 정보공개서 값을 정리한 프차몰(fchamall.com). 평균 매출은 가맹점주 신고 기준이라 입지 · 규모에 따라 차이가 커요. 정보공개서는 1년에 한 번
        바뀌어서 내년 4~5월에 다시 모으면 돼요. 우리 줄은 {YEAR}년 POS 매출(매장 평균) · 지금 운영 매장 · 문 닫은 매장으로 셌어요.
      </p>
      {pick ? <VsDialog m={m} r={pick} onClose={() => setPick(null)} /> : null}
    </div>
  );
}
