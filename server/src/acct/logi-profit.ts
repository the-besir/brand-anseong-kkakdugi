/** 물류 수익 계산 (기존 본사앱 acctLogiProf). 원가 = 수량 × 매입단가, 수익 = 공급가 − 원가 − 수수료 */

export interface LogiOrder {
  storeId: string;
  ym: string;
  supply: number; // 주문 공급가(부가세 제외)
  items: {
    productId: string | null;
    qty: number;
    amount: number;
    price: number;
  }[];
}
export interface CostOf {
  /** 매입단가(1개, 부가세 제외). 모르면 null */
  (productId: string | null): number | null;
}
export interface LogiAgg {
  orders: number;
  supply: number;
  /** 원가를 아는(또는 추정한) 품목의 공급가 */
  knownSupply: number;
  cost: number;
  /** 원가를 몰라 수익 계산에서 뺀 공급가 */
  missingSupply: number;
  estimated: number; // 추정 원가로 계산한 품목 수
}

const empty = (): LogiAgg => ({
  orders: 0,
  supply: 0,
  knownSupply: 0,
  cost: 0,
  missingSupply: 0,
  estimated: 0,
});

/**
 * 주문 공급가를 품목 금액 비율대로 나눠 품목마다 원가와 맞춘다.
 * estPct 가 있으면 매입단가를 모르는 품목은 판매단가 × estPct% 를 원가로 본다.
 */
export function addOrder(
  agg: LogiAgg,
  o: LogiOrder,
  costOf: CostOf,
  estPct: number | null,
) {
  agg.orders += 1;
  agg.supply += o.supply;
  const sumAmt = o.items.reduce((s, i) => s + i.amount, 0);
  for (const it of o.items) {
    const share = sumAmt ? Math.round((o.supply * it.amount) / sumAmt) : 0;
    let unit = costOf(it.productId);
    if (unit == null && estPct) {
      unit = Math.round((it.price * estPct) / 100);
      agg.estimated += 1;
    }
    if (unit == null) agg.missingSupply += share;
    else {
      agg.knownSupply += share;
      agg.cost += unit * it.qty;
    }
  }
  // 품목이 없는 주문(제때 합계만 있는 기록)은 원가를 모른다
  if (!o.items.length) agg.missingSupply += o.supply;
  return agg;
}

export function aggregate(
  orders: LogiOrder[],
  key: (o: LogiOrder) => string,
  costOf: CostOf,
  estPct: number | null,
) {
  const out = new Map<string, LogiAgg>();
  for (const o of orders) {
    const k = key(o);
    out.set(k, addOrder(out.get(k) ?? empty(), o, costOf, estPct));
  }
  return out;
}
