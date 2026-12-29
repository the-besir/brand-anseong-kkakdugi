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

/** 새 댓글 · 리뷰 자동 답글: 달린(처음 본) 뒤 1시간 ~ 1시간 10분 사이 (건마다 다르게, 같은 건은 늘 같은 시각). 2026-12-29 1시간으로 */
export const AUTO_REPLY_MIN = 60 * 60_000;
export const AUTO_REPLY_SPAN = 10 * 60_000;
/** 이보다 오래 지난 댓글은 자동으로 달지 않는다 (서버가 멈췄다 켜져도 몰아서 달지 않게) */
export const AUTO_REPLY_LATE = 3 * 3600_000;

/** 댓글 id 로 정한 자동 답글 시각 (ms) */
export function autoReplyAt(id: string, writtenAt: Date) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  const off = Math.round((h / 0xffffffff) * AUTO_REPLY_SPAN);
  return writtenAt.getTime() + AUTO_REPLY_MIN + off;
}

/** 지금 자동으로 달 차례인지: 정한 시각이 지났고, 너무 늦지 않았고, 켠 뒤에 달린 댓글 */
export function autoReplyDue(
  id: string,
  writtenAt: Date,
  now: number,
  since?: string | null,
) {
  if (since && writtenAt.getTime() < Date.parse(since)) return false;
  const at = autoReplyAt(id, writtenAt);
  return at <= now && now - at <= AUTO_REPLY_LATE;
}

/** 밀린 답글(켜기 전에 들어왔거나 새 답글 차례를 놓친 것): 채널 · 매장마다 20분에 한 건씩, 최근 30일 것만 새것부터 */
export const BACKLOG_GAP = 20 * 60_000;
export const BACKLOG_DAYS = 30;

/** 밀린 답글을 하나 더 달 차례인지 (last: 그 채널 · 매장에서 마지막으로 밀린 답글을 단 시각) */
export function backlogReady(last: string | null | undefined, now: number) {
  return !last || now - Date.parse(last) >= BACKLOG_GAP;
}

/** 네이버 리뷰 자동 답글: 리뷰 날짜(날짜만 있다)가 이보다 오래된 리뷰는 달지 않는다 (옮겨 온 옛 리뷰 · 늦게 잡힌 리뷰) */
export const NV_AUTO_MAX_AGE = 3 * 86_400_000;

/**
 * 네이버 리뷰 자동 답글 시각 (ms). 대상이 아니면 null.
 * 네이버 리뷰는 쓴 시각이 날짜까지만 있어서, 수집기가 처음 본 시각(firstSeenAt) 뒤 1시간 ~ 1시간 10분에 단다.
 * since 는 그 매장 자동 답글을 켠 시각: 그 전에 잡힌 리뷰는 달지 않는다
 */
export function reviewAutoAt(
  r: { id: string; firstSeenAt: Date; writtenAt: Date | null },
  now: number,
  since?: string | null,
) {
  if (!since || r.firstSeenAt.getTime() < Date.parse(since)) return null;
  if (r.writtenAt && now - r.writtenAt.getTime() > NV_AUTO_MAX_AGE) return null;
  const at = autoReplyAt(r.id, r.firstSeenAt);
  return now - at <= AUTO_REPLY_LATE ? at : null;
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
