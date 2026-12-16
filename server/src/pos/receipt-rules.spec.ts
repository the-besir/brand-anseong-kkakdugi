import {
  cardType,
  okposBills,
  summarizeReceipts,
  ticketBucket,
} from './receipt-rules';

describe('영수증 집계', () => {
  it('금액 구간', () => {
    expect(
      [29_999, 30_000, 59_999, 60_000, 99_999, 100_000].map(ticketBucket),
    ).toEqual([0, 1, 1, 2, 2, 3]);
  });

  it('카드 종류는 발급사 이름으로', () => {
    expect(cardType('신한카드 - 법인')).toBe('법인');
    expect(cardType('KB 체크기업카드')).toBe('법인');
    expect(cardType('KB 기업 카드')).toBe('법인');
    expect(cardType('카카오뱅크체크')).toBe('체크');
    expect(cardType('NH농협비씨체크')).toBe('체크');
    expect(cardType('토스페이')).toBe('간편');
    expect(cardType('네이버 Ed2')).toBe('간편');
    expect(cardType('삼성카드')).toBe('신용');
    expect(cardType('코나카드')).toBe('신용');
    expect(cardType('')).toBe('미확인');
    expect(cardType('하나카드', '임의등록')).toBe('미확인');
  });

  it('하루 집계: 반품 · 0원은 빼고, 카드가 없으면 null', () => {
    expect(summarizeReceipts([36_000, -46_000, 0, 121_000, 25_000])).toEqual({
      receipts: 3,
      amount: 182_000,
      buckets: [1, 1, 0, 1],
      cards: null,
    });
    expect(
      summarizeReceipts([10_000], [{ issuer: '삼성카드' }, { issuer: '' }])
        .cards,
    ).toEqual({
      신용: 1,
      체크: 0,
      법인: 0,
      간편: 0,
      미확인: 1,
    });
  });

  it('오케이포스 영수증 줄을 영수증별 금액으로', () => {
    expect(
      okposBills([
        { POS_NO: '01', BILL_NO: '0001', DCM_SALE_AMT: '45000' },
        { POS_NO: '01', BILL_NO: '0001', DCM_SALE_AMT: '5000' },
        { POS_NO: '02', BILL_NO: '0001', DCM_SALE_AMT: '20000' },
        { POS_NO: '01', DCM_SALE_AMT: '999' },
      ]),
    ).toEqual([50_000, 20_000]);
  });
});
