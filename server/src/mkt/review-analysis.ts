/**
 * AI 리뷰 분석 (네이버 방문자 리뷰). 서버가 Claude 를 직접 부른다(AiService).
 * 1) 분류: 리뷰마다 긍정 · 부정 · 아쉬움(긍정 속 불만) · 중립 + 주제 + 불만 요지 → Review.aiSent · aiTopics · aiNote
 * 2) 요약: 매장(또는 전체) 최근 리뷰의 칭찬 · 불만 · 할 일 → Setting 'mkt.reviewAnalysis:<storeId|all>'
 * 여기는 지시문 · 입력 · 응답 읽기만 둔다 (DB 없이 테스트).
 */

export type AiSent = 'pos' | 'neg' | 'mix' | 'neu';
export const AI_SENTS: readonly AiSent[] = ['pos', 'neg', 'mix', 'neu'];

/** 주제는 이 이름들로만 (화면에서 묶어 세기 쉽게) */
export const TOPICS = [
  '맛',
  '양',
  '가격',
  '친절',
  '청결',
  '대기',
  '분위기',
  '메뉴',
  '매운맛',
  '반찬',
  '주차',
  '포장',
  '재방문',
] as const;

export interface LabelIn {
  i: number;
  rating: number | null;
  body: string;
}
export interface Label {
  i: number;
  s: AiSent;
  t: string[];
  n: string | null;
}

export function labelInstructions() {
  return [
    '너는 철판 쭈꾸미 프랜차이즈 "안성깍두기"의 리뷰 담당자다. 네이버 방문자 리뷰를 하나씩 분류한다.',
    's: pos(만족), neg(불만이 중심), mix(전체로는 만족하지만 아쉬운 점이 있음), neu(정보 · 판단 어려움).',
    '"아쉽다"는 말이 있어도 맛 · 서비스에 만족하고 사소한 아쉬움이면 mix. 별점이 낮거나 다시 안 온다는 말이면 neg.',
    `t: 이 리뷰가 말하는 주제 0~3개. 이 중에서만: ${TOPICS.join(', ')}.`,
    'n: neg · mix 일 때 불만 요지 한 구절(20자 이내, 손님 말투 말고 요약). pos · neu 면 null.',
    '응답은 JSON 배열 하나만: [{"i":0,"s":"pos","t":["맛"],"n":null}, ...]. 입력의 i 를 그대로.',
  ].join('\n');
}

export function labelInput(L: LabelIn[]) {
  return JSON.stringify(
    L.map((x) => ({
      i: x.i,
      별점: x.rating ?? undefined,
      리뷰: x.body.slice(0, 400),
    })),
  );
}

const TOPIC_SET = new Set<string>(TOPICS);

/** AI 응답(JSON 배열) → 라벨. 모르는 값은 버린다 */
export function parseLabels(text: string, n: number): Label[] {
  const m = /\[[\s\S]*\]/.exec(text);
  if (!m) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const out: Label[] = [];
  for (const v of arr as Record<string, unknown>[]) {
    const i = Number(v?.i);
    const s = (typeof v?.s === 'string' ? v.s : '') as AiSent;
    if (!Number.isInteger(i) || i < 0 || i >= n || !AI_SENTS.includes(s))
      continue;
    const t = (Array.isArray(v.t) ? v.t : [])
      .map((x) => String(x))
      .filter((x) => TOPIC_SET.has(x))
      .slice(0, 3);
    const note =
      typeof v.n === 'string' && v.n.trim() && (s === 'neg' || s === 'mix')
        ? v.n.trim().slice(0, 40)
        : null;
    out.push({ i, s, t, n: note });
  }
  return out;
}

export interface Stats {
  n: number;
  pos: number;
  neg: number;
  mix: number;
  neu: number;
  /** 주제별 [언급, 불만(neg+mix)] */
  topics: Record<string, [number, number]>;
}

export function statsOf(
  rows: { aiSent: string | null; aiTopics: string[] }[],
): Stats {
  const st: Stats = { n: 0, pos: 0, neg: 0, mix: 0, neu: 0, topics: {} };
  for (const r of rows) {
    const s = r.aiSent as AiSent | null;
    if (!s || !AI_SENTS.includes(s)) continue;
    st.n++;
    st[s]++;
    for (const t of r.aiTopics) {
      const v = (st.topics[t] ??= [0, 0]);
      v[0]++;
      if (s === 'neg' || s === 'mix') v[1]++;
    }
  }
  return st;
}

export interface Summary {
  summary: string;
  praise: string[];
  complaints: { text: string; n: number }[];
  actions: string[];
}

export function summaryInstructions() {
  return [
    '너는 철판 쭈꾸미 프랜차이즈 "안성깍두기" 본사의 매장 관리 담당자다. 한 매장(또는 전체)의 최근 네이버 리뷰를 보고 대표에게 보고한다.',
    '입력: 분류 통계(긍정 · 부정 · 아쉬움 수, 주제별 언급 · 불만 수), 불만 요지 목록, 리뷰 표본.',
    'summary: 2~3문장. 전체 분위기와 눈에 띄는 변화 · 문제. 숫자는 입력에 있는 것만.',
    'praise: 손님이 자주 칭찬하는 점 2~4개 (짧은 구절).',
    'complaints: 반복되는 불만 0~4개, {"text": 구절, "n": 그 불만이 나온 리뷰 수(입력 근거)}. 한 번뿐인 사소한 것은 빼도 된다.',
    'actions: 매장 · 본사가 해 볼 일 0~3개 (구체적으로, 과장 없이).',
    '없는 사실을 만들지 않는다. 응답은 JSON 객체 하나만: {"summary":"","praise":[],"complaints":[],"actions":[]}',
  ].join('\n');
}

export function parseSummary(text: string): Summary | null {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(m[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
  const strs = (v: unknown, k: number) =>
    (Array.isArray(v) ? v : [])
      .map((x) => String(x).trim())
      .filter(Boolean)
      .slice(0, k);
  const summary = typeof o.summary === 'string' ? o.summary.trim() : '';
  if (!summary) return null;
  const complaints = (Array.isArray(o.complaints) ? o.complaints : [])
    .map((c) => {
      const r = (c ?? {}) as Record<string, unknown>;
      const t =
        typeof c === 'string' ? c : typeof r.text === 'string' ? r.text : '';
      return { text: t.trim(), n: Math.max(0, Math.round(Number(r.n) || 0)) };
    })
    .filter((c) => c.text)
    .slice(0, 4);
  return {
    summary,
    praise: strs(o.praise, 4),
    complaints,
    actions: strs(o.actions, 3),
  };
}
