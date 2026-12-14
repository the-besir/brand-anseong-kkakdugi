import {
  billNoPrefix,
  dueDate,
  effectiveStatus,
  paidStatus,
  royaltyAmount,
  splitVat,
} from './billing-rules';

describe('billing rules', () => {
  it('로열티: 매출 × 2.2%, 천 원 단위', () => {
    // 3,154만 원 × 2.2% = 693,880 → 694,000
    expect(royaltyAmount(31_540_000, 'RATE', 2.2)).toBe(694_000);
    expect(royaltyAmount(null, 'RATE', 2.2)).toBeNull();
    expect(royaltyAmount(10_000_000, 'FIXED', 500_000)).toBe(500_000);
    expect(royaltyAmount(10_000_000, 'NONE', null)).toBeNull();
  });

  it('납부 기한: 다음 달 N일, 지났으면 7일 뒤', () => {
    expect(dueDate('2026-11', 5, '2026-12-01')).toBe('2026-12-05');
    expect(dueDate('2026-12', 10, '2026-12-14')).toBe('2027-01-10');
    expect(dueDate('2026-10', 5, '2026-12-14')).toBe('2026-12-21');
  });

  it('청구번호 · 연체 · 입금 상태', () => {
    expect(billNoPrefix('ROYALTY', '2026-12-14')).toBe('R2612-');
    expect(effectiveStatus('ISSUED', '2026-12-05', '2026-12-14')).toBe(
      'OVERDUE',
    );
    expect(effectiveStatus('PAID', '2026-12-05', '2026-12-14')).toBe('PAID');
    expect(paidStatus(694_000, 694_000)).toBe('PAID');
    expect(paidStatus(694_000, 300_000)).toBe('PARTIAL');
  });

  it('부가세 나누기', () => {
    expect(splitVat(694_000)).toEqual({ supply: 630_909, vat: 63_091 });
  });
});
