'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

/* ===== 매출 화면 공용: 서버 응답 타입 · 데이터 캐시 · 기존 앱(v12.27) 표시 함수 ===== */

export interface StoreCell {
  id: string;
  code?: string;
  name: string;
  type?: string;
  status: string;
  total: number;
}
export interface Monthly {
  year: number;
  years: number[];
  rows: (StoreCell & { months: (number | null)[] })[];
  totals: number[];
}
export interface StoreLite {
  id: string;
  code: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  closeNote: string | null;
  posVendor: string | null;
  posStoreId: string | null;
}
/** sales/days 한 줄 (원) */
export interface DayRec {
  storeId: string;
  date: string;
  total: number;
  hall: number | null;
  delivery: number | null;
  takeout: number | null;
  lunch: number | null;
  orders: number | null;
  guests: number | null;
  source: string;
  note: string | null;
  collectedAt: string;
}
export interface HourRec {
  storeId: string;
  date: string;
  hour: number;
  amount: number;
  orders: number | null;
  /** 오늘(POS 리포트 전): 실시간 수집 누적값으로 만든 값 */
  live?: boolean;
}
export interface MenuResp {
  items: { id: string; name: string; group: string }[];
  rows: { storeId: string; month: string; menuId: string; channel: string; taste: string; qty: number; amount: number }[];
}
export interface LiveRec {
  storeId: string;
  name: string;
  date: string;
  at: string;
  total: number;
  orders: number;
  guests: number | null;
  hall: number | null;
  delivery: number | null;
  takeout: number | null;
  lunch: number | null;
  openAmount: number | null;
  openOrders: number | null;
  tables: number | null;
  topMenus: [string, number, number][];
}
export interface OrderLite {
  id: string;
  no: string | null;
  source: 'JETTE' | 'DIRECT';
  type: string;
  storeId: string;
  storeName?: string;
  orderDate: string;
  deliveryDate: string | null;
  status: string;
  supply: number;
  vat: number;
  total: number;
  qty: number;
  outQty: number | null;
  items: { name: string; qty: number; unit: string | null; price: number | null; amount: number }[];
}

/** undefined = 불러오는 중, null = 실패 */
export interface SalesData {
  monthly(y: number): Monthly | null | undefined;
  days(ym: string): DayRec[] | null | undefined;
  hourly(ym: string): HourRec[] | null | undefined;
  menu(): MenuResp | null | undefined;
  menuAt: string;
  live(): LiveRec[] | null | undefined;
  orders(): OrderLite[] | null | undefined;
  stores: StoreLite[] | undefined;
  nameOf(id: string): string;
  /** 다시 불러오기 (live · menu · d<ym> · stores) */
  reload(key: string): void;
}

/** 시간대 매출은 2026-09-01 부터 있다 */
export const HR_FROM = '2026-09';

/**
 * 받은 데이터는 화면을 떠나도 남겨 둔다. 매출 화면에 다시 들어오면 이걸 바로 보여 주고,
 * 그 화면이 쓰는 것만 뒤에서 한 번씩 새로 받는다. 로그아웃은 페이지를 새로 열어 지워진다
 */
const kept = new Map<string, unknown>();
let keptStores: StoreLite[] | undefined;
let keptMenuAt = '';

/** 화면이 그리면서 필요한 데이터를 요청하면, 그린 뒤에 한 번씩만 불러온다 */
export function useSalesData(): SalesData {
  const [, setVer] = useState(0);
  const cache = useRef(kept);
  /** 이번에 화면에 들어온 뒤 새로 받은 것 */
  const fresh = useRef(new Set<string>());
  const pending = useRef(new Set<string>());
  const want = useRef(new Map<string, string>());
  const [stores, setStores] = useState<StoreLite[] | undefined>(keptStores);
  const [menuAt, setMenuAt] = useState(keptMenuAt);

  const loadStores = useCallback(() => {
    api<StoreLite[]>('stores')
      .then((s) => setStores((keptStores = s.filter((x) => x.type !== 'PARTNER'))))
      // 이전 목록이 있으면 그대로 둔다
      .catch(() => setStores((p) => p ?? []));
  }, []);
  useEffect(loadStores, [loadStores]);

  useEffect(() => {
    const w = [...want.current.entries()];
    want.current.clear();
    for (const [k, url] of w) {
      if (pending.current.has(k)) continue;
      pending.current.add(k);
      fresh.current.add(k);
      const had = cache.current.get(k) != null;
      api<unknown>(url)
        .then((r) => {
          cache.current.set(k, r);
          if (k === 'menu') setMenuAt((keptMenuAt = new Date().toISOString()));
        })
        .catch((e: Error) => {
          // 다시 받다가 실패하면 이전 값을 그대로 보여 준다
          if (had) return;
          cache.current.set(k, null);
          if (k !== 'orders') toast(e.message);
        })
        .finally(() => {
          pending.current.delete(k);
          setVer((v) => v + 1);
        });
    }
  });

  const get = <T,>(k: string, url: string): T | null | undefined => {
    if (!fresh.current.has(k)) want.current.set(k, url);
    return cache.current.get(k) as T | null | undefined;
  };
  const names = new Map((stores || []).map((s) => [s.id, s.name]));

  return {
    monthly: (y) => get<Monthly>(`m${y}`, `sales/monthly?year=${y}`),
    days: (ym) => get<DayRec[]>(`d${ym}`, `sales/days?from=${ym}-01&to=${ym}-${String(lastDay(ym)).padStart(2, '0')}`),
    hourly: (ym) => (ym < HR_FROM ? [] : get<HourRec[]>(`h${ym}`, `sales/hourly?from=${ym}-01&to=${ym}-${String(lastDay(ym)).padStart(2, '0')}`)),
    menu: () => get<MenuResp>('menu', `sales/menu?from=2020-01&to=${ymNow()}`),
    menuAt,
    live: () => get<LiveRec[]>('live', 'sales/live'),
    orders: () => get<{ orders: OrderLite[] }>('orders', 'orders')?.orders ?? (cache.current.get('orders') === null ? null : undefined),
    stores,
    nameOf: (id) => names.get(id) ?? '',
    reload(k) {
      if (k === 'stores') return loadStores();
      cache.current.delete(k);
      fresh.current.delete(k);
      // 실시간을 새로 받을 때 오늘 시간대 매출(실시간 수집으로 만든 값)도 같이. 받는 동안은 이전 값을 그대로 보여 준다
      if (k === 'live') fresh.current.delete(`h${ymNow()}`);
      setVer((v) => v + 1);
    },
  };
}

/* ---------- 날짜 (KST) ---------- */
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
export const ymNow = () => today().slice(0, 7);
export const kstHour = () =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hour12: false }).format(new Date()));
export const dow = (ds: string) => new Date(`${ds}T12:00:00Z`).getUTCDay();
export const addDays = (ds: string, n: number) => {
  const t = new Date(`${ds}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const addYm = (ym: string, n: number) => {
  let [y, mo] = ym.split('-').map(Number);
  mo += n;
  while (mo < 1) { mo += 12; y--; }
  while (mo > 12) { mo -= 12; y++; }
  return `${y}-${String(mo).padStart(2, '0')}`;
};
export const lastDay = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
export const dLabel = (ds: string) => {
  const [, mo, dd] = ds.split('-').map(Number);
  return `${mo}/${dd}(${DOW[dow(ds)]})`;
};
const KSTT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
/** 기존 dtLabel: 12/14 09:30 */
export const dtLabel = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d).slice(5).replace('-', '/') + ' ' + KSTT.format(d);
};
export const liveAgo = (at: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60000));
  return m < 1 ? '방금' : m < 60 ? m + '분 전' : Math.floor(m / 60) + '시간 전';
};

/* ---------- 숫자 (기존 앱과 같은 표기. 입력은 만원 단위) ---------- */
export const fmt = (n: number | null | undefined, d = 0) =>
  n == null || isNaN(n) ? '—' : Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d });
export const man = (n: number | null | undefined) => {
  if (n == null || isNaN(n)) return '—';
  const a = Math.abs(n),
    sg = n < 0 ? '-' : '';
  if (a >= 10000) {
    const e = Math.floor(a / 10000),
      r = Math.round((a - e * 10000) * 10) / 10;
    return sg + e + '억' + (r >= 0.05 ? ' ' + fmt(r, r % 1 ? 1 : 0) + '만' : '');
  }
  return fmt(n, a % 1 ? 1 : 0) + '만';
};
export const pctS = (p: number | null | undefined, d = 1) =>
  p == null || !isFinite(p) ? '—' : (p > 0 ? '+' : '') + (p * 100).toFixed(d) + '%';
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/* ---------- 데이터 가공 (기존 L.daily · L.dayx · ST.live · ST.hrs 모양으로) ---------- */

/** 기존 L.daily 한 줄 (amount 만원) */
export interface LDaily { date: string; store: string; storeId: string; amount: number; live?: boolean; src?: string; note?: string; at?: string }

/** 기존 liveToday(): 오늘 날짜 실시간만 */
export function liveToday(data: SalesData) {
  const td = today();
  const S = (data.live() || []).filter((s) => s.date === td);
  if (!S.length) return null;
  const sm = (k: keyof LiveRec) => S.reduce((a, s) => a + (Number(s[k]) || 0), 0);
  const at = S.map((s) => s.at).sort().pop()!;
  return {
    at, S,
    amt: sm('total'), cnt: sm('orders'), persons: sm('guests'),
    hall: sm('hall') + sm('lunch'), dlv: sm('delivery'), pack: sm('takeout'),
    openAmt: sm('openAmount'), openCnt: sm('openOrders'), tableCnt: sm('tables'),
    /** POS 가 주문 중 · 테이블을 알려 준 매장이 있는지 (없으면 그 칸을 숨긴다) */
    hasOpen: S.some((s) => s.openAmount != null || s.tables != null),
  };
}

/** 입력 시각 (한국 시간 'YYYY-MM-DD HH:mm') */
const inputAt = (iso: string) =>
  iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16) : '';

/**
 * 한 달 일매출(만원) + 기존처럼 오늘 · 어제 확정값이 없으면 실시간 값을 잠정으로 넣는다.
 * 불러오는 중이면 [] 로 본다.
 */
export function dailyOf(data: SalesData, ym: string): LDaily[] {
  const R: LDaily[] = (data.days(ym) || []).map((r) => ({ date: r.date, store: data.nameOf(r.storeId), storeId: r.storeId, amount: r.total / 10_000, src: r.source, note: r.note ?? '', at: inputAt(r.collectedAt) }));
  const td = today(), yd = addDays(td, -1);
  const live = data.live() || [];
  for (const d of [td, yd]) {
    if (d.slice(0, 7) !== ym || R.some((r) => r.date === d)) continue;
    live.filter((s) => s.date === d && s.total).forEach((s) => R.push({ date: d, store: s.name, storeId: s.storeId, amount: Math.round(s.total / 1000) / 10, live: true }));
  }
  return R;
}

/** 기존 L.dayx: POS 가 채널까지 준 날 (원) */
export interface LDayx { date: string; store: string; tot: number; hall: number; dlv: number; pack: number; lunch: number; top: [string, number, number][] }
export function dayxOf(data: SalesData, ym: string): LDayx[] {
  const out: LDayx[] = (data.days(ym) || [])
    .filter((r) => r.hall != null || r.delivery != null || r.takeout != null || r.lunch != null)
    .map((r) => ({ date: r.date, store: data.nameOf(r.storeId), tot: r.total, hall: r.hall || 0, dlv: r.delivery || 0, pack: r.takeout || 0, lunch: r.lunch || 0, top: [] }));
  // 오늘(진행 중)은 실시간 값 + 많이 팔린 메뉴
  const td = today();
  if (td.slice(0, 7) === ym && !out.some((r) => r.date === td))
    (data.live() || []).filter((s) => s.date === td && s.total).forEach((s) =>
      out.push({ date: td, store: s.name, tot: s.total, hall: s.hall || 0, dlv: s.delivery || 0, pack: s.takeout || 0, lunch: s.lunch || 0, top: s.topMenus || [] }));
  return out;
}

/** 기존 ST.hrs: 날짜|매장 → 시간대 매출(h) · 결제 건수(c) */
export interface Hrs { date: string; store: string; h: number[]; c: number[]; live?: boolean }
export function hrsOf(data: SalesData, yms: string[]) {
  const M = new Map<string, Hrs>();
  let loading = false;
  for (const ym of yms) {
    const R = data.hourly(ym);
    if (R === undefined) loading = true;
    (R || []).forEach((r) => {
      const k = r.date + '|' + r.storeId;
      const x: Hrs = M.get(k) ?? { date: r.date, store: data.nameOf(r.storeId), h: Array(24).fill(0), c: Array(24).fill(0) };
      x.h[r.hour] += r.amount;
      x.c[r.hour] += r.orders || 0;
      if (r.live) x.live = true;
      M.set(k, x);
    });
  }
  return { rows: [...M.values()], loading };
}

/** 기존 monthTot: 월매출 표(만원). 이번 달은 일매출 합계(진행 중) */
export function monthTot(M: Monthly | null | undefined, y: number, mi: number, stf: string) {
  if (!M) return null;
  let t = 0,
    n = 0;
  for (const r of M.rows) {
    if (stf && r.name !== stf) continue;
    const v = r.months[mi];
    if (v != null) {
      t += v / 10_000;
      n++;
    }
  }
  if (!n) return null;
  const ym = `${y}-${String(mi + 1).padStart(2, '0')}`;
  return { tot: t, n, src: ym === ymNow() ? ('d' as const) : ('m' as const) };
}

export function salesOf(M: Monthly | null | undefined, name: string, mi: number) {
  const r = M?.rows.find((x) => x.name === name);
  const v = r?.months[mi];
  return v == null ? null : v / 10_000;
}

/** 기존 storeOrder(): 매장 목록 순서(폐업은 뒤로) */
export function storeOrder(stores: StoreLite[] | undefined, names: Iterable<string>) {
  const ord = new Map((stores || []).map((s, i) => [s.name, (s.status === 'CLOSED' ? 100 : 0) + i]));
  return [...new Set(names)].filter(Boolean).sort((a, b) => (ord.get(a) ?? 999) - (ord.get(b) ?? 999));
}

/** 기존 costRows(ym): 매장별 매출(원) · 발주(부가세 포함, 원) */
export function costRows(data: SalesData, ym: string) {
  const op = (data.stores || []).filter((s) => s.status !== 'CLOSED');
  const cur = ym === ymNow();
  const D = dailyOf(data, ym);
  const M = data.monthly(Number(ym.slice(0, 4)));
  const mi = Number(ym.slice(5)) - 1;
  const salesOfYm = (n: string) => {
    const d = sum(D.filter((r) => r.store === n).map((r) => r.amount));
    const m = salesOf(M, n, mi);
    return (cur ? d : m != null ? m : d) * 10_000;
  };
  const ord = (data.orders() || []).filter((o) => o.orderDate.slice(0, 7) === ym && !['CANCELED', 'REJECTED'].includes(o.status));
  const rows = op.map((s) => {
    const sales = salesOfYm(s.name);
    const x = ord.filter((o) => o.storeId === s.id);
    const cost = sum(x.map((o) => o.total));
    return { s, sales, cost, n: x.length, ratio: sales ? cost / sales : null };
  });
  return { rows };
}

export type Sub = Record<string, string | number | boolean | null | undefined>;
export type SetSub = (patch: Sub) => void;
