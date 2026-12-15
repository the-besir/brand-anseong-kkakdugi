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
