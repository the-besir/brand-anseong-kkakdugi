'use client';

import { storeShort } from '@/design/brand';
import { PHASE2, menuOn } from '@/lib/phase';
import { addDays, addYm, daysBetween, dimOf, DOW, dow, man, sum, today } from '../kk';
import { brandSales, heroSales, lastSalesYm, mtdKpi, okOrder, openStores, salesOf, type DayRow, type KkData, type StoreRow } from '../data';
import type { AcctStats } from '../acct-stats';

/* =====================================================================
 * 대시보드 2차 계산. 값은 옛 대시보드(_dash/dashboard.tsx)와 같은 기준으로 구하고, 모양만 새로 만든다.
 *  - 할 일: 사이드 메뉴 배지(badges)와 같은 숫자 + 인사이트(리뷰 · 개선 요청) + 발주 마감 + POS 연결 + 계약
 *  - 매출 흐름: 이번 달 1일~어제(확정) · 월말 예상 · 어제 · 오늘 실시간
 *  - 매장 판: 매장마다 어제 매출 · 이번 달 · 오늘 발주 · 챙길 일
 * 금액은 만원(일매출 · 월매출)과 원(발주 · 실시간)이 섞여 있어 이름에 적어 둔다.
 * ===================================================================== */

export type Lv = 'risk' | 'warn' | 'info';
/** 할 일 줄 머리 이름표 */
export const LV_NAME: Record<Lv, string> = { risk: '급함', warn: '오늘 처리', info: '확인' };
const LV_ORDER: Record<Lv, number> = { risk: 0, warn: 1, info: 2 };

const pad = (n: number) => String(n).padStart(2, '0');
export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
export const dayName = (d: string) => `${md(d)}(${DOW[dow(d)]})`;
/** 만원 → "5,947만" · "9억 3,230만" (100만 이상은 만 단위로 반올림) */
export const won1 = (v: number) => man(v >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
/** 원 → 만원 표기 */
export const wonW = (v: number) => won1(v / 10_000);
/** 비율 변화 (a / b - 1). 비교할 값이 없으면 null */
export const ratio = (a: number | null | undefined, b: number | null | undefined) => (a != null && b ? a / b - 1 : null);
/** TbDelta 는 퍼센트 숫자를 받는다 */
export const pct = (r: number | null | undefined) => (r == null || !isFinite(r) ? null : r * 100);

/** 발주 마감(오후 3시)까지 남은 분. 지났으면 0 */
export function leftMin() {
  const ms = new Date(`${today()}T15:00:00+09:00`).getTime() - Date.now();
  return ms > 0 ? Math.floor(ms / 60_000) : 0;
}
export const hm = (min: number) => {
  const h = Math.floor(min / 60),
    m = min % 60;
  return h ? `${h}시간 ${m}분` : `${m}분`;
};
/** 매장 이름 몇 개를 "공도점 · 동탄호수점 외 3곳" 처럼 */
export const names = (list: string[], n = 2) =>
  list.length ? list.slice(0, n).map(storeShort).join(' · ') + (list.length > n ? ` 외 ${list.length - n}곳` : '') : '';

/* ---------- 오늘 발주 ---------- */
export function orderModel(k: KkData) {
  const td = today();
  // 오픈 준비 매장은 아직 발주하지 않으니 '안 한 매장'에서 뺀다 (옛 화면은 포함해 2곳 많게 셌다)
  const live = openStores(k).filter((s) => s.status !== 'PREPARING');
  const todayO = (k.orders ?? []).filter((o) => o.orderDate === td && okOrder(o));
  const by = new Map<string, { amt: number; st: string[] }>();
  todayO.forEach((o) => {
    const x = by.get(o.storeId) ?? { amt: 0, st: [] };
    x.amt += o.total;
    x.st.push(o.status);
    by.set(o.storeId, x);
  });
  const left = leftMin();
  const notYet = live.filter((s) => !by.has(s.id));
  return {
    /** 발주 건수 · 금액(원) */
    n: k.orders ? todayO.length : (k.dash?.ordersToday ?? 0),
    amt: sum(todayO.map((o) => o.total)),
    by,
    notYet,
    nStores: live.length,
    open: left > 0,
    left,
    /** 본사 확인을 기다리는 발주 (접수 상태) */
    wait: todayO.filter((o) => o.status === 'SUBMITTED').length,
  };
}
export type OrderM = ReturnType<typeof orderModel>;

/* ---------- POS 연결 ---------- */
export interface Conn {
  kind: string;
  scope: string;
  status?: string;
  message?: string | null;
}
const POS_KINDS = ['kiwoom_pos', 'okpos', 'pos_api'];
const FAIL = ['login_failed', 'expired', 'revoked'];
/** POS 연결이 끊긴 매장 id · 본사 계정(키움)이 끊겼는지. 연결 목록을 아직 못 받았으면 null */
export function posFail(conns: Conn[] | null, stores: StoreRow[]) {
  if (!conns) return null;
  const bad = conns.filter((c) => POS_KINDS.includes(c.kind) && FAIL.includes(c.status ?? ''));
  return {
    ids: bad.map((c) => c.scope).filter((id) => stores.some((s) => s.id === id && s.status !== 'CLOSED')),
    hq: bad.some((c) => c.scope === 'hq'),
  };
}
export type PosFail = NonNullable<ReturnType<typeof posFail>>;

/* ---------- 할 일 ---------- */
export interface Todo {
  key: string;
  lv: Lv;
  /** 제목 (건수가 들어간 한 줄) */
  t: string;
  /** 한 줄 설명 */
  d: string;
  go: string;
  /** 이동 버튼 글자 */
  act: string;
}

export function todoModel(k: KkData, bd: Record<string, number>, acct: AcctStats | null, pos: PosFail | null): Todo[] {
  const T: (Todo & { p: number })[] = [];
  const add = (p: number, x: Todo) => T.push({ ...x, p });
  const nameOf = (id: string) => k.stores.find((s) => s.id === id)?.name ?? id;
  const O = orderModel(k);
  const I = k.ins;

  // 발주: 마감 전이면 안 한 매장, 받은 발주 중 확인 기다리는 것
  const wait = bd.logi ?? O.wait;
  if (O.open && O.notYet.length)
    add(0, {
      key: 'logi',
      lv: O.left <= 180 ? 'risk' : 'warn',
      t: `발주 안 한 매장 ${O.notYet.length}곳`,
      d: `마감 오후 3시까지 ${hm(O.left)} · ${names(O.notYet.map((s) => s.name))}${wait ? ` · 확인할 발주 ${wait}건` : ''}`,
      go: '/logi?tab=today',
      act: '발주 보기',
    });
  else if (wait)
    add(0, {
      key: 'logi',
      lv: 'warn',
      t: `확인할 발주 ${wait}건`,
      d: O.open ? `오늘 ${O.n}건 ${wonW(O.amt)} 받음 · 마감까지 ${hm(O.left)}` : `오늘 발주 마감 · ${O.n}건 ${wonW(O.amt)} 받음`,
      go: '/logi?tab=today',
      act: '발주 보기',
    });

  // POS 연결 끊김 (매출이 안 들어온다)
  if (pos && (pos.ids.length || pos.hq))
    add(1, {
      key: 'pos',
      lv: 'risk',
      t: pos.ids.length ? `POS 연결 끊긴 매장 ${pos.ids.length}곳` : '본사 POS 계정 연결 끊김',
      d: `${pos.ids.length ? names(pos.ids.map(nameOf)) + ' · ' : ''}다시 로그인해야 매출이 들어와요`,
      go: '/sales?tab=pos',
      act: 'POS 연결',
    });

  // 매장 점검: 기한 지난 개선 요청 (배지 = 기한 지난 개선 요청 수)
  const od = I?.todo.overdueActions ?? [];
  const svN = bd.sv ?? sum(od.map((x) => x.n));
  if (svN)
    add(2, {
      key: 'sv',
      lv: 'risk',
      t: `개선 요청 ${svN}건 기한 지남`,
      d: od.length ? od.map((x) => `${storeShort(x.name)} ${x.n}건`).join(' · ') : '매장 점검 › 개선 요청',
      go: '/sv',
      act: '매장 점검',
    });

  // 답글 (마케팅 배지 = 답글 안 단 리뷰 · 댓글 30일). 최근 7일 부정 리뷰가 있으면 급함
  const neg = I?.reviews.neg7 ?? [];
  const negN = sum(neg.map((x) => x.n));
  const rp = bd.mkt ?? I?.reviews.todo30 ?? 0;
  if (rp || negN)
    add(3, {
      key: 'reply',
      lv: negN ? 'risk' : 'warn',
      t: `답글 안 단 리뷰 · 댓글 ${rp}건`,
      d: negN ? `최근 7일 부정 리뷰 ${negN}건 · ${neg.map((x) => `${storeShort(x.name)} ${x.n}`).join(' · ')}` : '최근 30일 · 네이버 플레이스 · 인스타',
      go: '/mkt/reply',
      act: '댓글 관리',
    });

  // 승인함
  const ap = bd.approvals ?? I?.todo.approvals ?? 0;
  if (ap) add(4, { key: 'approvals', lv: 'warn', t: `승인 기다리는 일 ${ap}건`, d: '게시 · 답글 · 발주 입력 · 문자 발송 전 확인', go: '/approvals', act: '승인함' });

  // 계약서 서명 대기
  const CS = acct?.contracts;
  if (PHASE2 && menuOn('contract') && CS?.wait)
    add(5, { key: 'contract', lv: 'warn', t: `서명 기다리는 계약서 ${CS.wait}건`, d: `서명 완료 ${CS.done}건 · 전체 ${CS.total}건`, go: '/contract', act: '계약서' });

  // 가맹계약 만료 (90일 안 · 지난 것)
  const td = today();
  const exp = openStores(k)
    .filter((s) => s.contractEnd)
    .map((s) => ({ s, d: daysBetween(td, s.contractEnd!) }))
    .filter((x) => x.d <= 90)
    .sort((a, b) => a.d - b.d);
  if (exp.length) {
    const gone = exp.filter((x) => x.d < 0).length;
    const soon = exp.filter((x) => x.d >= 0);
    add(6, {
      key: 'expire',
      lv: exp[0].d <= 30 ? 'risk' : 'warn',
      t: gone ? `가맹계약 끝난 매장 ${gone}곳` : `가맹계약 끝나 가는 매장 ${exp.length}곳`,
      d: gone
        ? `${names(exp.filter((x) => x.d < 0).map((x) => x.s.name))}${soon.length ? ` · ${storeShort(soon[0].s.name)} D-${soon[0].d}` : ''}`
        : exp
            .slice(0, 3)
            .map((x) => `${storeShort(x.s.name)} D-${x.d}`)
            .join(' · '),
      go: menuOn('contract') ? '/contract' : '/stores',
      act: '계약 보기',
    });
  }

  // 점주 소통
  const nq = bd.notice ?? I?.todo.ownerRequests ?? 0;
  if (nq) add(7, { key: 'notice', lv: 'warn', t: `답변 기다리는 점주 요청 ${nq}건`, d: '점주 소통 › 점주 요청', go: '/notice?tab=req', act: '점주 요청' });

  // 로열티 청구 전
  const RY = PHASE2 ? acct?.royalty : null;
  if (RY && RY.amount > 0 && RY.issued < RY.due)
    add(8, {
      key: 'royalty',
      lv: 'warn',
      t: `${Number(RY.ym.slice(5))}월분 로열티 청구 전 ${RY.due - RY.issued}곳`,
      d: `청구할 금액 ${wonW(RY.amount)} · 회계 › 로열티 청구에서 발행해요`,
      go: '/acct',
      act: '회계',
    });

  // 루틴 · 리뷰 수집
  if (bd.routines) add(9, { key: 'routines', lv: 'warn', t: `확인할 루틴 ${bd.routines}건`, d: '자동 수집 · 발행 · 리포트 중 실패했거나 멈춘 것', go: '/routines', act: '루틴' });
  if (I?.reviews.lastSync?.status === 'FAILED')
    add(10, { key: 'sync', lv: 'warn', t: '네이버 리뷰 수집 실패', d: I.reviews.lastSync.error?.slice(0, 60) || '맥미니 수집기를 확인해 주세요', go: '/routines', act: '루틴' });

  // 가맹 개설 · 계정 요청
  const nl = bd.open ?? I?.todo.newLeads ?? 0;
  if (nl) add(11, { key: 'open', lv: 'info', t: `새 창업 문의 ${nl}건`, d: '상담 전 단계 · 가맹 개설', go: '/open', act: '가맹 개설' });
  if (bd.settings) add(12, { key: 'settings', lv: 'info', t: `점주 계정 요청 ${bd.settings}건`, d: '계정 › 계정 요청 · 승인하면 점주 앱을 쓸 수 있어요', go: '/settings?tab=request', act: '계정' });

  // 매출이 크게 준 매장 (마지막 월매출, 작년 같은 달보다 20% 넘게)
  const ym = lastSalesYm(k);
  const drop = openStores(k).filter((s) => {
    const r = ratio(salesOf(k, s.name, ym), salesOf(k, s.name, addYm(ym, -12)));
    return r != null && r <= -0.2;
  });
  if (drop.length)
    add(13, {
      key: 'drop',
      lv: 'info',
      t: `작년보다 매출이 20% 넘게 준 매장 ${drop.length}곳`,
      d: `${Number(ym.slice(5))}월 · ${names(drop.map((s) => s.name), 3)}`,
      go: '/sales?tab=health',
      act: '매장 건강',
    });

  // 로열티 조건 미입력
  const noRoy = openStores(k).filter((s) => s.type === 'FRANCHISE' && (!s.royaltyType || s.royaltyType === 'NONE')).length;
  if (PHASE2 && noRoy)
    add(14, { key: 'noroy', lv: 'info', t: `로열티 조건 안 넣은 가맹점 ${noRoy}곳`, d: '회계 › 로열티에서 넣으면 매월 청구액이 계산돼요', go: '/acct?tab=royset', act: '회계' });

  return T.sort((a, b) => LV_ORDER[a.lv] - LV_ORDER[b.lv] || a.p - b.p).map(({ p: _p, ...x }) => x);
}

/* ---------- 매출 흐름 ---------- */
export interface DayBar {
  d: string;
  /** 만원. 확정 전 · 기록 없음이면 null */
  v: number | null;
  kind: 'done' | 'yd' | 'today' | 'next' | 'none';
}
export function flowModel(k: KkData) {
  const HS = heroSales(k);
  const K = mtdKpi(k);
  const td = today();
  const ym = td.slice(0, 7);
  const dim = dimOf(ym);
  const dayT: Record<string, number> = {};
  k.daily.forEach((r) => {
    if (r.date.slice(0, 7) === ym && r.date < td) dayT[r.date] = (dayT[r.date] || 0) + (Number(r.amount) || 0);
  });
  const done = Object.keys(dayT).filter((d) => dayT[d] > 0);
  const avg = done.length ? sum(done.map((d) => dayT[d])) / done.length : 0;
  const best = done.reduce<string | null>((a, d) => (!a || dayT[d] > dayT[a] ? d : a), null);
  const L = k.ins?.live ?? null;
  /** 오늘 실시간(원 → 만원) */
  const liveV = L && L.total ? L.total / 10_000 : null;
  const yd = HS?.lastD ?? '';
  const bars: DayBar[] = Array.from({ length: dim }, (_, i) => {
    const d = `${ym}-${pad(i + 1)}`;
    if (d === td) return { d, v: liveV, kind: 'today' };
    if (d > td) return { d, v: null, kind: 'next' };
    const v = dayT[d];
    return { d, v: v ?? null, kind: !v ? 'none' : d === yd ? 'yd' : 'done' };
  });
  // 열두 달: 올해(이번 달은 월말 예상) · 작년
  const cy = Number(ym.slice(0, 4)),
    cm = Number(ym.slice(5));
  const proj = K && K.mtd && K.dd ? (K.mtd / K.dd) * dim : null;
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    return {
      label: `${m}월`,
      cur: m < cm ? brandSales(k, `${cy}-${pad(m)}`) : m === cm ? proj : null,
      prev: brandSales(k, `${cy - 1}-${pad(m)}`),
      partial: m === cm,
    };
  });
  // 올해 누적 vs 작년 같은 기간 (지난달까지 월매출 + 이번 달 1일~어제)
  const ytdPrevMonths = sum(months.slice(0, cm - 1).map((x) => x.prev ?? 0));
  const ytd = sum(months.slice(0, cm - 1).map((x) => x.cur ?? 0)) + (K?.mtd ?? 0);
  const pyMtd = (() => {
    if (!K) return null;
    const py = addYm(ym, -12);
    const v = k.daily.filter((r) => r.date.slice(0, 7) === py && Number(r.date.slice(8)) <= K.dd).reduce((a, r) => a + (Number(r.amount) || 0), 0);
    return v || null;
  })();
  return {
    HS,
    K,
    ym,
    td,
    dim,
    bars,
    avg,
    best,
    max: Math.max(1, avg, liveV ?? 0, ...done.map((d) => dayT[d])),
    liveV,
    liveAt: L?.at ?? null,
    proj,
    months,
    cm,
    ytd,
    ytdPrev: pyMtd != null ? ytdPrevMonths + pyMtd : null,
  };
}
export type FlowM = ReturnType<typeof flowModel>;

/* ---------- 매장 판 ---------- */
export interface Issue {
  t: string;
  lv: Lv;
  go: string;
}
export interface Cell {
  s: StoreRow;
  rank: number | null;
  /** 어제(마지막 기록일) · 지난주 같은 요일 (만원) */
  yd: number | null;
  lw: number | null;
  /** 이번 달 1일~어제 · 지난달 같은 기간 · 작년 같은 기간 (만원) */
  mtd: number | null;
  pm: number | null;
  py: number | null;
  /** 이번 달 날마다 (만원, 기록 없으면 null) */
  days: (number | null)[];
  /** 오늘 발주 (원). 아직이면 null */
  ord: number | null;
  issues: Issue[];
  lv: 'risk' | 'warn' | 'ok' | 'prep';
}
export function boardModel(k: KkData, pos: PosFail | null) {
  const td = today();
  const HS = heroSales(k);
  const lastD = HS?.lastD ?? '';
  const ym = td.slice(0, 7);
  const lastM = k.daily.reduce((mx, r) => (r.date > mx && r.date < td && r.date.slice(0, 7) === ym ? r.date : mx), '');
  const dd = lastM ? Number(lastM.slice(8)) : 0;
  const by = (f: (r: DayRow) => boolean) => {
    const o: Record<string, number> = {};
    k.daily.forEach((r) => {
      if (f(r)) o[r.store] = (o[r.store] || 0) + (Number(r.amount) || 0);
    });
    return o;
  };
  const inR = (r: DayRow, yy: string) => r.date.slice(0, 7) === yy && Number(r.date.slice(8)) <= dd;
  const YD = lastD ? by((r) => r.date === lastD) : {};
  const LW = lastD ? by((r) => r.date === addDays(lastD, -7)) : {};
  const C = dd ? by((r) => inR(r, ym)) : {};
  const P = dd ? by((r) => inR(r, addYm(ym, -1))) : {};
  const Y = dd ? by((r) => inR(r, addYm(ym, -12))) : {};
  const D: Record<string, Record<string, number>> = {};
  k.daily.forEach((r) => {
    if (r.date.slice(0, 7) !== ym || r.date >= td) return;
    const o = (D[r.store] ??= {});
    o[r.date] = (o[r.date] || 0) + (Number(r.amount) || 0);
  });
  const O = orderModel(k);
  const neg = new Map((k.ins?.reviews.neg7 ?? []).map((x) => [x.storeId, x.n]));
  const od = new Map((k.ins?.todo.overdueActions ?? []).map((x) => [x.storeId, x.n]));
  const sym = lastSalesYm(k);
  const cGo = menuOn('contract') ? '/contract' : '/stores';
  const rk = Object.entries(YD)
    .filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .map((x) => x[0]);
  const cells: Cell[] = openStores(k).map((s) => {
    const issues: Issue[] = [];
    if (s.status !== 'PREPARING') {
      // 칸 색은 "지금 매장에 문제가 있나"만 뜻한다.
      //  위험(risk) = 매출이 안 보이는 것(POS 끊김) · 매출이 크게 꺾인 것(작년보다 30% 넘게 적음)
      //  주의(warn) = 본사가 챙길 일(계약 끝남 · D-30 안 · 점검 기한 지남 · 부정 리뷰 · 정보 확인 · 기록 없음 · 20% 넘게 적음)
      //  참고(info) = 글로만 적고 칸 색은 바꾸지 않는다(계약 D-31~90)
      // 칸이 좁아서(1440 창에서 약 120px) 글은 10자 안팎으로 줄인다
      if (pos?.ids.includes(s.id)) issues.push({ t: 'POS 연결 끊김', lv: 'risk', go: '/sales?tab=pos' });
      const r = ratio(salesOf(k, s.name, sym), salesOf(k, s.name, addYm(sym, -12)));
      if (r != null && r <= -0.2) issues.push({ t: `작년 대비 −${Math.round(-r * 100)}%`, lv: r <= -0.3 ? 'risk' : 'warn', go: '/sales?tab=health' });
      const o = od.get(s.id);
      if (o) issues.push({ t: `점검 기한 지남 ${o}건`, lv: 'warn', go: '/sv' });
      if (s.contractEnd) {
        const d = daysBetween(td, s.contractEnd);
        if (d <= 90) issues.push({ t: d < 0 ? '계약 끝남' : `계약 D-${d}`, lv: d <= 30 ? 'warn' : 'info', go: cGo });
      }
      const n = neg.get(s.id);
      if (n) issues.push({ t: `부정 리뷰 ${n}건`, lv: 'warn', go: '/mkt/reply' });
      if (s.status === 'CHECK') issues.push({ t: '정보 확인 필요', lv: 'warn', go: '/stores' });
      if (dd && !C[s.name]) issues.push({ t: '이번 달 기록 없음', lv: 'warn', go: '/sales?tab=pos' });
    }
    const lv: Cell['lv'] =
      s.status === 'PREPARING' ? 'prep' : issues.some((x) => x.lv === 'risk') ? 'risk' : issues.some((x) => x.lv === 'warn') ? 'warn' : 'ok';
    const i = rk.indexOf(s.name);
    return {
      s,
      rank: i < 0 ? null : i + 1,
      yd: YD[s.name] || null,
      lw: LW[s.name] || null,
      mtd: C[s.name] || null,
      pm: P[s.name] || null,
      py: Y[s.name] || null,
      days: Array.from({ length: dd }, (_, j) => D[s.name]?.[`${ym}-${pad(j + 1)}`] ?? null),
      ord: O.by.get(s.id)?.amt ?? null,
      issues: issues.sort((a, b) => LV_ORDER[a.lv] - LV_ORDER[b.lv]),
      lv,
    };
  });
  const rankOf = (c: Cell) => (c.lv === 'prep' ? 999 : (c.rank ?? 500));
  cells.sort((a, b) => rankOf(a) - rankOf(b));
  const cnt = { risk: 0, warn: 0, ok: 0, prep: 0 };
  cells.forEach((c) => cnt[c.lv]++);
  const op = openStores(k);
  return {
    cells,
    cnt,
    lastD,
    ydLabel: HS?.ydLabel ?? '어제',
    dd,
    m: Number(ym.slice(5)),
    O,
    n: {
      live: op.filter((s) => s.status !== 'PREPARING').length,
      direct: op.filter((s) => s.type === 'DIRECT' && s.status !== 'PREPARING').length,
      franchise: op.filter((s) => s.type !== 'DIRECT' && s.status !== 'PREPARING').length,
      prep: op.filter((s) => s.status === 'PREPARING').length,
      closed: k.stores.length - op.length,
    },
    total: { mtd: sum(cells.map((c) => c.mtd ?? 0)), pm: sum(cells.filter((c) => c.mtd && c.pm).map((c) => c.pm!)), pmC: sum(cells.filter((c) => c.mtd && c.pm).map((c) => c.mtd!)), py: sum(cells.filter((c) => c.mtd && c.py).map((c) => c.py!)), pyC: sum(cells.filter((c) => c.mtd && c.py).map((c) => c.mtd!)) },
  };
}
export type BoardM = ReturnType<typeof boardModel>;

/* ---------- 더 깊게 보기 (매출 화면 탭으로 보내는 요약) ---------- */
export function moreModel(k: KkData) {
  const td = today(),
    ym = td.slice(0, 7);
  const op = openStores(k);
  const sym = lastSalesYm(k);
  const last = k.daily.reduce((mx, r) => (r.date > mx && r.date < td && r.date.slice(0, 7) === ym ? r.date : mx), '');
  const dd = last ? Number(last.slice(8)) : 0;
  const cur: Record<string, number> = {},
    prev: Record<string, number> = {};
  k.daily.forEach((r) => {
    const n = Number(r.date.slice(8));
    if (dd && r.date.slice(0, 7) === ym && n <= dd) cur[r.store] = (cur[r.store] || 0) + (Number(r.amount) || 0);
    if (dd && r.date.slice(0, 7) === addYm(ym, -12) && n <= dd) prev[r.store] = (prev[r.store] || 0) + (Number(r.amount) || 0);
  });
  // 이번 달 자료가 없으면 마지막 월매출로
  const sv = (n: string) => (dd ? cur[n] || 0 : salesOf(k, n, sym) || 0);
  const lbl = dd ? `${Number(ym.slice(5))}월 1~${dd}일` : `${Number(sym.slice(5))}월`;
  const share = op
    .map((s) => ({ n: s.name, v: sv(s.name) }))
    .filter((p) => p.v > 0)
    .sort((a, b) => b.v - a.v);
  const tot = sum(share.map((p) => p.v));
  const dv = sum(op.filter((s) => s.type === 'DIRECT').map((s) => sv(s.name)));
  const fv = sum(op.filter((s) => s.type !== 'DIRECT').map((s) => sv(s.name)));
  const yoy = op
    .map((s) => ({ n: s.name, c: dd ? cur[s.name] || null : salesOf(k, s.name, sym), p: dd ? prev[s.name] || null : salesOf(k, s.name, addYm(sym, -12)) }))
    .filter((r) => r.c != null && r.p);
  const up = yoy.filter((r) => r.c! >= r.p!).sort((a, b) => b.c! / b.p! - a.c! / a.p!);
  const down = yoy.filter((r) => r.c! < r.p!).sort((a, b) => a.c! / a.p! - b.c! / b.p!);
  // 브랜드 최근 12개월 전년 대비 (같은 달끼리)
  const heat = Array.from({ length: 12 }, (_, j) => {
    const x = addYm(sym, j - 11);
    return { ym: x, r: ratio(brandSales(k, x), brandSales(k, addYm(x, -12))) };
  });
  return { lbl, share, tot, dv, fv, up, down, heat, menu: k.ins?.menu ?? null };
}
export type MoreM = ReturnType<typeof moreModel>;
