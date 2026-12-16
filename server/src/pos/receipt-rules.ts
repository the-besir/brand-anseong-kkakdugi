/**
 * POS 영수증 집계 규칙 (기존 본사앱 고객 분석 CU_B · CU_C 와 같은 구간 · 종류).
 * 수집기는 영수증 금액과 카드 발급사 이름만 넘긴다. 카드번호는 받지 않는다.
 */

/** 영수증 금액 구간: 3만 미만 · 3~6만 · 6~10만 · 10만 이상 */
export const TICKET_BUCKETS = ['~3만', '3~6만', '6~10만', '10만+'] as const;

export function ticketBucket(amount: number): number {
  if (amount < 30_000) return 0;
  if (amount < 60_000) return 1;
  if (amount < 100_000) return 2;
  return 3;
}

export const CARD_TYPES = ['신용', '체크', '법인', '간편', '미확인'] as const;
export type CardType = (typeof CARD_TYPES)[number];

/**
 * 카드 발급사 이름으로 종류를 나눈다 (키움포스 신용카드 승인 내역).
 * 예) '신한카드 - 법인', 'KB 기업 카드' → 법인 · '카카오뱅크체크', 'NH체크카드' → 체크 · '토스페이', '네이버 Ed2' → 간편
 * 발급사가 비었거나 손으로 넣은 승인(임의등록)은 미확인.
 */
export function cardType(issuer: string, flag = ''): CardType {
  const s = (issuer ?? '').trim();
  if (!s || /임의/.test(flag)) return '미확인';
  if (/법인|기업/.test(s)) return '법인';
  if (/체크/.test(s)) return '체크';
  if (/페이|pay|네이버|토스|payco|ed2|zero/i.test(s)) return '간편';
  return '신용';
}

export interface ReceiptSummary {
  receipts: number;
  amount: number;
  buckets: number[];
  cards: Record<CardType, number> | null;
}

/**
 * 하루치 영수증 금액 · 카드 승인으로 집계. 0원 이하(반품 · 취소)는 뺀다.
 * cards 가 없으면(오케이포스: 영수증 화면에 결제 수단이 없음) null.
 */
export function summarizeReceipts(
  amounts: number[],
  cards?: { issuer: string; flag?: string }[] | null,
): ReceiptSummary {
  const ok = amounts
    .map((a) => Math.round(Number(a) || 0))
    .filter((a) => a > 0);
  const buckets = TICKET_BUCKETS.map(() => 0);
  for (const a of ok) buckets[ticketBucket(a)]++;
  let c: Record<CardType, number> | null = null;
  if (cards) {
    c = Object.fromEntries(CARD_TYPES.map((k) => [k, 0])) as Record<
      CardType,
      number
    >;
    for (const x of cards) c[cardType(x.issuer, x.flag)]++;
  }
  return {
    receipts: ok.length,
    amount: ok.reduce((s, a) => s + a, 0),
    buckets,
    cards: c,
  };
}

/** 오케이포스 영수증별 상세(bill010) 줄 → 영수증별 금액 (포스 번호 + 영수증 번호로 묶음) */
export function okposBills(
  rows: { POS_NO?: string; BILL_NO?: string; DCM_SALE_AMT?: string | number }[],
): number[] {
  const by = new Map<string, number>();
  for (const r of rows) {
    if (!r.BILL_NO) continue;
    const k = `${r.POS_NO ?? ''}:${r.BILL_NO}`;
    by.set(k, (by.get(k) ?? 0) + (Number(r.DCM_SALE_AMT) || 0));
  }
  return [...by.values()];
}
