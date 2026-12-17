'use client';

import { useEffect, useState } from 'react';
import { api } from '@the-besir/web/client';
import { PHASE2 } from '@/lib/phase';
import type { SrvContract } from '../contract/doc';
import type { RoyRowLite } from '../acct/shared';

/** 대시보드 계약서 카드 · 로열티 칸 · 챙길 일에 쓰는 회계 · 계약 요약 (화면마다 한 번 받아 둔다) */
export type AcctStats = {
  contracts: { wait: number; done: number; total: number } | null;
  /** 지난달분 로열티: 청구 예정 합계 · 청구서를 낸 곳 수 · 대상 곳 수 */
  royalty: { ym: string; amount: number; issued: number; due: number } | null;
};

let CACHE: AcctStats | null = null;
let P: Promise<AcctStats> | null = null;
const prevYm = () => {
  const d = new Date(Date.now() + 9 * 3600e3);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};

function load(): Promise<AcctStats> {
  P ??= (async () => {
    const ym = prevYm();
    const [C, R] = await Promise.all([
      api<SrvContract[]>('contracts').catch(() => null),
      api<{ due: string; rows: RoyRowLite[] }>(`billing/royalty?period=${ym}`).catch(() => null),
    ]);
    const rows = (R?.rows ?? []).filter((r) => (r.amount ?? 0) > 0);
    CACHE = {
      contracts: C ? { wait: C.filter((c) => c.status === 'SENT').length, done: C.filter((c) => c.status === 'SIGNED').length, total: C.length } : null,
      royalty: R ? { ym, amount: rows.reduce((a, r) => a + (r.amount ?? 0), 0), issued: rows.filter((r) => r.bill).length, due: rows.length } : null,
    };
    return CACHE;
  })();
  return P;
}

/** 지금 받아 둔 값 (챙길 일처럼 화면을 그릴 때 바로 읽는 곳) */
export const acctStats = () => CACHE;

export function useAcctStats() {
  const [s, setS] = useState<AcctStats | null>(CACHE);
  useEffect(() => {
    if (!PHASE2) return;
    let gone = false;
    void load().then((x) => !gone && setS(x));
    return () => {
      gone = true;
    };
  }, []);
  return s;
}
