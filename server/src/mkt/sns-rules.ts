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

/** 자동 답글: 댓글이 달린 뒤 50 ~ 60분 사이 (댓글마다 다르게, 같은 댓글은 늘 같은 시각) */
export const AUTO_REPLY_MIN = 50 * 60_000;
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
