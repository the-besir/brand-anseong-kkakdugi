'use client';

import { useEffect, useState } from 'react';
import { TbPanel, TbSelect, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { fmt, ymNow, type SetSub, type Sub } from '../sales-data';
import { SalesSk } from '../ui';

/* =====================================================================
 * 고객 분석 2차: 다른 매출 탭 2차와 같은 틀.
 *   조절 줄: 기간(3 · 6 · 12 · 24개월) · 매장
 *   ① 윗부분 왼쪽: 재방문 손님 비율(큰 숫자) · 지난 같은 길이 기간 대비 · 단골 · 동행 · 영수증 단가 · 대기
 *      윗부분 오른쪽: 매장별 재방문(브랜드 평균 세로선, 누르면 그 매장만)
 *   ② 월별 재방문 ③ 방문 횟수 분포(달을 고르면 그 달만) ④ 누구와 · 왜 ⑤ 매장별 손님 ⑥ 영수증 · 결제
 * 계산은 기존 other.tsx (SalesCust) 와 같다. 서버 sales/customers:
 *   네이버 방문자 리뷰의 몇 번째 방문 · 동행 · 목적 · 예약 · 대기, POS 일매출 · 영수증.
 * ===================================================================== */

interface CustRow { storeId: string; ym: string; vc: number | null; comp: string[]; purp: string[]; res: 'yes' | 'no' | null; wait: 'now' | 'short' | 'long' | null }
interface CustData {
  from: string;
  months: number;
  stores: { id: string; name: string }[];
  missing: number;
  rows: CustRow[];
  tickets: { storeId: string; ym: string; total: number; orders: number }[];
  receipts?: { storeId: string; ym: string; n: number; amount: number; b: number[]; c: Record<string, number> | null }[];
}
type VRow = CustRow & { vc: number };

const COMP: [string, string][] = [['연인', '연인 · 배우자'], ['친구', '친구'], ['동료', '지인 · 동료'], ['가족', '가족'], ['혼자', '혼자']];
const VL = ['1번째', '2번째', '3번째', '4번째', '5번째+'];
const BL = ['3만 원 미만', '3~6만 원', '6~10만 원', '10만 원 이상'];
const CARD: [string, string][] = [['신용', '신용카드'], ['체크', '체크카드'], ['법인', '법인 · 기업카드'], ['간편', '간편결제'], ['미확인', '확인 안 됨']];
const PERIODS: [number, string][] = [[3, '3개월'], [6, '6개월'], [12, '12개월'], [24, '24개월']];

const pc = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const pcS = (a: number, b: number) => { const v = pc(a, b); return v == null ? '—' : `${v}%`; };
const bucket = (vc: number) => Math.min(vc, 5) - 1;
const won = (v: number) => `${fmt(Math.round(v))}원`;
const mLabel = (ym: string) => `${Number(ym.slice(5))}월`;

function ymsBack(n: number) {
  const out: string[] = [];
  let [y, m] = ymNow().split('-').map(Number);
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m--;
    if (!m) { m = 12; y--; }
  }
  return out;
}

function view(d: CustData, N: number, cs: string, vm: string) {
  const all = ymsBack(Math.min(36, N * 2));
  const yms = all.slice(-N);
  const pyms = all.length >= N * 2 ? all.slice(0, N) : [];
  const inS = (id: string) => !cs || id === cs;
  const pick = (set: Set<string>) => d.rows.filter((r) => set.has(r.ym) && inS(r.storeId));
  const R = pick(new Set(yms));
  const V = R.filter((r) => r.vc != null) as VRow[];
  const PV = pick(new Set(pyms)).filter((r) => r.vc != null) as VRow[];
  const re = V.filter((r) => r.vc >= 2).length, loyal = V.filter((r) => r.vc >= 3).length;
  const rr = pc(re, V.length), prr = PV.length >= 30 ? pc(PV.filter((r) => r.vc >= 2).length, PV.length) : null;
  // 동행 · 목적 · 예약 · 대기
  const cN = COMP.map(([k]) => R.filter((r) => r.comp.includes(k)).length);
  const cTot = cN.reduce((a, v) => a + v, 0);
  const comp = COMP.map(([k, l], i) => ({ k, l, v: cN[i], p: pc(cN[i], cTot) }));
  const topC = cTot ? [...comp].sort((a, b) => b.v - a.v)[0] : null;
  const tagged = R.filter((r) => r.comp.length || r.purp.length || r.res || r.wait);
  const pm = new Map<string, number>();
  for (const r of tagged) for (const p of new Set(r.purp)) pm.set(p, (pm.get(p) ?? 0) + 1);
  const purp = [...pm].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => ({ k, v, p: pc(v, tagged.length) }));
  const resL = R.filter((r) => r.res), waitL = R.filter((r) => r.wait);
  const resP = pc(resL.filter((r) => r.res === 'yes').length, resL.length);
  const nowP = pc(waitL.filter((r) => r.wait === 'now').length, waitL.length);
  const longP = pc(waitL.filter((r) => r.wait === 'long').length, waitL.length);
  // 영수증 단가
  const tk = (set: Set<string>) => d.tickets.filter((t) => set.has(t.ym) && inS(t.storeId));
  const T = tk(new Set(yms)), PT = tk(new Set(pyms));
  const tAvg = (L: typeof T) => { const o = L.reduce((a, t) => a + t.orders, 0); return o ? L.reduce((a, t) => a + t.total, 0) / o : null; };
  const ticket = tAvg(T), pticket = pyms.length ? tAvg(PT) : null;
  const tOrd = T.reduce((a, t) => a + t.orders, 0);
  // 최근 12개월 재방문 (윗부분 A · 아래 패널)
  const trend = yms.slice(-12).map((ym) => {
    const L = V.filter((r) => r.ym === ym);
    return { ym, n: L.length, p: pc(L.filter((r) => r.vc >= 2).length, L.length) };
  });
  // 방문 횟수 분포 (달을 고르면 그 달만)
  const vmOk = vm && yms.includes(vm) ? vm : '';
  const VM = vmOk ? V.filter((r) => r.ym === vmOk) : V;
  const distOf = (L: VRow[]) => ({ n: L.length, b: VL.map((_, i) => L.filter((r) => bucket(r.vc) === i).length), avg: L.length ? L.reduce((a, r) => a + r.vc, 0) / L.length : null });
  const dist = distOf(VM);
  const compDist = COMP.map(([k, l]) => ({ k, l, ...distOf(VM.filter((r) => r.comp.includes(k))) }));
  // 매장별
  const ymSet = new Set(yms), last = yms[yms.length - 1];
  const RC = (d.receipts ?? []).filter((r) => ymSet.has(r.ym));
  const stores = d.stores
    .map((s) => {
      const L = d.rows.filter((r) => r.storeId === s.id && ymSet.has(r.ym) && r.vc != null) as VRow[];
      const TT = d.tickets.filter((t) => t.storeId === s.id && ymSet.has(t.ym));
      const o = TT.reduce((a, t) => a + t.orders, 0);
      const lt = TT.filter((t) => t.ym === last), lo = lt.reduce((a, t) => a + t.orders, 0);
      const rc = RC.filter((r) => r.storeId === s.id);
      const b = [0, 0, 0, 0];
      let c: Record<string, number> | null = null;
      for (const r of rc) {
        r.b.forEach((v, i) => (b[i] += v));
        if (r.c) { c ??= {}; for (const [k, v] of Object.entries(r.c)) c[k] = (c[k] ?? 0) + v; }
      }
      const cTotS = c ? CARD.reduce((a, [k]) => a + (c![k] ?? 0), 0) : 0;
      return {
        id: s.id, name: s.name, n: L.length,
        rr: pc(L.filter((r) => r.vc >= 2).length, L.length), lr: pc(L.filter((r) => r.vc >= 3).length, L.length),
        ticket: o ? TT.reduce((a, t) => a + t.total, 0) / o : null,
        lticket: lo ? lt.reduce((a, t) => a + t.total, 0) / lo : null,
        orders: o, b, corp: c ? pc(c['법인'] ?? 0, cTotS) : null,
      };
    })
    .filter((s) => s.n || s.orders)
    .sort((a, b) => (b.rr ?? -1) - (a.rr ?? -1));
  // 영수증 · 결제 (매장 고르면 그 매장)
  const RCs = RC.filter((r) => inS(r.storeId));
  const rb = [0, 0, 0, 0];
  let rn = 0, ramt = 0;
  const card: Record<string, number> = {};
  let cardStores = 0;
  const seen = new Set<string>();
  for (const r of RCs) {
    r.b.forEach((v, i) => (rb[i] += v));
    rn += r.n;
    ramt += r.amount;
    if (r.c) { if (!seen.has(r.storeId)) { seen.add(r.storeId); cardStores++; } for (const [k, v] of Object.entries(r.c)) card[k] = (card[k] ?? 0) + v; }
  }
  const cardTot = CARD.reduce((a, [k]) => a + (card[k] ?? 0), 0);
  return {
    yms, pyms, R, V, re, rr, prr, loyal, lr: pc(loyal, V.length), comp, cTot, topC, tagged, purp, resP, nowP, longP,
    ticket, pticket, tOrd, trend, vm: vmOk, dist, compDist, stores, rb, rn, ramt, card, cardTot, cardStores,
  };
}
type V = ReturnType<typeof view>;

/* ---------- 차이 이름표 (%p) ---------- */
function Pp({ v }: { v: number | null }) {
  if (v == null) return <span className="tb-delta tb-flat tb-delta-chip">—</span>;
  const cls = v > 0 ? 'tb-up' : v < 0 ? 'tb-down' : 'tb-flat';
  return (
    <span className={`tb-delta tb-delta-chip ${cls}`}>
      {v ? (
        <svg className="tb-delta-i" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
          <path d={v > 0 ? 'M4 1l3.5 6h-7z' : 'M4 7L.5 1h7z'} />
        </svg>
      ) : null}
      <span className="tb-sr">{v > 0 ? '오름' : v < 0 ? '내림' : '변화 없음'}</span>
      {Math.abs(v)}%p
    </span>
  );
}

/** 순서가 있는 값(몇 번째 방문, 영수증 단가 구간)을 한 줄 막대로. 진할수록 큰 값 */
function Ord({ b, labels, tall }: { b: number[]; labels: string[]; tall?: boolean }) {
  const t = b.reduce((a, v) => a + v, 0);
  if (!t) return <span className={`tb-ord ${tall ? 'is-tall' : ''} is-empty`} />;
  const step = labels.length === 4 ? [1, 3, 4, 5] : [1, 2, 3, 4, 5];
  return (
    <span className={`tb-ord ${tall ? 'is-tall' : ''}`} role="img" aria-label={labels.map((l, i) => `${l} ${pcS(b[i], t)}`).join(', ')}>
      {b.map((v, i) =>
        v ? (
          <i key={i} className={`o${step[i]}`} style={{ flexGrow: v }} title={`${labels[i]} ${pcS(v, t)}`}>
            {tall && v / t >= 0.08 ? pcS(v, t) : null}
          </i>
        ) : null,
      )}
    </span>
  );
}
function OrdKey({ labels }: { labels: string[] }) {
  const step = labels.length === 4 ? [1, 3, 4, 5] : [1, 2, 3, 4, 5];
  return (
    <p className="tb-legend tb-ord-key">
      {labels.map((l, i) => (
        <span key={l}><i className={`tb-sw o${step[i]}`} />{l}</span>
      ))}
    </p>
  );
}

/* ---------- 조절 줄 ---------- */
function Controls({ d, N, cs, set }: { d: CustData; N: number; cs: string; set: SetSub }) {
  const has = new Set(d.rows.map((r) => r.storeId));
  const options: TbOption[] = [{ value: '', label: '전체 매장' }, ...d.stores.filter((s) => has.has(s.id)).map((s) => ({ value: s.id, label: storeShort(s.name) }))];
  return (
    <div className="tb-ctl">
      <div className="tb-chips" role="group" aria-label="기간">
        {PERIODS.map(([v, l]) => (
          <button key={v} type="button" className="tb-chip" aria-pressed={N === v} onClick={() => set({ cuN: v, cuVm: '' })}>최근 {l}</button>
        ))}
      </div>
      <TbSelect label="매장" value={cs} options={options} onChange={(x) => set({ cuSt: x })} searchable />
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function CustK({ v, N, sname }: { v: V; N: number; sname: string }) {
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">최근 {N}개월 재방문 손님{sname ? ` · ${sname}` : ''}</p>
      <p className="tb-hero-v">{v.rr ?? '—'}<span className="tb-u">%</span></p>
      <p className="tb-hero-d">
        {v.prr != null && v.rr != null ? (
          <>
            <Pp v={v.rr - v.prr} />
            <span>그 전 {N}개월 대비</span>
          </>
        ) : (
          <span>리뷰 {fmt(v.V.length)}건 중 2번째 이상 방문</span>
        )}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>단골</dt>
          <dd><span>3번째 이상 방문</span>{v.lr == null ? '—' : `${v.lr}%`}</dd>
        </div>
        <div>
          <dt>가장 많은 동행</dt>
          <dd>{v.topC ? <><span>{v.topC.p}%</span>{v.topC.l}</> : '—'}</dd>
        </div>
        <div>
          <dt>평균 영수증 단가</dt>
          <dd>
            {v.ticket != null && v.pticket ? <span className={v.ticket >= v.pticket ? 'is-up' : 'is-down'}>{v.ticket >= v.pticket ? '+' : '-'}{Math.abs(Math.round((v.ticket / v.pticket - 1) * 1000) / 10)}%</span> : null}
            {v.ticket == null ? '—' : won(v.ticket)}
          </dd>
        </div>
        <div>
          <dt>10분 이상 기다림</dt>
          <dd><span>바로 입장 {v.nowP ?? '—'}%</span>{v.longP == null ? '—' : `${v.longP}%`}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 월별 재방문. 막대를 누르면 방문 횟수 분포가 그 달로 ---------- */
function Trend({ v, set }: { v: V; set: SetSub }) {
  const live = ymNow();
  const mx = Math.max(1, ...v.trend.map((o) => o.p ?? 0));
  return (
    <div className="tb-ybar tb-ybar-cu" role="group" aria-label="월별 재방문 비율">
      {v.trend.map((o) => (
        <button
          key={o.ym}
          type="button"
          className={`tb-ybar-c ${o.n < 10 ? 'is-thin' : ''}`}
          aria-pressed={o.ym === v.vm}
          onClick={() => set({ cuVm: o.ym === v.vm ? '' : o.ym })}
          aria-label={`${mLabel(o.ym)} 재방문 ${o.p ?? '—'}% · 리뷰 ${o.n}건`}
        >
          <span className="v">{o.p == null ? '' : `${o.p}%`}</span>
          <span className="b"><i style={{ height: `${o.p == null ? 0 : Math.max(2, (o.p / mx) * 100).toFixed(1)}%` }} /></span>
          <span className="y">{mLabel(o.ym)}{o.ym === live ? <em>진행 중</em> : null}</span>
          <span className="d">{o.n}건</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- 누구와 · 왜 ---------- */
function Who({ v }: { v: V }) {
  const cm = Math.max(1, ...v.comp.map((c) => c.p ?? 0));
  const pm = Math.max(1, ...v.purp.map((c) => c.p ?? 0));
  return (
    <div className="tb-cwho">
      <div>
        <h3 className="tb-h3">누구와 왔나 <span>동행 응답 {fmt(v.cTot)}개</span></h3>
        {v.comp.map((c) => (
          <p key={c.k} className="tb-cwho-r">
            <span>{c.l}</span>
            <span className="tb-st-b"><i style={{ width: `${(((c.p ?? 0) / cm) * 100).toFixed(1)}%` }} /></span>
            <b>{c.p ?? '—'}%</b>
          </p>
        ))}
      </div>
      <div>
        <h3 className="tb-h3">왜 왔나 <span>리뷰 {fmt(v.tagged.length)}건 중</span></h3>
        {v.purp.length ? (
          v.purp.map((c) => (
            <p key={c.k} className="tb-cwho-r">
              <span>{c.k}</span>
              <span className="tb-st-b"><i style={{ width: `${(((c.p ?? 0) / pm) * 100).toFixed(1)}%` }} /></span>
              <b>{c.p ?? '—'}%</b>
            </p>
          ))
        ) : (
          <p className="tb-empty">목적 기록이 없어요</p>
        )}
      </div>
      <p className="tb-cwho-f">
        <span>예약하고 옴 <b>{v.resP ?? '—'}%</b></span>
        <span>바로 입장 <b>{v.nowP ?? '—'}%</b></span>
        <span>10분 이상 기다림 <b>{v.longP ?? '—'}%</b></span>
      </p>
    </div>
  );
}

/* ---------- 윗부분 오른쪽: 매장별 재방문 ---------- */
function StoreRe({ v, cs, set }: { v: V; cs: string; set: SetSub }) {
  const L = v.stores.filter((s) => s.rr != null);
  const mx = Math.max(1, ...L.map((s) => s.rr ?? 0));
  const avg = v.rr;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장별 재방문</h2>
        <p>세로선 = {cs ? '이 매장' : '브랜드 전체'} {avg ?? '—'}% · 누르면 그 매장만</p>
      </header>
      <div className="tb-cre" role="list">
        {L.map((s) => (
          <button key={s.id} type="button" role="listitem" className="tb-cre-r" aria-current={s.id === cs ? 'true' : undefined} onClick={() => set({ cuSt: s.id === cs ? '' : s.id })}>
            <span className="n">{storeShort(s.name)}</span>
            <span className="tb-cre-b">
              <i style={{ width: `${(((s.rr ?? 0) / mx) * 100).toFixed(1)}%` }} />
              {avg != null ? <u style={{ left: `${((avg / mx) * 100).toFixed(1)}%` }} /> : null}
            </span>
            <b>{s.rr}%</b>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- 방문 횟수 분포 ---------- */
function Dist({ v, set }: { v: V; set: SetSub }) {
  return (
    <TbPanel
      title="방문 횟수 분포"
      note={`${v.vm ? `${mLabel(v.vm)}만` : '기간 전체'} · 리뷰 ${fmt(v.dist.n)}건 · 리뷰에 찍힌 '몇 번째 방문' 기준`}
      actions={v.vm ? <button type="button" className="tb-btn" onClick={() => set({ cuVm: '' })}>기간 전체로</button> : undefined}
    >
      {v.dist.n ? (
        <>
          <div className="tb-cdist">
            <Ord b={v.dist.b} labels={VL} tall />
            <p className="tb-cdist-a">평균 <b>{v.dist.avg == null ? '—' : v.dist.avg.toFixed(1)}번째</b> 방문</p>
          </div>
          <OrdKey labels={VL} />
          <div className="tb-cdr" role="table" aria-label="동행별 방문 횟수">
            <div className="tb-cdr-h" role="row">
              <span role="columnheader">누구와</span>
              <span role="columnheader">
                방문 횟수<span className="tb-cdr-hx"> (진할수록 여러 번)</span>
              </span>
              <span role="columnheader" className="r">재방문</span>
              <span role="columnheader" className="r">평균</span>
              <span role="columnheader" className="r">리뷰</span>
            </div>
            {v.compDist.map((c) => (
              <div key={c.k} className="tb-cdr-r" role="row">
                <span role="cell" className="n">{c.l}</span>
                <span role="cell"><Ord b={c.b} labels={VL} /></span>
                <span role="cell" className="v b">{c.n ? pcS(c.n - c.b[0], c.n) : '—'}</span>
                <span role="cell" className="v">{c.avg == null ? '—' : `${c.avg.toFixed(1)}번째`}</span>
                <span role="cell" className="v s">{fmt(c.n)}건</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="tb-empty">이 기간 리뷰가 없어요</p>
      )}
      <p className="tb-foot">&apos;3번째&apos;는 그 리뷰가 그 손님의 3번째 방문이었다는 뜻이에요(그달에 3번 왔다는 뜻이 아니에요). 카드번호가 가려져 있어 정확한 방문 횟수는 POS로 셀 수 없어요.</p>
    </TbPanel>
  );
}

/* ---------- 매장별 손님 ---------- */
function Stores({ v, cs, set }: { v: V; cs: string; set: SetSub }) {
  const mx = Math.max(1, ...v.stores.map((s) => s.rr ?? 0));
  const tk = v.stores.map((s) => s.ticket).filter((x): x is number => x != null);
  const tAvg = tk.length ? tk.reduce((a, x) => a + x, 0) / tk.length : null;
  return (
    <TbPanel title="매장별 손님" note="재방문 높은 순 · 매장을 누르면 그 매장만 봐요">
      <div className="tb-cst" role="table" aria-label="매장별 손님">
        <div className="tb-cst-h" role="row">
          <span role="columnheader">매장</span>
          <span role="columnheader" />
          <span role="columnheader" className="r">재방문</span>
          <span role="columnheader" className="r">단골</span>
          <span role="columnheader" className="r">평균 영수증</span>
          <span role="columnheader">영수증 단가 구간</span>
          <span role="columnheader" className="r">법인카드</span>
          <span role="columnheader" className="r">리뷰</span>
        </div>
        {v.stores.map((s) => (
          <button key={s.id} type="button" role="row" className="tb-cst-r" aria-current={s.id === cs ? 'true' : undefined} onClick={() => set({ cuSt: s.id === cs ? '' : s.id })}>
            <span role="cell" className="n">{storeShort(s.name)}</span>
            <span role="cell" className="tb-st-b"><i style={{ width: `${(((s.rr ?? 0) / mx) * 100).toFixed(1)}%` }} /></span>
            <span role="cell" className="v b">{s.rr == null ? '—' : `${s.rr}%`}</span>
            <span role="cell" className="v">{s.lr == null ? '—' : `${s.lr}%`}</span>
            <span role="cell" className={`v ${s.ticket != null && tAvg && Math.abs(s.ticket / tAvg - 1) >= 0.05 ? (s.ticket > tAvg ? 'is-hi' : 'is-lo') : ''}`}>{s.ticket == null ? '—' : won(s.ticket)}</span>
            <span role="cell"><Ord b={s.b} labels={BL} /></span>
            <span role="cell" className="v">{s.corp == null ? '—' : `${s.corp}%`}</span>
            <span role="cell" className="v s">{fmt(s.n)}건</span>
          </button>
        ))}
      </div>
      <OrdKey labels={BL} />
      <p className="tb-foot">평균 영수증 = POS 매출 ÷ 주문 수(주문 1건 = 한 테이블 결제). 초록 / 빨강 = 매장 평균보다 5% 넘게 높음 / 낮음. 법인카드는 키움포스 매장만 있어요(오케이포스는 결제 수단이 안 남아요).</p>
    </TbPanel>
  );
}

/* ---------- 영수증 · 결제 ---------- */
function Receipts({ v, sname }: { v: V; sname: string }) {
  const cm = Math.max(1, ...CARD.map(([k]) => v.card[k] ?? 0));
  return (
    <TbPanel title="영수증 · 결제" note={`${sname || '전체 매장'} · POS 영수증 1장 = 한 테이블 결제`}>
      <div className="tb-crc">
        <div>
          <h3 className="tb-h3">영수증 단가 구간 <span>{fmt(v.rn)}장 · 평균 {v.rn ? won(v.ramt / v.rn) : '—'}</span></h3>
          {v.rn ? (
            <>
              <Ord b={v.rb} labels={BL} tall />
              <OrdKey labels={BL} />
            </>
          ) : (
            <p className="tb-empty">아직 영수증 데이터가 없어요</p>
          )}
          <p className="tb-foot">3~6만 원은 보통 2인, 6만 원 이상은 3~4인 이상 테이블이에요. 반품 · 0원 영수증은 뺐어요.</p>
        </div>
        <div>
          <h3 className="tb-h3">결제 카드 <span>{v.cardTot ? `키움포스 ${v.cardStores}곳 · ${fmt(v.cardTot)}건` : '키움포스 매장만'}</span></h3>
          {v.cardTot ? (
            CARD.map(([k, l]) => (
              <p key={k} className="tb-cwho-r">
                <span>{l}</span>
                <span className="tb-st-b"><i style={{ width: `${(((v.card[k] ?? 0) / cm) * 100).toFixed(1)}%` }} /></span>
                <b>{pcS(v.card[k] ?? 0, v.cardTot)}</b>
              </p>
            ))
          ) : (
            <p className="tb-empty">이 매장은 카드 승인 기록이 없어요</p>
          )}
        </div>
      </div>
    </TbPanel>
  );
}

export function CustN({ sub, set }: { sub: Sub; set: SetSub }) {
  const N = Number(sub.cuN || 12);
  const cs = (sub.cuSt as string) || '';
  const vm = (sub.cuVm as string) || '';
  const [d, setD] = useState<CustData | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setD(null);
    setErr('');
    api<CustData>(`sales/customers?months=${Math.min(36, N * 2)}`)
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, [N]);
  const refresh = async () => {
    setBusy(true);
    try {
      const r = await api<{ queued?: number; status?: string; reason?: string }>('sales/customers/refresh', { method: 'POST' });
      toast(r.queued != null ? `맥미니에 ${r.queued}개 매장 리뷰 다시 읽기를 맡겼어요. 몇 분 뒤 새로고침해 주세요` : `지금은 못 맡겼어요 (${r.reason ?? r.status})`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (err)
    return (
      <TbPanel title="고객 분석">
        <p className="tb-empty">고객 데이터를 읽지 못했어요 ({err})</p>
      </TbPanel>
    );
  if (!d) return <SalesSk table label="고객 분석을 불러오는 중" />;
  const v = view(d, N, cs, vm);
  const sname = cs ? storeShort(d.stores.find((s) => s.id === cs)?.name ?? '') : '';
  const missing = d.rows.filter((r) => v.yms.includes(r.ym) && (!cs || r.storeId === cs) && r.vc == null).length;
  return (
    <div className="tb-stack tb-sales">
      <Controls d={d} N={N} cs={cs} set={set} />
      <TbPanel className="tb-hero">
        <CustK v={v} N={N} sname={sname} />
        <StoreRe v={v} cs={cs} set={set} />
      </TbPanel>
      <TbPanel title="월별 재방문" note="아래 = 그 달 리뷰 수 · 회색 = 10건 미만 · 누르면 아래 분포가 그 달로">
        <Trend v={v} set={set} />
      </TbPanel>
      <Dist v={v} set={set} />
      <TbPanel title="누구와 · 왜 왔나" note="네이버 방문자 리뷰의 동행 · 목적 · 예약 · 대기"><Who v={v} /></TbPanel>
      <Stores v={v} cs={cs} set={set} />
      <Receipts v={v} sname={sname} />
      <p className="tb-foot">
        {v.yms[0].replace('-', '.')} ~ {v.yms[v.yms.length - 1].replace('-', '.')} · {mLabel(ymNow())}은 진행 중 · 네이버 방문자 리뷰 {fmt(v.R.length)}건 중 방문 정보 {fmt(v.V.length)}건. 성별 · 나이는 POS에 남지 않아 리뷰의 동행 · 목적으로 짐작해요.
        {missing ? (
          <>
            {' '}방문 정보가 없는 리뷰 {fmt(missing)}건은 뺐어요.{' '}
            <button type="button" className="tb-link" disabled={busy} onClick={() => void refresh()}>네이버에서 다시 읽기</button>
          </>
        ) : null}
        {v.pyms.length ? null : <> 24개월은 그 전 기간 자료가 없어 비교를 숨겼어요.</>}
      </p>
    </div>
  );
}
