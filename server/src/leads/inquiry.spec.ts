import { InquiryLimiter, inquiryToLead, validPhone } from './inquiry';

describe('홈페이지 창업 문의', () => {
  it('연락처 확인', () => {
    expect(validPhone('010-1234-5678')).toBe(true);
    expect(validPhone('02-123-4567')).toBe(true);
    expect(validPhone('1234')).toBe(false);
    expect(validPhone('8210-1234-5678')).toBe(false);
  });

  it('신청서 → 리드: 칸 없는 값은 메모로, 모르는 유입 경로는 홈페이지', () => {
    const v = inquiryToLead({
      name: '  홍길동 ',
      phone: '010-1234-5678',
      region: '하남  미사',
      type: '신규 창업',
      store: '미보유',
      budget: '1억~1.5억',
      email: 'a@b.kr',
      message: '  가맹비가 궁금해요 ',
      source: '네이버',
    });
    expect(v).toEqual({
      name: '홍길동',
      phone: '010-1234-5678',
      region: '하남 미사',
      budget: '1억~1.5억',
      source: '홈페이지',
      memo: '창업 형태: 신규 창업\n점포: 미보유\n이메일: a@b.kr',
      message: '가맹비가 궁금해요',
    });
    expect(
      inquiryToLead({ name: 'a', phone: '010', source: '리틀리' }),
    ).toMatchObject({
      source: '리틀리',
      region: null,
      memo: null,
      message: null,
    });
  });

  it('같은 곳 10분에 5건, 같은 번호는 10분 안에 한 번', () => {
    const l = new InquiryLimiter(5, 600_000);
    for (let i = 0; i < 5; i++) expect(l.allowIp('1.1.1.1', i)).toBe(true);
    expect(l.allowIp('1.1.1.1', 10)).toBe(false);
    expect(l.allowIp('2.2.2.2', 10)).toBe(true);
    expect(l.allowIp('1.1.1.1', 600_001)).toBe(true);
    expect(l.seenPhone('p', 0)).toBe(false);
    expect(l.seenPhone('p', 1000)).toBe(true);
    expect(l.seenPhone('p', 600_001)).toBe(false);
  });
});
