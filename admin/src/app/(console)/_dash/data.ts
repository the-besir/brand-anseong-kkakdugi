'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@the-besir/web/client';
import { addDays, addYm, sum, today, ymNow } from './kk';

/**
 * 대시보드 · 브리핑이 쓰는 데이터를 한 번에 모은다.
 * 기존 앱의 L.daily(일매출) · L.sales(월매출) · D.stores · ST.orders 와 같은 모양으로 바꿔 둔다. 금액은 만원.
 */

export interface Dashboard {
  today: string;
  stores: { direct: number; franchise: number };
  latest: {
    date: string;
    total: number;
    lastWeekTotal: number;
    stores: { storeId: string; name: string; total: number; lastWeek: number | null; hall: number | null; delivery: number | null; takeout: number | null; lunch: number | null }[];
  } | null;
  monthToDate: number;
  ordersToday: number;
  pendingApprovals: number;
}
interface ReviewCount {
  n: number;
  pos: number;
  neu: number;
  neg: number;
}
interface Snap {
  value: number;
  d7: number | null;
  n: number;
}
interface StoreN {
  storeId: string;
  name: string;
  n: number;
}
/** dashboard/insights: 리뷰 · SNS 숫자 · 메뉴 TOP 5 · 오늘 실시간 · 챙길 일 */
export interface Insights {
  today: string;
  reviews: {
    yesterday: number;
    yesterdayBy: StoreN[];
    d7: ReviewCount;
    d30: ReviewCount;
    month: ReviewCount;
    prevMonth: ReviewCount;
    todo30: number;
    neg7: StoreN[];
    recent: { id: string; store: string; author: string | null; rating: number | null; body: string; at: string; s: 'pos' | 'neu' | 'neg'; replied: boolean }[];
    lastSync: { status: 'DONE' | 'FAILED'; at: string | null; error: string | null } | null;
  };
  sns: { naverReviews: Snap | null; instagram: Snap | null; threads: Snap | null; threadsViews: Snap | null; kakao: Snap | null };
  menu: { month: string; items: { name: string; group: string; qty: number; amount: number; share: number | null }[] };
  live: {
    at: string;
    total: number;
    orders: number;
    guests: number | null;
    /** 주문 중(미결제) · 테이블: POS 가 알려 줄 때만 */
    openAmount: number | null;
    openOrders: number | null;
    tables: number | null;
    stores: { name: string; total: number; orders: number; guests: number | null; openAmount: number | null; openOrders: number | null; tables: number | null }[];
    /** 많이 팔린 메뉴 (표준 이름, 매장 합) */
    menus: { name: string; qty: number; amount: number }[];
  } | null;
  todo: { approvals: number; ownerRequests: number; newLeads: number; overdueActions: StoreN[] };
}
export interface StoreRow {
  id: string;
  code: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  phone: string | null;
  note: string | null;
  contractEnd: string | null;
  royaltyType: string | null;
}
export interface OrderRow {
  id: string;
  storeId: string;
  storeName?: string;
  orderDate: string;
  deliveryDate: string | null;
  status: 'SUBMITTED' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'REJECTED' | 'CANCELED' | 'DRAFT';
  total: number;
}
interface DailyResp {
  month: string;
  days: number;
  rows: { id: string; name: string; days: (number | null)[] }[];
}
interface MonthlyResp {
  year: number;
  rows: { id: string; name: string; months: (number | null)[] }[];
}

/** 일매출 한 줄 (기존 L.daily 와 같은 모양, 만원) */
export interface DayRow {
  date: string;
  store: string;
  amount: number;
}

export const ORDER_KO: Record<OrderRow['status'], string> = {
  SUBMITTED: '접수',
  CONFIRMED: '확정',
  SHIPPED: '출고',
  DELIVERED: '배송완료',
  REJECTED: '반려',
  CANCELED: '취소',
  DRAFT: '작성 중',
};
export const okOrder = (o: OrderRow) => o.status !== 'CANCELED' && o.status !== 'REJECTED' && o.status !== 'DRAFT';

export interface KkData {
  dash: Dashboard | null;
  /** 리뷰 · SNS · 메뉴 · 실시간 · 챙길 일. 못 불러오면 null (해당 칸은 비워 둔다) */
  ins: Insights | null;
  /** 인사이트를 아직 받는 중 (null 이어도 '못 불러옴'이 아니다) */
  insLoading: boolean;
  stores: StoreRow[];
  daily: DayRow[];
  /** 연도 → 매장명 → 12개월 (만원). 이번 달은 기존처럼 월매출에서 뺀다(일매출 누적으로 따로 보여 줌) */
  sales: Record<string, Record<string, (number | null)[]>>;
  years: string[];
  orders: OrderRow[] | null;
  loading: boolean;
  error: string;
  at: number;
}

const settle = <T,>(p: Promise<T>) => p.then((v) => v).catch(() => null);

/**
 * 마지막으로 받은 데이터 (화면을 옮겼다 돌아오면 이걸 바로 보여 주고 뒤에서 새로 받는다).
 * 로그아웃은 페이지를 새로 열어 지워진다
 */
const last = new Map<string, KkData>();
const EMPTY: KkData = { dash: null, ins: null, insLoading: true, stores: [], daily: [], sales: {}, years: [], orders: null, loading: true, error: '', at: 0 };

/**
 * opts.waitIns: 인사이트까지 다 받은 뒤에 loading 을 끈다 (브리핑처럼 한 번에 문장을 만드는 화면).
 * 아니면 나머지를 먼저 그리고 인사이트는 도착하면 채운다
 */
export function useKkData(opts: { orders?: boolean; waitIns?: boolean } = {}) {
  const key = opts.orders === false ? 'no-orders' : 'all';
  const [data, setData] = useState<KkData>(() => last.get(key) ?? EMPTY);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    const put = (f: (p: KkData) => KkData) =>
      setData((p) => {
        const n = f(p);
        if (!n.loading && !n.error) last.set(key, n);
        return alive ? n : p;
      });
    const td = today(),
      ym = ymNow(),
      y = Number(ym.slice(0, 4));
    const months = [ym, addYm(ym, -1), addYm(ym, -2), addYm(ym, -12), addYm(ym, -13)];
    const years = [y, y - 1, y - 2];
    // 인사이트(리뷰 · SNS · 챙길 일)는 따로 받아 도착하면 채운다. 나머지를 기다리게 하지 않는다
    const insP = settle(api<Insights>('dashboard/insights'));
    Promise.all([
      api<Dashboard>('dashboard'),
      settle(api<StoreRow[]>('stores')),
      Promise.all(months.map((m) => settle(api<DailyResp>(`sales/daily?month=${m}`)))),
      Promise.all(years.map((yy) => settle(api<MonthlyResp>(`sales/monthly?year=${yy}`)))),
      opts.orders === false ? Promise.resolve(null) : settle(api<{ orders: OrderRow[] }>(`orders?from=${addYm(ym, -1)}-01&to=${td}`)),
    ])
      .then(([dash, stores, dailies, monthlies, orders]) => {
        if (!alive) return;
        const daily: DayRow[] = [];
        for (const d of dailies) {
          if (!d) continue;
          for (const r of d.rows)
            r.days.forEach((v, i) => {
              if (v != null) daily.push({ date: `${d.month}-${String(i + 1).padStart(2, '0')}`, store: r.name, amount: v / 10000 });
            });
        }
        const sales: KkData['sales'] = {};
        for (const m of monthlies) {
          if (!m) continue;
          const o: Record<string, (number | null)[]> = {};
          for (const r of m.rows) {
            o[r.name] = r.months.map((v, i) => {
              const k = `${m.year}-${String(i + 1).padStart(2, '0')}`;
              return v == null || k >= ym ? null : v / 10000;
            });
          }
          sales[String(m.year)] = o;
        }
        const ys = Object.keys(sales)
          .filter((k) => Object.values(sales[k]).some((r) => r.some((v) => v != null)))
          .sort();
        const base = {
          dash,
          stores: (stores ?? []).filter((s) => s.type !== 'PARTNER'),
          daily,
          sales,
          years: ys,
          orders: orders ? orders.orders : null,
          loading: false,
          error: '',
          at: Date.now(),
        };
        if (opts.waitIns) return insP.then((ins) => alive && put(() => ({ ...base, ins, insLoading: false })));
        // 새 인사이트가 아직이면 이전 것을 그대로 보여 준다
        put((p) => ({ ...base, ins: p.ins, insLoading: !p.ins }));
        return insP.then((ins) => alive && put((p) => ({ ...p, ins: ins ?? p.ins, insLoading: false })));
      })
      // 이전 데이터를 보여 주고 있으면 그대로 두고, 처음이면 오류를 보여 준다
      .catch((e: Error) => alive && put((p) => (p.at ? p : { ...p, loading: false, error: e.message })));
    return () => {
      alive = false;
    };
  }, [tick, key, opts.orders, opts.waitIns]);

  return { ...data, reload };
}

// ───────── 기존 앱 헬퍼 (L · D 기준 계산을 그대로)

export const openStores = (k: KkData) => k.stores.filter((s) => s.status !== 'CLOSED');
export const salesOf = (k: KkData, name: string, ym: string) => {
  const r = (k.sales[ym.slice(0, 4)] || {})[name];
  return r ? (r[Number(ym.slice(5)) - 1] ?? null) : null;
};
export const brandSales = (k: KkData, ym: string) => {
  const S = k.sales[ym.slice(0, 4)] || {};
  const v = Object.values(S)
    .map((r) => r[Number(ym.slice(5)) - 1])
    .filter((x): x is number => x != null);
  return v.length ? sum(v) : null;
};
export function lastSalesYm(k: KkData) {
  for (let i = 0; i < 24; i++) {
    const ym = addYm(ymNow(), -i);
    if (brandSales(k, ym) != null) return ym;
  }
  return addYm(ymNow(), -1);
}
export function dailySum(k: KkData, d: string) {
  const rows = k.daily.filter((r) => r.date === d);
  return rows.length ? { tot: sum(rows.map((r) => r.amount)), n: new Set(rows.map((r) => r.store)).size } : null;
}

/** 이번 달 1일~어제(확정) 매출, 지난달 · 작년 같은 기간과 비교 (기존 mtdKpi) */
export function mtdKpi(k: KkData) {
  const D0 = k.daily;
  const td = today();
  const ym = td.slice(0, 7);
  const last = D0.reduce((mx, r) => (r.date > mx && r.date < td && r.date.slice(0, 7) === ym ? r.date : mx), '');
  if (!last) return null;
  const dd = Number(last.slice(8));
  const S = (f: (r: DayRow) => boolean) => D0.filter(f).reduce((a, r) => a + (Number(r.amount) || 0), 0);
  const inR = (r: DayRow, ym0: string, n: number) => r.date.slice(0, 7) === ym0 && Number(r.date.slice(8)) <= n;
  const mtd = S((r) => inR(r, ym, dd));
  const pm = S((r) => inR(r, addYm(ym, -1), dd));
  const py = addYm(ym, -12);
  const stC = new Set(D0.filter((r) => inR(r, ym, dd)).map((r) => r.store)),
    stP = new Set(D0.filter((r) => inR(r, py, dd) && (Number(r.amount) || 0) > 0).map((r) => r.store));
  const both = [...stC].filter((s) => stP.has(s));
  const yc = S((r) => inR(r, ym, dd) && both.includes(r.store)),
    yp = S((r) => inR(r, py, dd) && both.includes(r.store));
  return { mtd, dd, label: Number(ym.slice(5)) + '월 매출 (1~' + dd + '일)', mom: pm ? mtd / pm - 1 : null, yoy: yp ? yc / yp - 1 : null, n: stC.size };
}

/** 대시보드 · 브리핑 첫 줄: 이번 달 매출 · 어제 + 비교 (기존 heroSales, 실시간 없이) */
export function heroSales(k: KkData) {
  const D0 = k.daily;
  if (!D0.length) return null;
  const td = today();
  const lastD = D0.reduce((mx, r) => (r.date > mx && r.date < td ? r.date : mx), '');
  if (!lastD) return null;
  const ym = lastD.slice(0, 7);
  const days = Number(lastD.slice(8));
  const S = (f: (r: DayRow) => boolean) => D0.filter(f).reduce((a, r) => a + (Number(r.amount) || 0), 0);
  const mtd = S((r) => r.date.slice(0, 7) === ym && r.date <= lastD);
  const pym = addYm(ym, -1);
  const pdim = new Date(Number(pym.slice(0, 4)), Number(pym.slice(5)), 0).getDate();
  const pEnd = pym + '-' + String(Math.min(days, pdim)).padStart(2, '0');
  const pm = S((r) => r.date.slice(0, 7) === pym && r.date <= pEnd);
  const yday = S((r) => r.date === lastD),
    lw = S((r) => r.date === addDays(lastD, -7));
  const dim = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
  const proj = days < dim ? (mtd / days) * dim : null;
  const nSt = new Set(D0.filter((r) => r.date.slice(0, 7) === ym).map((r) => r.store)).size;
  const M = Number(ym.slice(5));
  const ydLabel =
    lastD === addDays(td, -1) ? '어제' : Number(lastD.slice(5, 7)) + '/' + Number(lastD.slice(8)) + '(' + '일월화수목금토'[new Date(lastD + 'T12:00:00+09:00').getDay()] + ')';
  return { ym, lastD, mtd, yday, lw, pm, proj, nSt, M, ydLabel, partial: openStores(k).some((s) => !D0.some((r) => r.date.slice(0, 7) === ym && r.store === s.name)) };
}
