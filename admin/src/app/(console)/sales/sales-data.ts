'use client';

import { useEffect, useRef, useState } from 'react';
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
export interface Daily {
  month: string;
  days: number;
  rows: (StoreCell & { days: (number | null)[] })[];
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

/** undefined = 불러오는 중, null = 실패 */
export interface SalesData {
  monthly(y: number): Monthly | null | undefined;
  daily(ym: string): Daily | null | undefined;
  stores: StoreLite[] | undefined;
}

/** 화면이 그리면서 필요한 연 · 월을 요청하면, 그린 뒤에 한 번씩만 불러온다 */
export function useSalesData(): SalesData {
  const [, setVer] = useState(0);
  const m = useRef(new Map<number, Monthly | null>());
  const d = useRef(new Map<string, Daily | null>());
  const pending = useRef(new Set<string>());
  const want = useRef<string[]>([]);
  const [stores, setStores] = useState<StoreLite[] | undefined>(undefined);

  useEffect(() => {
    api<StoreLite[]>('stores')
      .then((s) => setStores(s.filter((x) => x.type !== 'PARTNER')))
      .catch(() => setStores([]));
  }, []);

  useEffect(() => {
    const w = want.current;
    want.current = [];
    for (const k of w) {
      if (pending.current.has(k)) continue;
      pending.current.add(k);
      const done = () => setVer((v) => v + 1);
      if (k.startsWith('m')) {
        const y = Number(k.slice(1));
        api<Monthly>(`sales/monthly?year=${y}`)
          .then((r) => m.current.set(y, r))
          .catch((e: Error) => {
            m.current.set(y, null);
            toast(e.message);
          })
          .finally(done);
      } else {
        const ym = k.slice(1);
        api<Daily>(`sales/daily?month=${ym}`)
          .then((r) => d.current.set(ym, r))
          .catch((e: Error) => {
            d.current.set(ym, null);
            toast(e.message);
          })
          .finally(done);
      }
    }
  });

  return {
    monthly(y) {
      if (!m.current.has(y)) want.current.push(`m${y}`);
      return m.current.get(y);
    },
    daily(ym) {
      if (!d.current.has(ym)) want.current.push(`d${ym}`);
      return d.current.get(ym);
    },
    stores,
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
/** 원 → 만원 */
export const w2m = (v: number | null | undefined) => (v == null ? null : v / 10_000);

/* ---------- 데이터 가공 (만원) ---------- */

/** 한 해 · 한 달의 매장 합계. 월매출 표가 없는(이번 달) 달은 일매출 합계로 본다 */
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
  const cur = ymNow();
  const ym = `${y}-${String(mi + 1).padStart(2, '0')}`;
  return { tot: t, n, src: ym === cur ? ('d' as const) : ('m' as const) };
}

/** 일매출을 날짜 → 매장 → 만원 으로 */
export function dayRows(D: Daily | null | undefined, stf = '') {
  const out: { date: string; store: string; amount: number }[] = [];
  if (!D) return out;
  for (const r of D.rows) {
    if (stf && r.name !== stf) continue;
    r.days.forEach((v, i) => {
      if (v != null && v > 0) out.push({ date: `${D.month}-${String(i + 1).padStart(2, '0')}`, store: r.name, amount: v / 10_000 });
    });
  }
  return out;
}

export function salesOf(M: Monthly | null | undefined, name: string, mi: number) {
  const r = M?.rows.find((x) => x.name === name);
  const v = r?.months[mi];
  return v == null ? null : v / 10_000;
}

export type Sub = Record<string, string | number | boolean | null | undefined>;
export type SetSub = (patch: Sub) => void;
