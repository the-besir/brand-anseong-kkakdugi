/**
 * AI 사용량 → API 요금 환산 (순수 함수).
 *
 * 맥미니 Claude Code 는 일마다 'API 로 했다면 얼마'(total_cost_usd)를 알려 준다. 그 값이 있으면 그대로 쓰고,
 * 없는 기록(예전 기록 · 서버가 직접 부른 것)은 아래 단가로 추정한다.
 * 단가: Anthropic 공식 가격(100만 토큰당 달러, 2026-11 기준). 캐시 쓰기는 입력의 1.25배.
 */
export interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

const PRICES: [RegExp, Price][] = [
  [/fable-5-2|mythos-5-2/, { input: 8, output: 40, cacheRead: 0.2 }],
  [/fable|mythos/, { input: 10, output: 50, cacheRead: 1 }],
  [/opus-5-5/, { input: 4, output: 20, cacheRead: 0.2 }],
  [/opus/, { input: 5, output: 25, cacheRead: 0.5 }],
  [/sonnet-5-5/, { input: 2, output: 10, cacheRead: 0.1 }],
  [/sonnet-5/, { input: 2, output: 10, cacheRead: 0.2 }],
  [/sonnet/, { input: 3, output: 15, cacheRead: 0.3 }],
  [/haiku-5-5/, { input: 0.1, output: 0.5, cacheRead: 0.01 }],
  [/haiku/, { input: 1, output: 5, cacheRead: 0.1 }],
];
/** 모델을 모르면 지금 기본 모델(Opus 5.5) 값 */
const DEFAULT = PRICES[2][1];

export function priceOf(model: string | null | undefined): Price {
  const m = (model ?? '').toLowerCase();
  return PRICES.find(([re]) => re.test(m))?.[1] ?? DEFAULT;
}

export interface UsageRow {
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  cacheTokens: number;
  cacheWriteTokens: number;
  costUsd: number | null;
}

/** 한 건의 API 요금(달러). estimated 는 단가로 추정했는지 */
export function costOf(r: UsageRow): { usd: number; estimated: boolean } {
  if (r.costUsd != null && r.costUsd >= 0)
    return { usd: r.costUsd, estimated: false };
  const p = priceOf(r.model);
  const usd =
    (r.inputTokens * p.input +
      r.outputTokens * p.output +
      r.cacheTokens * p.cacheRead +
      r.cacheWriteTokens * p.input * 1.25) /
    1_000_000;
  return { usd, estimated: true };
}

/** 이번 달 지금까지 쓴 것으로 한 달 전체를 어림한다 (오늘까지 지난 날 비율) */
export function monthProjection(soFar: number, ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d > 0 ? (soFar / d) * days : soFar;
}

/** 맥미니 작업자가 구독 한도로 실패를 알렸는지 (작업자 문구: '구독 사용 한도에 걸렸어요') */
export const isLimitError = (msg: string) =>
  /사용 한도|usage limit|limit reached|hit your limit|rate.?limit/i.test(msg);
