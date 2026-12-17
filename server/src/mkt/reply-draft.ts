/**
 * AI 답글 초안 (리뷰 · 인스타 · 스레드 댓글). 서버가 Claude 를 직접 부른다(AiService).
 * 여기는 지시문 · 입력 만들기와 응답 다듬기만 둔다 (테스트하기 쉽게 DB 없이).
 */

export type DraftChannel = 'nv' | 'ig' | 'th';

export interface DraftInput {
  ch: DraftChannel;
  /** 예: 안성깍두기 본점 (본사 계정 댓글이면 안성깍두기) */
  storeName: string;
  /** 매장 말투 설정 (마케팅 › 댓글 관리 › 말투) */
  tone: string;
  author: string | null;
  rating: number | null;
  body: string;
  /** 네이버가 붙인 몇 번째 방문 */
  visitCount?: number | null;
  /** 방문 키워드 (데이트 · 가족 · 예약 없이 이용 …) */
  visitTags?: string[];
  /** 같은 매장에 최근 단 답글 (문장이 겹치지 않게) */
  recent?: string[];
}

/** 채널별 길이: 네이버 답글은 15자 이상 500자 이하 */
export const DRAFT_LIMIT: Record<DraftChannel, { min: number; max: number }> = {
  nv: { min: 15, max: 500 },
  ig: { min: 2, max: 300 },
  th: { min: 2, max: 300 },
};

const CH_NAME: Record<DraftChannel, string> = {
  nv: '네이버 플레이스 방문자 리뷰',
  ig: '인스타그램 게시물 댓글',
  th: '스레드 게시물 댓글',
};

export function draftInstructions(ch: DraftChannel) {
  const nv = ch === 'nv';
  return [
    '너는 철판 쭈꾸미 프랜차이즈 "안성깍두기" 매장의 사장님이다. 손님이 남긴 글에 직접 다는 답글을 쓴다.',
    `채널: ${CH_NAME[ch]}.`,
    '지킬 것:',
    '- 주어진 말투 설정을 따른다. 한국어 존댓말.',
    '- 손님 글에 나온 구체적인 내용(메뉴, 동행, 상황)을 한두 가지 짚어서, 복사한 듯한 인사말이 되지 않게 쓴다.',
    '- 최근에 단 답글과 첫 문장 · 표현이 겹치지 않게 쓴다.',
    '- 불만 · 아쉬운 점이 있으면 변명하지 말고 짧게 사과하고, 고치겠다고 말한다. 다만 구체적인 보상 · 할인 · 이벤트 · 메뉴 출시 약속은 하지 않는다.',
    '- 모르는 사실(영업시간 변경, 가격, 재료 원산지 등)은 지어내지 않는다.',
    '- 손님 이름 · 전화번호 등 개인정보를 쓰지 않는다. 손님 닉네임도 부르지 않는다.',
    '- 이모지는 0~2개.',
    nv
      ? '- 길이: 2~4문장, 40~200자. 반드시 15자 이상.'
      : '- 길이: 1~2문장, 80자 이하. 댓글답게 가볍게.',
    '- 답글 본문만 쓴다. 따옴표 · 머리말 · 설명 · 해시태그 없이.',
  ].join('\n');
}

export function draftPromptInput(d: DraftInput) {
  return JSON.stringify({
    매장: d.storeName,
    말투: d.tone,
    별점: d.rating ?? undefined,
    몇번째방문: d.visitCount ?? undefined,
    방문키워드: d.visitTags?.length ? d.visitTags : undefined,
    손님글: d.body,
    최근답글: d.recent?.length ? d.recent : undefined,
  });
}

/** AI 응답 → 답글. 따옴표 · '답글:' 머리말을 벗기고 길이를 맞춘다. 너무 짧으면 null */
export function cleanDraft(text: string, ch: DraftChannel): string | null {
  let s = text.trim();
  s = s.replace(/^(답글|초안|reply)\s*[:：]\s*/i, '');
  s = s.replace(/^["“'‘「『]+|["”'’」』]+$/g, '').trim();
  s = s.replace(/\n{3,}/g, '\n\n');
  const { min, max } = DRAFT_LIMIT[ch];
  if (s.length > max) {
    // 문장 끝에서 자른다
    const cut = s.slice(0, max);
    const end = Math.max(
      cut.lastIndexOf('.'),
      cut.lastIndexOf('!'),
      cut.lastIndexOf('요'),
    );
    s = (end > max * 0.5 ? cut.slice(0, end + 1) : cut).trim();
  }
  return s.length >= min ? s : null;
}
