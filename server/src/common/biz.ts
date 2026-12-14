/** 사업자등록번호: 숫자 10자리 + 국세청 검증 규칙(가중치 1,3,7,1,3,7,1,3,5) */
export function normalizeBizNo(raw: string) {
  return raw.replace(/\D/g, '');
}

export function validBizNo(raw: string) {
  const d = normalizeBizNo(raw);
  if (!/^\d{10}$/.test(d)) return false;
  const n = [...d].map(Number);
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = w.reduce((a, x, i) => a + x * n[i], 0);
  sum += Math.floor((n[8] * 5) / 10);
  return (10 - (sum % 10)) % 10 === n[9];
}

/** 644-86-01384 */
export const formatBizNo = (d: string) =>
  d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : d;
