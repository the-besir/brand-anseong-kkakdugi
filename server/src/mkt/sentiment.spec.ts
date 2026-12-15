import { sentiment } from './sentiment';

describe('리뷰 긍정 · 부정', () => {
  it('긍정 표현', () =>
    expect(sentiment('쭈꾸미 너무 맛있고 친절해요').s).toBe('pos'));
  it('부정 표현이 더 많으면 부정', () =>
    expect(sentiment('너무 짜고 불친절했어요').s).toBe('neg'));
  it("'안 짜고'는 부정으로 세지 않는다", () =>
    expect(sentiment('안 짜고 맛있어요').s).toBe('pos'));
  it('별점 3점 이하는 부정', () =>
    expect(sentiment('맛있어요', 2).s).toBe('neg'));
  it('표현이 없으면 중립', () =>
    expect(sentiment('잘 먹었습니다').s).toBe('neu'));
});
