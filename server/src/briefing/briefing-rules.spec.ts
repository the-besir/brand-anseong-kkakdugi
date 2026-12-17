import {
  addDays,
  dayLabel,
  evening,
  morning,
  pct,
  weekly,
  won,
} from './briefing-rules';

describe('briefing-rules', () => {
  it('금액 · 비율 · 날짜', () => {
    expect(won(16_440_000)).toBe('1,644만 원');
    expect(won(123_000_000)).toBe('1억 2,300만 원');
    expect(won(8_000)).toBe('8천 원');
    expect(pct(110, 100)).toBe('+10%');
    expect(pct(97, 100)).toBe('-3%');
    expect(pct(100.2, 100)).toBe('비슷');
    expect(pct(5, 0)).toBeNull();
    expect(dayLabel('2026-12-17')).toBe('12월 17일(목)');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
  });

  it('아침 브리핑: 어제 합계 · 지난주 대비 · 1위 · 최하 · 리뷰', () => {
    const p = morning({
      today: '2026-12-17',
      sales: [
        { store: '본점', total: 3_000_000 },
        { store: '오창점', total: 1_200_000 },
      ],
      lastWeek: [
        { store: '본점', total: 2_800_000 },
        { store: '오창점', total: 1_400_000 },
      ],
      reviews: { n: 5, neg: 1 },
      todo: 3,
      approvals: 2,
    });
    expect(p.title).toBe('오늘의 브리핑 · 12월 17일(목)');
    expect(p.body).toBe(
      [
        '매출: 어제 2개 매장 420만 원 (지난주 같은 요일 비슷)',
        '1위 본점 300만 원 · 최하 오창점 120만 원',
        '리뷰: 어제 5건(부정 1건) · 답글 안 단 리뷰 3건',
        '승인 대기 2건',
      ].join('\n'),
    );
  });

  it('아침 브리핑: 매출이 없으면 그렇다고 말한다', () => {
    const p = morning({
      today: '2026-12-17',
      sales: [],
      lastWeek: [],
      reviews: { n: 0, neg: 0 },
      todo: 0,
      approvals: 0,
      deliveries: ['본점'],
    });
    expect(p.body).toBe(
      '매출: 어제 확정 매출이 아직 안 들어왔어요\n리뷰: 어제 새 리뷰 없음\n오늘 배송: 본점',
    );
  });

  it('마감 리포트: 실시간 기준 시각 · 지난주 같은 요일 대비 %', () => {
    const p = evening({
      today: '2026-12-17',
      live: [{ store: '본점', total: 2_000_000, orders: 80 }],
      asOf: '20:55',
      lastWeek: [
        { store: '본점', total: 2_500_000 },
        { store: '없는점', total: 9_000_000 },
      ],
      reviews: { n: 1, neg: 0 },
      approvals: 0,
    });
    expect(p.body).toBe(
      [
        '매출: 오늘 20:55 기준 1개 매장 200만 원 · 주문 80건',
        '지난주 같은 요일 하루 250만 원의 80%',
        '리뷰: 오늘 1건',
      ].join('\n'),
    );
  });

  it('주간 리포트: 그 전 주 대비 · 오르내린 매장', () => {
    const p = weekly({
      from: '2026-12-07',
      to: '2026-12-13',
      cur: [
        { store: '본점', total: 21_000_000 },
        { store: '오창점', total: 7_000_000 },
      ],
      prev: [
        { store: '본점', total: 17_500_000 },
        { store: '오창점', total: 10_000_000 },
      ],
      days: 7,
      reviews: { n: 12, neg: 2 },
    });
    expect(p.title).toBe('주간 리포트 · 12월 7일~13일');
    expect(p.body).toBe(
      [
        '매출: 지난주 2,800만 원 (그 전 주 +2%) · 하루 평균 400만 원',
        '1위 본점 2,100만 원 · 최하 오창점 700만 원',
        '떨어진 매장: 오창점 -30%',
        '오른 매장: 본점 +20%',
        '리뷰: 지난주 12건(부정 2건)',
      ].join('\n'),
    );
    expect(
      weekly({
        ...p,
        from: '2026-11-30',
        to: '2026-12-06',
        cur: [],
        prev: [],
        days: 0,
        reviews: { n: 0, neg: 0 },
      }).title,
    ).toBe('주간 리포트 · 11월 30일~12월 6일');
  });
});
