import { formatBizNo, validBizNo } from './biz';

describe('사업자등록번호', () => {
  it('검증 규칙', () => {
    expect(validBizNo('644-86-01384')).toBe(true); // 본사 (푸름에프엔비)
    expect(validBizNo('644-86-01385')).toBe(false);
    expect(validBizNo('123-45-678')).toBe(false);
  });
  it('형식', () => {
    expect(formatBizNo('6448601384')).toBe('644-86-01384');
  });
});
