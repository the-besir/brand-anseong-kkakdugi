import { costOf, isLimitError, monthProjection, priceOf } from './ai-usage';

const row = {
  model: 'claude-opus-5-5',
  inputTokens: 1_000_000,
  outputTokens: 100_000,
  cacheTokens: 1_000_000,
  cacheWriteTokens: 0,
  costUsd: null,
};

describe('ai-usage', () => {
  it('맥미니가 알려 준 요금이 있으면 그대로', () => {
    expect(costOf({ ...row, costUsd: 0.42 })).toEqual({
      usd: 0.42,
      estimated: false,
    });
  });

  it('없으면 모델 단가로 추정 (Opus 5.5: 입력 4 · 출력 20 · 캐시 읽기 0.2)', () => {
    const c = costOf(row);
    expect(c.estimated).toBe(true);
    expect(c.usd).toBeCloseTo(4 + 2 + 0.2);
  });

  it('캐시 쓰기는 입력 단가의 1.25배', () => {
    const c = costOf({
      ...row,
      model: 'claude-sonnet-5-5',
      inputTokens: 0,
      outputTokens: 0,
      cacheTokens: 0,
      cacheWriteTokens: 1_000_000,
    });
    expect(c.usd).toBeCloseTo(2.5);
  });

  it('모르는 모델은 Opus 5.5 단가', () => {
    expect(priceOf(null).input).toBe(4);
    expect(priceOf('claude-haiku-5-5').output).toBe(0.5);
  });

  it('한 달 어림: 17일까지 17달러면 31일 달은 31달러', () => {
    expect(monthProjection(17, '2026-12-17')).toBeCloseTo(31);
  });

  it('구독 한도 실패 알아보기', () => {
    expect(isLimitError('구독 사용 한도에 걸렸어요. (hit your limit)')).toBe(
      true,
    );
    expect(isLimitError('타임아웃')).toBe(false);
  });
});
