/**
 * AI 실행 계약 (2차 기능. 1차에서는 정의만 쓴다).
 *
 * 루틴·화면은 AiRequest 를 만들어 server 의 AiService 에 넘기고,
 * AiService 가 브랜드 Claude Console 인증(API 키)으로 Claude API 를 직접 부른다.
 */
export type AiTask =
  | 'review.reply-draft'
  | 'comment.reply-draft'
  | 'briefing.summary'
  | 'report.summary'
  | 'post.caption'
  | 'chat';

export interface AiRequest {
  task: AiTask;
  /** 시스템 지시. 브랜드 말투(reply.tone) 등 */
  instructions?: string;
  /** 입력 본문(리뷰 원문, 집계 숫자 등). 구조화 데이터는 JSON 문자열로 넣는다 */
  input: string;
  /** 출력 상한(토큰) */
  maxOutputTokens?: number;
  /** 사용량 기록용 */
  refType?: string;
  refId?: string;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
}

export interface AiResult {
  text: string;
  model?: string;
  usage?: AiUsage;
}

/**
 * AI 비서 대화 한 번(기존 본사앱 inbox 항목). 말 한 줄과 깍두기의 대답이 한 쌍이다.
 * RUNNING 답 쓰는 중 · REVIEW 바꾸는 일이라 '실행'을 기다림 · DONE 끝 · FAILED 실패
 */
export type ChatStatus = 'RUNNING' | 'REVIEW' | 'DONE' | 'FAILED';

/** 승인 대기 일. 대화가 만들고 본사가 '실행'을 눌러야 한다 */
export type ChatAction =
  | {
      kind: 'order';
      title: string;
      storeId: string;
      storeName: string;
      items: { productId: string; name: string; qty: number }[];
      memo?: string;
    }
  | {
      kind: 'calendar';
      title: string;
      start: string; // YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm (한국 시간)
      end?: string;
      allDay?: boolean;
      location?: string;
    };

export interface ChatSource {
  title: string;
  url: string;
}

export interface ChatItem {
  id: string;
  text: string;
  status: ChatStatus;
  answer: string | null;
  action: ChatAction | null;
  /** 화면 열기 링크 (예: /sales?tab=daily) */
  link: string | null;
  sources: ChatSource[];
  createdAt: string;
  doneAt: string | null;
}
