import { aggregate, type LogiOrder } from './logi-profit';

const o = (supply: number, items: LogiOrder['items']): LogiOrder => ({
  storeId: 's1',
  ym: '2026-12',
  supply,
  items,
});

describe('물류 수익', () => {
  const costs: Record<string, number> = { a: 700 };
  const costOf = (id: string | null) => (id ? (costs[id] ?? null) : null);

  it('원가를 아는 품목만 수익 계산에 넣고 나머지는 미입력으로 뺀다', () => {
    const m = aggregate(
      [
        o(3000, [
          { productId: 'a', qty: 2, amount: 2000, price: 1000 },
          { productId: 'b', qty: 1, amount: 1000, price: 1000 },
        ]),
      ],
      () => 'k',
      costOf,
      null,
    ).get('k')!;
    expect(m).toMatchObject({
      orders: 1,
      supply: 3000,
      knownSupply: 2000,
      cost: 1400,
      missingSupply: 1000,
    });
  });

  it('추정 비율이 있으면 판매단가 × 비율을 원가로 본다', () => {
    const m = aggregate(
      [o(1000, [{ productId: 'b', qty: 2, amount: 1000, price: 500 }])],
      () => 'k',
      costOf,
      75,
    ).get('k')!;
    expect(m.cost).toBe(750);
    expect(m.missingSupply).toBe(0);
    expect(m.estimated).toBe(1);
  });

  it('공급가는 품목 금액 비율로 나눈다 (부가세 포함 금액이어도)', () => {
    const m = aggregate(
      [o(1000, [{ productId: 'a', qty: 1, amount: 1100, price: 1100 }])],
      () => 'k',
      costOf,
      null,
    ).get('k')!;
    expect(m.knownSupply).toBe(1000);
  });

  it('품목이 없는 주문은 전부 미입력', () => {
    const m = aggregate([o(5000, [])], () => 'k', costOf, null).get('k')!;
    expect(m.missingSupply).toBe(5000);
  });
});
