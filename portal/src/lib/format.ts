/** 기존 점주앱 표기: 1,234원 · 123만 · 1.2억 */
export const won = (n: number | null | undefined) => `${Math.round(Number(n) || 0).toLocaleString('ko-KR')}원`;

export const manK = (n: number) =>
  n >= 1e8
    ? `${Math.round(n / 1e7) / 10}억`
    : n >= 1e4
      ? `${Math.round(n / 1e4).toLocaleString('ko-KR')}만`
      : Math.round(n).toLocaleString('ko-KR');

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const dLabel = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${DOW[d.getUTCDay()]})`;
};

export const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
