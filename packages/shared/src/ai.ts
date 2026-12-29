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
  | 'post.draft'
  | 'review.analysis'
  | 'chat';

export interface AiRequest {
  task: AiTask;
  /** 시스템 지시. 브랜드 말투(reply.tone) 등 */
  instructions?: string;
  /** 입력 본문(리뷰 원문, 집계 숫자 등). 구조화 데이터는 JSON 문자열로 넣는다 */
  input: string;
  /** 같이 볼 사진 (파일 저장소 공개 칸의 key). 맥미니 AI 는 첨부로, API 는 그림 블록으로 넘긴다 */
  images?: { key: string; mime: string; name?: string }[];
  /** 출력 상한(토큰) */
  maxOutputTokens?: number;
  /** 사용량 기록용 */
  refType?: string;
  refId?: string;
  /** 누가 시켰는지 (사용량 사람별). 자동 · 루틴이면 비움 */
  userId?: string;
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

/** 깍두기 상담 주제 (기존 본사앱 CS_TOPICS · CS_EX · 안내문 그대로) */
export const CONSULT_TOPICS = [
  {
    key: '일반',
    icon: '💬',
    title: '무엇이든 물어보세요',
    desc: '운영 · 마케팅 · 가맹 관리 고민을 글로 물어보세요.\n사진이나 PDF를 함께 올려도 돼요.',
    ex: [
      '가맹점 모집 광고 문구 아이디어 3개 줘',
      '가맹점주 만족도를 높이는 본사 지원 방법은?',
      '쭈꾸미 원가가 오를 때 가맹점 공급가 조정은 어떻게 해?',
    ],
  },
  {
    key: '특허·상표',
    icon: '™️',
    title: '특허 · 상표 상담',
    desc: '상표 출원 시기, 유사 상호 대응, 메뉴 · 레시피 보호까지.\n간판이나 로고 사진을 올리면 함께 봐 드려요.',
    ex: [
      '서브브랜드 상표 출원은 언제, 어떤 분류로 해야 해?',
      '비슷한 상호를 쓰는 가게가 있을 때 대응 순서',
      '메뉴 이름이나 레시피도 특허·상표로 보호할 수 있어?',
    ],
  },
  {
    key: '법적 이슈',
    icon: '⚖️',
    title: '가맹사업 법률 상담',
    desc: '가맹사업법, 정보공개서, 필수품목, 광고비 동의 등\n본사가 지켜야 할 기준을 근거와 함께 알려드려요.',
    ex: [
      '필수품목을 지정할 때 지켜야 할 기준은?',
      '정보공개서 변경등록은 언제까지 해야 해?',
      '가맹점 광고·판촉비를 걷을 때 필요한 동의 절차',
    ],
  },
  {
    key: '가맹점 분쟁',
    icon: '🤝',
    title: '가맹점 분쟁 상담',
    desc: '로열티 미납, 영업지역, 계약 해지 · 갱신 같은 분쟁을\n절차와 리스크 중심으로 정리해 드려요.',
    ex: [
      '로열티를 3개월째 안 내는 가맹점, 어떻게 대응해?',
      '근처 출점 때문에 영업지역 침해라고 항의하면?',
      '계약 갱신을 거절하려면 어떤 사유와 절차가 필요해?',
    ],
  },
  {
    key: '서브브랜드',
    icon: '🌱',
    title: '서브브랜드 자문',
    desc: '법인 구조, 상표 확보, 정보공개서, 기존 점주 전환까지\n런칭 순서대로 짚어 드려요.',
    ex: [
      '서브브랜드로 가맹사업을 시작할 때 체크리스트',
      '기존 가맹점주에게 서브브랜드 전환을 제안할 때 주의점',
      '서브브랜드를 같은 법인으로 할지 별도 법인으로 할지',
    ],
  },
  {
    key: '계약서 검토',
    icon: '📄',
    title: '계약서 검토',
    desc: '📎로 계약서 PDF나 사진을 올리면\n조항별 위험도(상 · 중 · 하)와 수정 문구를 표로 정리해 드려요.',
    ex: [
      '📎 가맹계약서 올리고 위험 조항 찾기',
      '📎 계약서 올리고 표준가맹계약서와 다른 부분 찾기',
      '가맹계약서에 꼭 들어가야 하는 필수 조항은?',
    ],
  },
  {
    key: '기타',
    icon: '📌',
    title: '기타 문의',
    desc: '위생 · 원산지 · 노무 등 그 밖의 궁금한 점을 물어보세요.',
    ex: [
      '위생점검 전에 매장에서 챙길 체크리스트',
      '원산지 표시 위반 시 과태료 기준',
      '가맹점 직원 근로계약에서 본사가 조심할 점',
    ],
  },
] as const;

export type ConsultTopic = (typeof CONSULT_TOPICS)[number]['key'];
export const CONSULT_TOPIC_KEYS = CONSULT_TOPICS.map(
  (t) => t.key,
) as readonly string[];

/** 첨부: 사진(png · jpg · webp · gif) · PDF · 텍스트, 6개 · 합계 18MB 까지 */
export const CONSULT_MAX_FILES = 6;
export const CONSULT_MAX_BYTES = 18 * 1024 * 1024;
export const CONSULT_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
] as const;

export interface ConsultFile {
  id: string;
  name: string;
  mime: string;
  size: number;
}

export interface ConsultItem {
  id: string;
  topic: string;
  text: string;
  files: ConsultFile[];
  status: 'RUNNING' | 'DONE' | 'FAILED';
  answer: string | null;
  sources: ChatSource[];
  createdAt: string;
  doneAt: string | null;
}
