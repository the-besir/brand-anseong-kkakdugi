import {
  cleanProductName,
  cutoffState,
  deliveryDateFor,
  grossUnit,
  linePrice,
} from './order-rules';

describe('order rules', () => {
  it('마감은 한국 시간 기준', () => {
    // 2026-12-14 14:59 KST = 05:59 UTC
    expect(cutoffState(15, new Date('2026-12-14T05:59:00Z')).open).toBe(true);
    expect(cutoffState(15, new Date('2026-12-14T06:00:00Z')).open).toBe(false);
    // 한국 0시 직후는 새 날로 다시 열린다
    const s = cutoffState(15, new Date('2026-12-14T15:01:00Z'));
    expect(s.today).toBe('2026-12-15');
    expect(s.open).toBe(true);
  });

  it('배송일은 다음 날, 일요일이면 월요일', () => {
    expect(deliveryDateFor('2026-12-14')).toBe('2026-12-15'); // 월 → 화
    expect(deliveryDateFor('2026-12-12')).toBe('2026-12-14'); // 토 → 월
  });

  it('제때와 같은 금액 계산', () => {
    // 과세: 240,570 × 1 → 264,627
    expect(
      linePrice({ price: 240570, vatIncluded: false, taxable: true }, 1),
    ).toEqual({
      supply: 240570,
      vat: 24057,
      amount: 264627,
    });
    // 면세 수산물: 67,500 × 20
    expect(
      linePrice({ price: 67500, vatIncluded: false, taxable: false }, 20)
        .amount,
    ).toBe(1350000);
    expect(grossUnit({ price: 4200, vatIncluded: false, taxable: true })).toBe(
      4620,
    );
  });

  it('품목명 정리', () => {
    expect(cleanProductName('(신)주꾸미다대기_순한맛(14KG)_BOX')).toBe(
      '쭈꾸미양념 순한맛(14KG)',
    );
    expect(cleanProductName('■헤드온 왕새우튀김_이츠펀(300g/50g*6미)_PK')).toBe(
      '헤드온 왕새우튀김 이츠펀(300g/50g*6미)',
    );
    expect(cleanProductName('(과세)■쌈무_그래도 (백색/2.8kg)_PK')).toBe(
      '쌈무 그래도 (백색/2.8kg)',
    );
  });
});
