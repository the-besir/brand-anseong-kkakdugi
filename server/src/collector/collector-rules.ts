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
