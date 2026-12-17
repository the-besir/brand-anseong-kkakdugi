/** 리뷰 긍정 · 부정 (기존 본사앱 rvSent 와 같은 표현 사전 방식). 별점 3점 이하면 부정 */

export const POS_WORDS = [
  '맛있',
  '맛나',
  '친절',
  '깔끔',
  '깨끗',
  '최고',
  '추천',
  '재방문',
  '또 올',
  '또올',
  '또 가',
  '만족',
  '푸짐',
  '감사',
  '좋아',
  '좋았',
  '좋네',
  '굿',
  '존맛',
  '불향',
  '부드럽',
  '신선',
  '쫄깃',
];
export const NEG_WORDS = [
  '별로',
  '불친절',
  '실망',
  '비싸',
  '짜',
  '싱거',
  '느리',
  '늦게',
  '오래 걸',
  '더럽',
  '불결',
  '냄새',
  '머리카락',
  '이물',
  '최악',
  '아쉽',
  '아쉬웠',
  '불편',
  '식었',
  '차갑',
  '질기',
  '딱딱',
  '다신',
  '다시는',
  '비추',
];

export type Sentiment = 'pos' | 'neg' | 'neu';

export function sentiment(
  body: string,
  rating?: number | null,
): { s: Sentiment; pos: string[]; neg: string[] } {
  const t = body.replace(/\s+/g, ' ');
  // "안 짜고" 처럼 앞에 '안'이 붙은 부정 표현은 빼고 센다
  const neg = NEG_WORDS.filter((w) => {
    const i = t.indexOf(w);
    return i >= 0 && !/안\s?$/.test(t.slice(Math.max(0, i - 2), i));
  });
  const pos = POS_WORDS.filter((w) => t.includes(w));
  if ((rating != null && rating <= 3) || neg.length > pos.length)
    return { s: 'neg', pos, neg };
  if (pos.length) return { s: 'pos', pos, neg };
  return { s: 'neu', pos, neg };
}

/**
 * 리뷰 감성: AI 분류(Review.aiSent)가 있으면 그걸 쓰고, 없으면 표현 사전으로.
 * '아쉬움'(mix: 만족 속 작은 불만)은 부정으로 세지 않고 중립으로 둔다 (화면은 따로 '아쉬움'으로 보여 줌)
 */
export function reviewSentiment(r: {
  body: string;
  rating: number | null;
  aiSent?: string | null;
}): { s: Sentiment; pos: string[]; neg: string[] } {
  const k = sentiment(r.body, r.rating);
  if (r.aiSent === 'pos' || r.aiSent === 'neg') return { ...k, s: r.aiSent };
  if (r.aiSent === 'mix' || r.aiSent === 'neu') return { ...k, s: 'neu' };
  return k;
}
