/** 수집 결과 다듬기 */

/** 숫자만 남긴다 (null · 문자 · NaN 은 버린다: 못 읽은 칸을 0으로 만들지 않기 위해) */
export function numbersOnly(o: Record<string, unknown>, keys: string[]) {
  const out: Record<string, number> = {};
  for (const k of keys) {
    const v = o[k];
    const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : v;
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[k] = n;
  }
  return out;
}

/** 수집기가 마지막으로 연락한 뒤 지난 분 (연락이 없었으면 null) */
export function minutesSince(at: string | null | undefined, now = Date.now()) {
  if (!at) return null;
  const t = Date.parse(at);
  return Number.isFinite(t) ? Math.floor((now - t) / 60_000) : null;
}

/** POS 로그인 연속 실패: 이만큼 연달아 실패하면 운영사에 알린다 (오늘 실시간이 20분마다 · 실패하면 1~2분 뒤 다시라 10분 안팎) */
export const STREAK_ALERT = 3;
export type Streak = { n: number; alerted?: boolean; error?: string };

/**
 * 작업 하나가 끝났을 때 연속 실패 수를 갱신한다.
 * 처음으로 STREAK_ALERT 번째 실패면 'fail', 알린 뒤 다시 성공하면 'recover' 를 한 번만 돌려준다.
 */
export function nextStreak(
  cur: Streak | undefined,
  ok: boolean,
  error?: string,
): { next: Streak | null; alert: 'fail' | 'recover' | null } {
  if (ok) return { next: null, alert: cur?.alerted ? 'recover' : null };
  const n = (cur?.n ?? 0) + 1;
  const alert = !cur?.alerted && n >= STREAK_ALERT ? 'fail' : null;
  return {
    next: {
      n,
      alerted: !!cur?.alerted || alert === 'fail',
      error: error?.slice(0, 200),
    },
    alert,
  };
}
