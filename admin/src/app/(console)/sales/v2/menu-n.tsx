'use client';

import { useState } from 'react';
import { Icon, TbDelta, TbPanel, TbSelect, TbStepper, TbTag, type TbOption } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { addYm, costRows, fmt, man, sum, ymNow, type SalesData, type SetSub, type Sub } from '../sales-data';
import { menuModel, type MR, type MenuModel } from '../menu';
import { SalesSk } from '../ui';
import { Won, shortWon } from './month';

/* =====================================================================
 * 메뉴 판매 2차: 월 · 연매출 2차와 같은 틀.
 *   조절 줄: 달 · 매장
 *   ① 윗부분 왼쪽: 그 달 메뉴 매출(큰 숫자) · 전년 같은 달 대비 · 메인 주문 · 볶음밥 주문률 · 배달 · 주류 비중
 *      윗부분 오른쪽: 많이 팔린 메뉴 여섯
 *   ② 전체 매장이면 매장별 비교(표는 펼쳐서), 한 매장이면 브랜드 전체와 비교
 *   ③ 메뉴별 판매 ④ 분류 구성(분류 · 채널 · 맛) ⑤ 최근 12개월
 * 계산은 기존 menu.tsx (SalesMenu) 와 같다. 금액은 만원 단위.
 * ===================================================================== */

const SKIP = ['옵션(0원)', '리뷰이벤트', '배달료', '기타'];
const GROUPS = ['메인(쭈꾸미)', '볶음밥', '사이드', '추가·사리', '주류', '음료'];
const KEY_MENUS = ['쭈꾸미철판', '쭈꾸미삼겹', '쭈꾸미우삼겹', '쭈꾸미새우', '깍두기볶음밥', '계란찜', '왕새우튀김', '우동사리', '치즈사리', '소주', '맥주', '음료'];
const gName = (g: string) => g.replace('(쭈꾸미)', '');
type F = (x: MR) => boolean;
const A = (arr: MR[], f: F) => { let s = 0; for (const x of arr) if (f(x)) s += x.a; return s; };
const Q = (arr: MR[], f: F) => { let s = 0; for (const x of arr) if (f(x)) s += x.q; return s; };
const all1 = () => true;
const pc = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : `${Math.round(v * 100)}%`);
const won = (v: number) => man(Math.round(v));

/** 한 기간 · 매장 묶음의 비율들 */
function met(rows: MR[]) {
  const t = A(rows, all1), mq = Q(rows, (x) => x.g === '메인(쭈꾸미)');
  const r = (f: F) => (t ? A(rows, f) / t : null);
  return {
    t, mq,
    fr: mq ? Q(rows, (x) => x.g === '볶음밥') / mq : null,
    side: r((x) => x.g === '사이드'), add: r((x) => x.g === '추가·사리'), alc: r((x) => x.g === '주류'),
    dlv: r((x) => x.ch === '배달'), pack: r((x) => x.ch === '포장'), lunch: r((x) => x.ch === '점심'),
  };
}
type Met = ReturnType<typeof met>;

function view(data: SalesData, M: MenuModel, sub: Sub) {
  const months = M.months;
  const cur = ymNow();
  const def = months.filter((x) => x < cur).pop() || months[months.length - 1];
  const ym = months.includes(sub.menuYm as string) ? (sub.menuYm as string) : def;
  const st = (sub.menuSt as string) || '전체';
  const partial = ym === cur;
  const inS = (x: MR) => st === '전체' || x.st === st;
  const rs = M.R.filter((x) => x.ym === ym && inS(x));
  const ps = M.R.filter((x) => x.ym === addYm(ym, -12) && inS(x));
  // 전년 비교는 두 기간 모두 기록이 있는 매장끼리
  const cmpS = new Set(ps.map((x) => x.st));
  const rsC = rs.filter((x) => cmpS.has(x.st));
  const same = rsC.length < rs.length && ps.length > 0;
  const tot = A(rs, all1), ptot = A(ps, all1);
  const yoy = !partial && ptot ? A(rsC, all1) / ptot - 1 : null;
  const me = met(rs);
  const groups = GROUPS.map((g) => {
    const v = A(rs, (x) => x.g === g), p = A(ps, (x) => x.g === g), vC = A(rsC, (x) => x.g === g);
    return { g, v, share: tot ? v / tot : 0, yoy: !partial && p ? vC / p - 1 : null };
  });
  const chs = ['홀', '배달', '포장', '점심'].map((c) => ({ k: c, v: A(rs, (x) => x.ch === c) }));
  const tastes = ['보통맛', '순한맛', '매운맛'].map((k) => ({ k, v: Q(rs, (x) => x.t === k) }));
  const by: Record<string, { q: number; a: number; g: string }> = {};
  rs.filter((x) => !SKIP.includes(x.g)).forEach((x) => { const o = by[x.m] || (by[x.m] = { q: 0, a: 0, g: x.g }); o.q += x.q; o.a += x.a; });
  const pby: Record<string, number> = {}, byC: Record<string, number> = {};
  ps.filter((x) => !SKIP.includes(x.g)).forEach((x) => { pby[x.m] = (pby[x.m] || 0) + x.q; });
  rsC.filter((x) => !SKIP.includes(x.g)).forEach((x) => { byC[x.m] = (byC[x.m] || 0) + x.q; });
  const menus = Object.entries(by)
    .sort((a, b) => b[1].a - a[1].a)
    .map(([n, o]) => ({ n, ...o, yoy: !partial && pby[n] ? (byC[n] || 0) / pby[n] - 1 : null }));
  const last12 = months.filter((m) => m <= ym).slice(-12);
  const RS = M.R.filter(inS);
  const trend = last12.map((m) => {
    const rows = RS.filter((x) => x.ym === m);
    const mq = Q(rows, (x) => x.g === '메인(쭈꾸미)');
    return { m, t: A(rows, all1), fr: mq ? Q(rows, (x) => x.g === '볶음밥') / mq : null };
  });
  // 매장 비교 (브랜드 전체 = 그 달 모든 매장)
  const all = M.R.filter((x) => x.ym === ym);
  const BM = met(all);
  const SR = M.stores
    .map((s) => {
      const m = met(all.filter((x) => x.st === s));
      const pt = A(M.R.filter((x) => x.ym === addYm(ym, -1) && x.st === s), all1);
      return { s, m, mom: pt && !partial ? m.t / pt - 1 : null };
    })
    .filter((x) => x.m.t > 0)
    .sort((a, b) => b.m.t - a.m.t);
  const CR = costRows(data, ym).rows;
  return { months, def, ym, st, partial, rs, tot, yoy, same, me, groups, chs, tastes, menus, trend, all, BM, SR, CR, RS };
}
type V = ReturnType<typeof view>;
const ymLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

/* ---------- 조절 줄 ---------- */
function Controls({ v, M, set }: { v: V; M: MenuModel; set: SetSub }) {
  const i = v.months.indexOf(v.ym);
  const options: TbOption[] = [{ value: '전체', label: '전체 매장' }, ...M.stores.map((s) => ({ value: s, label: storeShort(s) }))];
  return (
    <div className="tb-ctl">
      <TbStepper
        prev="이전 달"
        next="다음 달"
        nextOff={i >= v.months.length - 1}
        onPrev={() => i > 0 && set({ menuYm: v.months[i - 1] })}
        onNext={() => i < v.months.length - 1 && set({ menuYm: v.months[i + 1] })}
      >
        {ymLabel(v.ym)}
      </TbStepper>
      {v.ym !== v.def ? <button type="button" className="tb-btn" onClick={() => set({ menuYm: '' })}>{Number(v.def.slice(5))}월로 돌아가기</button> : null}
      <TbSelect label="매장" value={v.st} options={options} onChange={(x) => set({ menuSt: x })} searchable />
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function MenuK({ v }: { v: V }) {
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        {Number(v.ym.slice(5))}월 메뉴 매출{v.st !== '전체' ? ` · ${storeShort(v.st)}` : ''}
        {v.partial ? <TbTag tone="accent">진행 중</TbTag> : null}
      </p>
      <p className="tb-hero-v"><Won v={v.tot} /></p>
      <p className="tb-hero-d">
        {v.partial ? (
          <span>어제까지 들어온 합계예요</span>
        ) : (
          <>
            <TbDelta chip v={v.yoy == null ? null : v.yoy * 100} />
            <span>전년 같은 달 대비{v.same ? ' · 같은 매장끼리' : ''}</span>
          </>
        )}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>메인(쭈꾸미) 주문</dt>
          <dd>{fmt(v.me.mq)}건</dd>
        </div>
        <div>
          <dt>볶음밥 주문률</dt>
          <dd><span>메인 대비</span>{pc(v.me.fr)}</dd>
        </div>
        <div>
          <dt>배달 비중</dt>
          <dd>{pc(v.me.dlv)}</dd>
        </div>
        <div>
          <dt>주류 비중</dt>
          <dd>{pc(v.me.alc)}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 분류 구성 (분류 · 채널 · 맛) ---------- */
function Mix({ v }: { v: V }) {
  const gmx = Math.max(1, ...v.groups.map((g) => g.v));
  const ct = sum(v.chs.map((c) => c.v)) || 1;
  const tq = sum(v.tastes.map((t) => t.v));
  return (
    <div className="tb-mmix">
      <div className="tb-mmix-g" role="table" aria-label="분류별 매출">
        <div className="tb-mmix-h" role="row">
          <span role="columnheader">분류</span>
          <span role="columnheader" />
          <span role="columnheader" className="r">매출</span>
          <span role="columnheader" className="r">비중</span>
          <span role="columnheader" className="r">{v.partial ? '' : '전년 대비'}</span>
        </div>
        {v.groups.map((g) => (
          <div key={g.g} className="tb-mmix-r" role="row">
            <span role="cell" className="n">{gName(g.g)}</span>
            <span role="cell" className="tb-st-b"><i style={{ width: `${((g.v / gmx) * 100).toFixed(1)}%` }} /></span>
            <span role="cell" className="v">{won(g.v)}</span>
            <span role="cell" className="s">{pc(g.share)}</span>
            <span role="cell" className="d">{v.partial ? null : <TbDelta v={g.yoy == null ? null : g.yoy * 100} />}</span>
          </div>
        ))}
      </div>
      <div className="tb-mmix-side">
        <h3 className="tb-h3">채널</h3>
        {v.chs.map((c) => (
          <p key={c.k} className="tb-mmix-c">
            <span>{c.k}</span>
            <span className="tb-st-b"><i style={{ width: `${((c.v / ct) * 100).toFixed(1)}%` }} /></span>
            <b>{pc(c.v / ct)}</b>
          </p>
        ))}
        <h3 className="tb-h3">맛 선택</h3>
        {tq ? (
          v.tastes.map((t) => (
            <p key={t.k} className="tb-mmix-c">
              <span>{t.k}</span>
              <span className="tb-st-b"><i style={{ width: `${((t.v / tq) * 100).toFixed(1)}%` }} /></span>
              <b>{pc(t.v / tq)}</b>
            </p>
          ))
        ) : (
          <p className="tb-empty">맛 선택 기록이 없어요</p>
        )}
      </div>
    </div>
  );
}

/* ---------- 12개월 흐름. 막대를 누르면 그 달로 ---------- */
function Trend({ v, set }: { v: V; set: SetSub }) {
  const mx = Math.max(1, ...v.trend.map((o) => o.t));
  return (
    <div className="tb-ybar tb-ybar-m" role="group" aria-label="최근 12개월 메뉴 매출">
      {v.trend.map((o) => {
        const live = o.m === ymNow();
        return (
          <button
            key={o.m}
            type="button"
            className={`tb-ybar-c ${live ? 'is-live' : ''}`}
            aria-pressed={o.m === v.ym}
            onClick={() => set({ menuYm: o.m })}
            aria-label={`${ymLabel(o.m)} ${won(o.t)} · 볶음밥 주문률 ${pc(o.fr)}`}
          >
            <span className="v">{shortWon(o.t)}</span>
            <span className="b"><i style={{ height: `${Math.max(2, (o.t / mx) * 100).toFixed(1)}%` }} /></span>
            <span className="y">{Number(o.m.slice(5))}월{live ? <em>진행 중</em> : null}</span>
            <span className="d">{pc(o.fr)}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- 윗부분 오른쪽: 많이 팔린 메뉴 여섯 ---------- */
function TopMenus({ v }: { v: V }) {
  const top = v.menus.slice(0, 6);
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>많이 팔린 메뉴</h2>
        <p>매출 순{v.partial ? '' : ' · 수량 전년 대비'}</p>
      </header>
      <div className="tb-mtop">
        {top.map((x, i) => (
          <div key={x.n} className="tb-mtop-c">
            <p className="r">{i + 1}위 <span>{gName(x.g)}</span></p>
            <p className="n">{x.n}</p>
            <p className="v"><Won v={x.a} /></p>
            <p className="s">
              <span>{fmt(x.q)}개 · 비중 {pc(v.tot ? x.a / v.tot : null)}</span>
              {v.partial ? null : <TbDelta v={x.yoy == null ? null : x.yoy * 100} />}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 전체 매장: 매장별 비교 ---------- */
type Col = [string, keyof Met, boolean | null];
const COLS: Col[] = [['볶음밥 주문률', 'fr', true], ['사이드', 'side', true], ['추가·사리', 'add', true], ['주류', 'alc', true], ['배달', 'dlv', null]];

function Stores({ v, set }: { v: V; set: SetSub }) {
  const [open, setOpen] = useState(false);
  const mx = v.SR.length ? v.SR[0].m.t : 1;
  const tone = (val: number | null, b: number | null, good: boolean | null) => {
    if (val == null || b == null || good == null || Math.abs(val - b) < 0.02) return '';
    return (val > b) === good ? 'is-hi' : 'is-lo';
  };
  const sc = sum(v.CR.map((q) => q.sales)), cc = sum(v.CR.map((q) => q.cost));
  return (
    <TbPanel title={`${Number(v.ym.slice(5))}월 매장별 비교`} note="매장을 누르면 그 매장만 봐요 · 초록 / 빨강 = 브랜드 전체보다 2%p 넘게 높음 / 낮음">
      <div className="tb-mst" role="table" aria-label="매장별 메뉴 비교">
        <div className="tb-mst-h" role="row">
          <span role="columnheader">매장</span>
          <span role="columnheader" />
          <span role="columnheader" className="r">메뉴 매출</span>
          <span role="columnheader" className="r">전월 대비</span>
          {COLS.map((c) => <span key={c[1]} role="columnheader" className="r">{c[0]}</span>)}
          <span role="columnheader" className="r">발주/매출</span>
        </div>
        {v.SR.map((r) => {
          const cr = v.CR.find((q) => q.s.name === r.s);
          return (
            <button key={r.s} type="button" className="tb-mst-r" role="row" onClick={() => set({ menuSt: r.s })}>
              <span role="cell" className="n">{storeShort(r.s)}</span>
              <span role="cell" className="tb-st-b"><i style={{ width: `${((r.m.t / mx) * 100).toFixed(1)}%` }} /></span>
              <span role="cell" className="v b">{won(r.m.t)}</span>
              <span role="cell" className="v">{v.partial ? '—' : <TbDelta v={r.mom == null ? null : r.mom * 100} />}</span>
              {COLS.map((c) => <span key={c[1]} role="cell" className={`v ${tone(r.m[c[1]], v.BM[c[1]], c[2])}`}>{pc(r.m[c[1]])}</span>)}
              <span role="cell" className="v">{pc(cr?.ratio)}</span>
            </button>
          );
        })}
        <div className="tb-mst-r is-tot" role="row">
          <span role="cell" className="n">브랜드 전체</span>
          <span role="cell" />
          <span role="cell" className="v b">{won(v.BM.t)}</span>
          <span role="cell" />
          {COLS.map((c) => <span key={c[1]} role="cell" className="v b">{pc(v.BM[c[1]])}</span>)}
          <span role="cell" className="v b">{sc ? pc(cc / sc) : '—'}</span>
        </div>
      </div>
      <p className="tb-foot">발주/매출 = 제때 발주(부가세 포함) ÷ POS 매출. 볶음밥 · 사이드 · 추가 · 주류는 객단가를 올리는 항목이에요.</p>
      {open ? <QtyTable v={v} /> : null}
      <button type="button" className={`tb-more ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        {open ? '매장별 판매 수량 표 접기' : '매장별 판매 수량 표 보기'}
        <Icon name="chevD" size={16} />
      </button>
    </TbPanel>
  );
}

function QtyTable({ v }: { v: V }) {
  const ss = v.SR.map((r) => r.s);
  const q = (s: string, mn: string) => Q(v.all, (x) => x.st === s && x.m === mn);
  return (
    <div className="tb-tw">
      <table className="tb-table tb-table-mx">
        <thead>
          <tr>
            <th className="l pin-l">메뉴</th>
            {ss.map((s) => <th key={s}>{storeShort(s)}</th>)}
            <th>합계</th>
          </tr>
        </thead>
        <tbody>
          {KEY_MENUS.map((mn) => {
            const vs = ss.map((s) => q(s, mn));
            return (
              <tr key={mn}>
                <td className="l pin-l">{mn}</td>
                {vs.map((x, i) => <td key={i}>{x ? fmt(x) : ''}</td>)}
                <td className="b">{fmt(sum(vs))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- 한 매장: 브랜드 전체와 비교 ---------- */
function VsBrand({ v }: { v: V }) {
  const me = v.SR.find((r) => r.s === v.st);
  if (!me) return null;
  const rk = v.SR.indexOf(me) + 1;
  const rows: [string, keyof Met, boolean | null][] = [...COLS, ['포장', 'pack', null], ['점심', 'lunch', null]];
  return (
    <TbPanel title={`${storeShort(v.st)} · 브랜드 전체와 비교`} note={`${Number(v.ym.slice(5))}월 메뉴 매출 ${rk}위 / ${v.SR.length}곳 · 브랜드의 ${pc(v.BM.t ? me.m.t / v.BM.t : null)}`}>
      <div className="tb-vsb" role="table" aria-label="브랜드 전체와 비교">
        {rows.map(([l, k, good]) => {
          const a = me.m[k], b = v.BM[k];
          const d = a == null || b == null ? null : a - b;
          const tone = d == null || good == null || Math.abs(d) < 0.02 ? '' : (d > 0) === good ? 'is-hi' : 'is-lo';
          const scale = Math.max(0.1, (Math.max(a ?? 0, b ?? 0) || 0) * 1.25);
          return (
            <div key={k} className="tb-vsb-r" role="row">
              <span role="cell" className="n">{l}</span>
              <span role="cell" className="tb-vsb-b">
                <i style={{ width: `${(((a ?? 0) / scale) * 100).toFixed(1)}%` }} />
                {b != null ? <u style={{ left: `${((b / scale) * 100).toFixed(1)}%` }} title={`브랜드 ${pc(b)}`} /> : null}
              </span>
              <span role="cell" className="v b">{pc(a)}</span>
              <span role="cell" className="v">브랜드 {pc(b)}</span>
              <span role="cell" className={`v ${tone}`}>{d == null ? '' : `${Math.round(d * 100) > 0 ? '+' : ''}${Math.round(d * 100) || 0}%p`}</span>
            </div>
          );
        })}
      </div>
      <p className="tb-foot">막대 = 이 매장, 세로선 = 브랜드 전체. 초록 / 빨강 = 브랜드보다 2%p 넘게 높음 / 낮음 (볶음밥 · 사이드 · 추가 · 주류는 객단가를 올리는 항목).</p>
    </TbPanel>
  );
}

/* ---------- 메뉴별 판매 ---------- */
function Menus({ v }: { v: V }) {
  const [all, setAll] = useState(false);
  const L = all ? v.menus : v.menus.slice(0, 15);
  const mx = v.menus.length ? v.menus[0].a : 1;
  return (
    <TbPanel title={`${Number(v.ym.slice(5))}월 메뉴별 판매`} note={`${v.menus.length}개 메뉴 · 매출 순${v.partial ? '' : ' · 전년 대비는 수량 기준'}`}>
      <div className="tb-st tb-mn" role="table" aria-label="메뉴별 판매">
        <div className="tb-st-h" role="row">
          <span role="columnheader">순위</span>
          <span role="columnheader">메뉴</span>
          <span role="columnheader" />
          <span role="columnheader" className="r">매출</span>
          <span role="columnheader" className="r">수량</span>
          <span role="columnheader" className="r">비중</span>
          <span role="columnheader" className="r">{v.partial ? '' : '전년 대비'}</span>
        </div>
        {L.map((x, i) => (
          <div key={x.n} className={`tb-st-r ${i < 3 ? 'is-top' : ''}`} role="row">
            <span className="tb-st-i" role="cell">{i + 1}</span>
            <span className="tb-st-n" role="cell" title={x.n}>{x.n}<em>{gName(x.g)}</em></span>
            <span className="tb-st-b" role="cell"><i style={{ width: `${((x.a / mx) * 100).toFixed(1)}%` }} /></span>
            <span className="tb-st-v" role="cell">{won(x.a)}</span>
            <span className="tb-st-t" role="cell">{fmt(x.q)}개</span>
            <span className="tb-st-s" role="cell">{pc(v.tot ? x.a / v.tot : null)}</span>
            <span className="tb-st-d" role="cell">{v.partial ? null : <TbDelta chip v={x.yoy == null ? null : x.yoy * 100} />}</span>
          </div>
        ))}
      </div>
      {v.menus.length > 15 ? (
        <button type="button" className={`tb-more ${all ? 'is-open' : ''}`} aria-expanded={all} onClick={() => setAll((x) => !x)}>
          {all ? '15위까지만 보기' : `${v.menus.length}개 모두 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
      <p className="tb-foot">옵션(0원) · 리뷰이벤트 · 배달료는 빼고 셌어요.</p>
    </TbPanel>
  );
}

/* ---------- 최근 12개월 패널 ---------- */
function TrendPanel({ v, set }: { v: V; set: SetSub }) {
  const [open, setOpen] = useState(false);
  const ms = v.trend.map((o) => o.m);
  return (
    <TbPanel title="최근 12개월" note="막대 = 메뉴 매출 · 아래 숫자 = 볶음밥 주문률 · 막대를 누르면 그 달로">
      <Trend v={v} set={set} />
      {open ? (
        <div className="tb-tw">
          <table className="tb-table tb-table-mx">
            <thead>
              <tr>
                <th className="l pin-l">판매 수량</th>
                {ms.map((m) => <th key={m} className={m === v.ym ? 'now' : ''}>{m.slice(2).replace('-', '.')}</th>)}
              </tr>
            </thead>
            <tbody>
              {KEY_MENUS.slice(0, 8).concat(['소주', '맥주']).filter((x, i, a) => a.indexOf(x) === i).map((mn) => (
                <tr key={mn}>
                  <td className="l pin-l">{mn}</td>
                  {ms.map((m) => <td key={m} className={m === v.ym ? 'now' : ''}>{fmt(Q(v.RS, (x) => x.ym === m && x.m === mn))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <button type="button" className={`tb-more ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        {open ? '메뉴별 월 수량 표 접기' : '메뉴별 월 수량 표 보기'}
        <Icon name="chevD" size={16} />
      </button>
    </TbPanel>
  );
}

export function MenuN({ data, sub, set }: { data: SalesData; sub: Sub; set: SetSub }) {
  const M = menuModel(data);
  if (M === null)
    return (
      <TbPanel title="메뉴 판매">
        <p className="tb-empty">메뉴 데이터를 읽지 못했어요 (서버 응답 오류)</p>
        <button type="button" className="tb-btn" onClick={() => data.reload('menu')}>다시 읽기</button>
      </TbPanel>
    );
  if (!M) return <SalesSk table label="메뉴 판매 데이터를 불러오는 중" />;
  if (!M.months.length) return <TbPanel title="메뉴 판매"><p className="tb-empty">메뉴 판매 데이터가 아직 없어요</p></TbPanel>;
  const v = view(data, M, sub);
  return (
    <div className="tb-stack tb-sales">
      <Controls v={v} M={M} set={set} />
      <TbPanel className="tb-hero">
        <MenuK v={v} />
        <TopMenus v={v} />
      </TbPanel>
      {v.st === '전체' ? <Stores v={v} set={set} /> : <VsBrand v={v} />}
      <Menus v={v} />
      <TbPanel title="무엇이 팔렸나" note="분류 · 채널 · 맛"><Mix v={v} /></TbPanel>
      <TrendPanel v={v} set={set} />
      <p className="tb-foot">POS 상품별 매출(키움포스 · 오케이포스) 기준이에요. 매장 · 채널마다 다른 POS 메뉴 이름을 표준 메뉴로 묶었어요.{v.partial ? ' 진행 중인 달은 어제까지 합계라 전년 비교를 숨겼어요.' : ''}</p>
    </div>
  );
}
