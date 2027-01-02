/**
 * 오늘 시간대 매출 (실시간 수집 누적값 → 시간별 증가량).
 * 수집기는 10~20분마다 그날 누적 매출을 준다. 직전 기록과의 차이를 나중 기록의 한국 시각 시간대에 넣는다.
 * 누적값이 잠깐 줄어든 경우(POS 취소 · 수집 실패로 0)는 가장 컸던 값 기준으로 늘어난 만큼만 센다.
 * 다음 날 아침 POS 시간대 리포트(HourlySales)가 들어오면 그 값을 쓴다
 */
export interface LiveSnapIn {
  at: Date;
  total: number;
  orders: number;
}

const kstHourOf = (d: Date) => (d.getUTCHours() + 9) % 24;

export function liveHours(snaps: LiveSnapIn[]) {
  const S = [...snaps].sort((a, b) => a.at.getTime() - b.at.getTime());
  const amt = new Map<number, number>();
  const ord = new Map<number, number>();
  let maxT = 0;
  let maxO = 0;
  for (const s of S) {
    const h = kstHourOf(s.at);
    if (s.total > maxT) {
      amt.set(h, (amt.get(h) ?? 0) + s.total - maxT);
      maxT = s.total;
    }
    if (s.orders > maxO) {
      ord.set(h, (ord.get(h) ?? 0) + s.orders - maxO);
      maxO = s.orders;
    }
  }
  return [...amt.keys()]
    .sort((a, b) => a - b)
    .map((hour) => ({
      hour,
      amount: amt.get(hour)!,
      orders: ord.get(hour) ?? 0,
    }));
}
