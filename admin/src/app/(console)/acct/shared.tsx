'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

/** 회계 탭들이 같이 쓰는 날짜 · 숫자 도우미 (기존 본사앱의 fmt · eok · addYm) */

export const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
export const ymNow = () => kstToday().slice(0, 7);
export const addYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
export const ymLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;
export const sumOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** 1,234 (소수 d자리까지) */
export const fmt = (n: number | null | undefined, d = 0) =>
  n == null || !Number.isFinite(n) ? '—' : n.toLocaleString('ko-KR', { maximumFractionDigits: d });
/** 만원 단위 값 → 1.2억 / 3,400만 */
export const eok = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : Math.abs(n) >= 10000 ? `${Math.round(n / 1000) / 10}억` : `${fmt(n)}만`;

/** 기존 kpi(): 값 칸에 색 클래스를 줄 수 있는 KPI 카드 */
export function KpiC({ l, v, s, cls, onClick }: { l: ReactNode; v: ReactNode; s?: ReactNode; cls?: string; onClick?: () => void }) {
  return (
    <div className="card kpi" style={onClick ? { cursor: 'pointer' } : undefined} onClick={onClick}>
      <div className="l">{l}</div>
      <div className={`v ${cls ?? ''}`}>{v}</div>
      {s ? <div className="s">{s}</div> : null}
    </div>
  );
}

export function YmNav({ ym, setYm, title }: { ym: string; setYm: (v: string) => void; title: ReactNode }) {
  return (
    <>
      <button className="btn sm" onClick={() => setYm(addYm(ym, -1))}>
        ‹
      </button>
      <b>{title}</b>
      <button className="btn sm" onClick={() => setYm(addYm(ym, 1))}>
        ›
      </button>
    </>
  );
}

/**
 * 회계 화면에서 넣는 값(직영 이익률 · 시뮬레이션 · 점주 손익 · 물류 수수료)을 서버(acct/inputs)에 기억한다.
 * 전에 이 브라우저(localStorage kk.acct.*)에만 저장한 값이 있고 서버에 없으면 한 번 서버로 옮긴다.
 */
let inputsP: Promise<Record<string, unknown>> | null = null;
const loadInputs = (): Promise<Record<string, unknown>> =>
  (inputsP ??= api<Record<string, unknown>>('acct/inputs').catch((): Record<string, unknown> => ((inputsP = null), {})));
const timers: Record<string, ReturnType<typeof setTimeout>> = {};

export function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(init);
  useEffect(() => {
    let dead = false;
    void loadInputs().then((all) => {
      if (dead) return;
      if (all[key] != null) return setV({ ...init, ...(all[key] as T) });
      try {
        const raw = localStorage.getItem(`kk.acct.${key}`);
        if (!raw) return;
        const old = { ...init, ...(JSON.parse(raw) as T) };
        setV(old);
        api(`acct/inputs/${key}`, { method: 'PUT', body: { value: old } })
          .then(() => {
            all[key] = old;
            localStorage.removeItem(`kk.acct.${key}`);
          })
          .catch(() => {});
      } catch {
        /* 저장소를 못 쓰면 기본값 */
      }
    });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (x: T) => {
    setV(x);
    void loadInputs().then((all) => (all[key] = x));
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => {
      api(`acct/inputs/${key}`, { method: 'PUT', body: { value: x } }).catch((e: Error) => toast(e.message));
    }, 600);
  };
  return [v, set];
}

/** 물류 수익 (server acct/logi) */
export interface LogiAgg {
  orders: number;
  supply: number;
  knownSupply: number;
  cost: number;
  missingSupply: number;
  estimated: number;
}
export interface LogiResp {
  months: ({ ym: string } & Partial<LogiAgg>)[];
  stores: ({ storeId: string; name: string } & LogiAgg)[];
  items: Record<string, { qty: number; supply: number }>;
}
/** 원가를 아는 품목 기준 수익 = 공급가 − 원가 − 수수료 */
export const logiProfit = (a: Partial<LogiAgg> | undefined, rate: number) =>
  a?.knownSupply ? Math.round(a.knownSupply - (a.cost ?? 0) - (a.knownSupply * rate) / 100) : a?.supply ? null : 0;
export const LOGI_FEE0 = { rate: 8, est: null as number | null };

/** 서버 응답 타입 (billing) */
export interface RoyRowLite {
  storeId: string;
  name: string;
  ownerName: string | null;
  sales: number | null;
  royaltyType: 'RATE' | 'FIXED' | 'NONE';
  royaltyValue: number | null;
  amount: number | null;
  bill: { id: string; status: string; amount: number; paid: number } | null;
}
export interface SupRowLite {
  storeId: string;
  name: string;
  type: string;
  orders: number;
  amount: number;
  jetteOrders: number;
  jetteAmount: number;
}
export interface BillLite {
  id: string;
  no: string;
  kind: string;
  storeName: string;
  amount: number;
  status: string;
  issuedAt: string | null;
  items: { name: string; amount: number; taxable: boolean }[];
  payments: { amount: number; paidAt: string }[];
}
