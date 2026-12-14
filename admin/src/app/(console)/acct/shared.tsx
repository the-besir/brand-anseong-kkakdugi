'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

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
 * 서버 저장 API 가 아직 없는 입력값(시뮬레이션 · 점주 손익 입력)을 이 브라우저에만 기억한다.
 * 저장소가 막혀 있어도 화면은 기본값으로 동작한다.
 */
export function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(init);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`kk.acct.${key}`);
      if (raw) setV({ ...init, ...(JSON.parse(raw) as T) });
    } catch {
      /* 저장소를 못 쓰면 기본값 */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (x: T) => {
    setV(x);
    try {
      localStorage.setItem(`kk.acct.${key}`, JSON.stringify(x));
    } catch {
      /* 무시 */
    }
  };
  return [v, set];
}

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
