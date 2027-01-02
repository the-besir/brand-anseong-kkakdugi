/** 인스타 · 스레드 수집 규칙 */

/** 모르는 사실을 묻는 댓글(영업시간 · 가격 · 예약 · 주차 …)은 AI 가 지어내지 않게 본사 확인으로 돌린다 */
export function asksHq(text: string) {
  const t = text.replace(/\s+/g, '');
  if (!/[?？]|(나요|까요|가요|ㄴ가요|인가|있어요|되나|되요|돼요)$/.test(t))
    return false;
  return /(언제|몇시|영업|오픈|마감|휴무|쉬는|가격|얼마|메뉴|포장|배달|예약|주차|위치|어디|가맹|창업|단체|룸|웨이팅)/.test(
    t,
  );
}

export interface Snap {
  date: string;
  v: number | null;
}
/** 날짜별 스냅숏에서 from 날짜 기준 증가량 (그날 이전 마지막 값과 비교). 값이 없으면 null */
export function deltaSince(snaps: Snap[], latest: number | null, from: string) {
  if (latest == null) return null;
  const prev = snaps.filter((s) => s.date <= from && s.v != null).pop();
  return prev ? latest - prev.v! : null;
}

/**
 * 자동 답글 시각 (2026-12-30, 더비서 라이트와 같게): 모든 채널을 1시간마다 가져오고,
 * 가져온 뒤 10분이 지나면 10분마다 확인할 때 단다 → 리뷰 · 댓글이 쓰이고 대략 1시간 ~ 1시간 20분 뒤.
 * 화면(답글 관리 › 자동 답글 설정)도 이 값을 그대로 보여 준다
 */
export const AUTO_REPLY_TIMING = {
  /** 가져오기 간격 (분) */
  collectMin: 60,
  /** 가져온 뒤 이만큼 지나야 자동 답글 (분) */
  replyAfterMin: 10,
  /** 자동 답글 확인 간격 (분) */
  checkEveryMin: 10,
  /**
   * 댓글 · 리뷰: 가져온 지 이보다 오래된 것은 자동으로 달지 않는다 (일).
   * 2026-12-31 댓글의 '가져오고 3시간 넘게 늦으면 안 단다'를 없애고 리뷰와 같은 30일로 (맥미니 · 서버가 멈췄다 돌아와도 밀린 것을 단다)
   */
  reviewMaxDays: 30,
} as const;
export const AUTO_REPLY_DELAY = AUTO_REPLY_TIMING.replyAfterMin * 60_000;
/** 이보다 오래 지난 댓글은 자동으로 달지 않는다 (서버가 멈췄다 켜져도 몰아서 달지 않게) */
export const AUTO_REPLY_LATE = AUTO_REPLY_TIMING.reviewMaxDays * 86_400_000;
const CHECK_MS = AUTO_REPLY_TIMING.checkEveryMin * 60_000;
const REVIEW_MAX_AGE = AUTO_REPLY_TIMING.reviewMaxDays * 86_400_000;

/**
 * 자동 답글은 2027-01-01(한국 시각) 이후에 쓰인 리뷰 · 댓글에만 단다 (2027-01-03 결정).
 * 그 전 것은 자동으로 달지 않는다. 켠 시각과 상관없이 이 날부터 쓰인 것은 단다 (30일 안)
 */
export const AUTO_REPLY_FROM = '2027-01-01';
const FROM_KST = Date.parse(`${AUTO_REPLY_FROM}T00:00:00+09:00`);
/** 네이버 리뷰 쓴 날짜는 UTC 0시로 저장돼 있다 (날짜만 있음) */
const FROM_DAY = Date.parse(`${AUTO_REPLY_FROM}T00:00:00Z`);
/** 쓴 시각이 자동 답글 시작일 이후인지. 네이버 리뷰는 쓴 날짜(없으면 처음 본 시각)로 */
export function afterAutoFrom(
  writtenAt: Date | null,
  firstSeenAt: Date,
  dateOnly = false,
) {
  if (writtenAt) return writtenAt.getTime() >= (dateOnly ? FROM_DAY : FROM_KST);
  return firstSeenAt.getTime() >= FROM_KST;
}
/** 조회용: 시작일 이후에 쓰인 것 (Prisma where) */
export const autoFromWhere = (dateOnly = false) => ({
  OR: [
    { writtenAt: { gte: new Date(dateOnly ? FROM_DAY : FROM_KST) } },
    { writtenAt: null, firstSeenAt: { gte: new Date(FROM_KST) } },
  ],
});

/** 리뷰 대상: 좋은 리뷰 중 5점만 · 4점 이상 · 별점 상관없이 */
export type ReviewTarget = 5 | 4 | 1;
/** 댓글 대상: 질문 뺀 모든 댓글 · 좋은 댓글만 */
export type CommentTarget = 'all' | 'pos';
export const reviewTargetOf = (v: unknown): ReviewTarget =>
  v === 5 || v === 1 ? v : 4;
export const commentTargetOf = (v: unknown): CommentTarget =>
  v === 'pos' ? 'pos' : 'all';

/** 가져온 시각 → 자동 답글 예정 시각 (ms): 가져오고 10분 뒤 이후 첫 10분 칸 */
export function autoReplyAt(collectedAt: Date) {
  const t = collectedAt.getTime() + AUTO_REPLY_DELAY;
  return Math.ceil(t / CHECK_MS) * CHECK_MS;
}

/** 댓글 자동 답글 차례인지: 켠 채널이고, 2027-01-01 이후에 달렸고, 가져오고 10분이 지났고, 가져온 지 30일 안인 것 */
export function commentAutoDue(
  collectedAt: Date,
  writtenAt: Date,
  now: number,
  since?: string | null,
) {
  if (!since || !afterAutoFrom(writtenAt, collectedAt)) return false;
  const wait = now - collectedAt.getTime();
  return wait >= AUTO_REPLY_DELAY && wait - AUTO_REPLY_DELAY <= AUTO_REPLY_LATE;
}

/**
 * 네이버 리뷰 자동 답글 예정 시각 (ms). 대상이 아니면 null.
 * 네이버 리뷰는 쓴 시각이 날짜까지만 있어서, 수집기가 처음 본 시각(firstSeenAt)을 가져온 시각으로 본다.
 * since 는 그 매장 자동 답글을 켠 시각(켰는지만 본다): 2027-01-01 전에 쓰인 리뷰 · 30일 넘은 리뷰는 달지 않는다
 */
export function reviewAutoAt(
  r: { firstSeenAt: Date; writtenAt: Date | null },
  now: number,
  since?: string | null,
) {
  if (!since || !afterAutoFrom(r.writtenAt, r.firstSeenAt, true)) return null;
  if (now - (r.writtenAt ?? r.firstSeenAt).getTime() > REVIEW_MAX_AGE)
    return null;
  return autoReplyAt(r.firstSeenAt);
}

/**
 * 질문 댓글인지: 자동 답글에서 빼고 사람이 직접 답한다 (2026-12-27 결정).
 * 물음표, 묻는 말끝(~나요 · ~까요 · ~가요 · ~습니까 · ~냐 …), 의문사(언제 · 어디 · 얼마 · 몇 · 어떻게 …)로 끝나는 말이면 질문으로 본다.
 * 헷갈리면 질문 쪽으로 (자동으로 안 달 뿐, 수신함에는 그대로 남는다)
 */
export function isQuestion(text: string) {
  if (/[?？]/.test(text)) return true;
  const t = text
    .replace(/\s+/g, '')
    .replace(/[.,~!…ㅎㅋㅠㅜ^;:)\]}>♡♥❤️🙏😊😍🥰👍]+$/gu, '');
  if (
    /(나요|까요|가요|인가|ㄹ까|을까|를까|습니까|ㅂ니까|읍니까|나여|까여|가여|냐|냥|죠|쥬|지요|래요|대요|되나|하나|있나|없나|맞나)$/.test(
      t,
    )
  )
    return true;
  return (
    /(언제|어디|얼마|몇|어떻게|어떤|어떡|무슨|뭐|뭔|뭘|왜|누구|가능|되는지|하는지|있는지)/.test(
      t,
    ) && /(요|여|야|지|까|데|임|음|나|냐|함)$/.test(t)
  );
}
