import { snapshot, topMenus, type MetricRow } from './insights';

const row = (
  key: string,
  date: string,
  metrics: Record<string, unknown>,
): MetricRow => ({
  accountId: key.startsWith('a') ? key : null,
  storeId: key.startsWith('s') ? key : null,
  date,
  metrics,
});
const byStore = (r: MetricRow) => r.storeId;

describe('SNS · 플레이스 숫자 합계', () => {
  it('매장마다 최신 값을 더하고, 7일 전 값과 비교한다', () => {
    const rows = [
      row('s1', '2026-12-08', { visitorReviews: 100 }),
      row('s1', '2026-12-16', { visitorReviews: 110 }),
      row('s2', '2026-12-09', { visitorReviews: 50 }),
      row('s2', '2026-12-15', { visitorReviews: 53 }),
    ];
    expect(snapshot(rows, 'visitorReviews', byStore, '2026-12-16')).toEqual({
      value: 163,
      d7: 13,
      n: 2,
    });
  });
  it('7일 전 값이 없으면 증가는 null', () => {
    const rows = [row('s1', '2026-12-15', { visitorReviews: 10 })];
    expect(snapshot(rows, 'visitorReviews', byStore, '2026-12-16')).toEqual({
      value: 10,
      d7: null,
      n: 1,
    });
  });
  it('값이 없거나 키에서 빠진 줄은 무시하고, 하나도 없으면 null', () => {
    const rows = [
      row('s1', '2026-12-15', { followers: 10 }),
      row('a1', '2026-12-15', { visitorReviews: 3 }),
    ];
    expect(snapshot(rows, 'visitorReviews', byStore, '2026-12-16')).toBeNull();
  });
});

describe('메뉴 TOP', () => {
  const items = [
    { id: 'm1', name: '쭈꾸미 2인', group: '메인(쭈꾸미)' },
    { id: 'm2', name: '볶음밥', group: '볶음밥' },
    { id: 'm3', name: '배달료', group: '배달료' },
  ];
  it('매장 · 채널을 합쳐 수량 순으로, 메뉴가 아닌 것은 뺀다', () => {
    const r = topMenus(
      [
        { menuId: 'm1', qty: 3, amount: 90000 },
        { menuId: 'm1', qty: 2, amount: 60000 },
        { menuId: 'm2', qty: 8, amount: 24000 },
        { menuId: 'm3', qty: 99, amount: 99000 },
      ],
      items,
    );
    expect(r.map((x) => [x.name, x.qty])).toEqual([
      ['볶음밥', 8],
      ['쭈꾸미 2인', 5],
    ]);
    expect(r[1].share).toBeCloseTo(150000 / 174000);
  });
});
