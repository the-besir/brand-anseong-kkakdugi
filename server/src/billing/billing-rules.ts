import type { BillingKind, BillingStatus } from '@prisma/client';
import { addDays } from '../orders/order-rules';

/** 기존 본사앱 회계 기본값 (현행 가맹계약서 기준) */
export const ACCT_DEFAULTS = {
  royaltyDueDay: 5,
  supplyDueDay: 10,
  openFees: { join: 22_000_000, edu: 3_300_000, deposit: 2_000_000 },
};

export const KIND_PREFIX: Record<BillingKind, string> = {
  ROYALTY: 'R',
  SUPPLY: 'L',
  OPEN: 'O',
  ETC: 'E',
};
export const KIND_KO: Record<BillingKind, string> = {
  ROYALTY: '로열티',
  SUPPLY: '물류비',
  OPEN: '가맹점 오픈비',
  ETC: '기타',
};

/**
 * 로열티: 정률은 월 매출(부가세 포함) × 요율, 천 원 단위 반올림(기존 본사앱과 같음).
 * 정액은 계약 금액 그대로. 매출이 없으면 null(청구 안 함).
 */
export function royaltyAmount(
  sales: number | null,
  type: 'RATE' | 'FIXED' | 'NONE',
  value: number | null,
): number | null {
  if (type === 'NONE' || value == null) return null;
  if (type === 'FIXED') return Math.round(value);
  if (sales == null) return null;
  return Math.round((sales * value) / 100 / 1000) * 1000;
}

/** 납부 기한: 기간 다음 달 N일(28일까지). 이미 지났으면 오늘부터 7일 뒤 */
export function dueDate(period: string, day: number, today: string) {
  const [y, m] = period.split('-').map(Number);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const d = `${next}-${String(Math.min(28, Math.max(1, day))).padStart(2, '0')}`;
  return d < today ? addDays(today, 7) : d;
}

/** 청구번호: 종류 글자 + 발행 연월(YYMM) - 일련번호. 예: R2612-001 */
export const billNoPrefix = (kind: BillingKind, issuedYmd: string) =>
  `${KIND_PREFIX[kind]}${issuedYmd.slice(2, 4)}${issuedYmd.slice(5, 7)}-`;

/** 연체는 저장하지 않고 기한으로 계산한다 */
export function effectiveStatus(
  status: BillingStatus,
  dueYmd: string | null,
  today: string,
): BillingStatus {
  return (status === 'ISSUED' || status === 'PARTIAL') &&
    dueYmd &&
    dueYmd < today
    ? 'OVERDUE'
    : status;
}

/** 부가세 포함 금액 → 공급가액 · 세액 (세금계산서용) */
export function splitVat(total: number) {
  const supply = Math.round(total / 1.1);
  return { supply, vat: total - supply };
}

/** 입금 합계로 상태: 다 받으면 PAID, 일부면 PARTIAL, 없으면 ISSUED */
export function paidStatus(amount: number, paid: number): BillingStatus {
  if (paid <= 0) return 'ISSUED';
  return paid >= amount ? 'PAID' : 'PARTIAL';
}
