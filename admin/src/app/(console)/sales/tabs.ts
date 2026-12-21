/** 매출 화면의 탭. 페이지 안 탭 줄과 (시안 C) 사이드 메뉴 두 번째 단이 같이 쓴다 */
export const SALES_TABS = [
  ['daily', '일매출'],
  ['month', '월매출'],
  ['year', '연매출'],
  ['rank', '매출 순위'],
  ['health', '매장 진단'],
  ['menu', '메뉴 판매'],
  ['cust', '고객 분석'],
  ['pos', 'POS 연동'],
] as const satisfies readonly (readonly [string, string])[];

export type SalesTab = (typeof SALES_TABS)[number][0];
export const SALES_TAB_KEYS: readonly string[] = SALES_TABS.map((t) => t[0]);
export const isSalesTab = (v: unknown): v is SalesTab => typeof v === 'string' && SALES_TAB_KEYS.includes(v);
