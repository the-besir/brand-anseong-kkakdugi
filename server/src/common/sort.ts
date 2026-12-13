/** 매장 코드(s1, s2 … s10, s11)를 숫자 순서로 정렬한다. 글자 순서면 s10 이 s2 앞에 온다 */
export const byStoreCode = (a: { code: string }, b: { code: string }) =>
  a.code.localeCompare(b.code, 'en', { numeric: true });
