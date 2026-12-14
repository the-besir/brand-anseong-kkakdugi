/** 금액 표시: 기존 본사앱처럼 만원 단위 (1,609만) */
export const man = (won: number | null | undefined, digits = 0) =>
  won == null ? '–' : `${(won / 10_000).toLocaleString('ko-KR', { maximumFractionDigits: digits })}만`;

export const won = (v: number | null | undefined) => (v == null ? '–' : `${v.toLocaleString('ko-KR')}원`);

export const pct = (now: number, before: number | null | undefined) => {
  if (!before) return null;
  const p = ((now - before) / before) * 100;
  return `${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}%`;
};

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
export const dayLabel = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WEEK[d.getUTCDay()]})`;
};
