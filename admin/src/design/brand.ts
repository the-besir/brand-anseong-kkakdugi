/**
 * 브랜드에 따라 바뀌는 값은 여기 한곳에 둔다. 화면 코드에 브랜드 이름을 직접 쓰지 않는다.
 * (강조색은 packages/ui/src/styles/tb-tokens.css 의 "브랜드 칸")
 */
export const BRAND = {
  /** 브랜드 이름 */
  name: '안성깍두기',
  /** 본사 콘솔 이름 */
  consoleName: '안성깍두기 본사',
  /** 운영 회사 (로그인 화면 아래 한 줄) */
  company: '주식회사 푸름에프엔비',
  /** 상단 로고 (admin/public 아래). 밝은 바탕용은 글자가 진한 것, 어두운 바탕용은 글자가 흰 것 */
  logo: '/logo-k.png',
  logoOnDark: '/logo-w.png',
} as const;

/**
 * 매장 이름에서 되풀이되는 브랜드 이름을 뺀다: "안성깍두기 동탄호수점" → "동탄호수점".
 * 목록 · 표처럼 같은 브랜드 매장만 나열되는 곳에 쓴다.
 */
export function storeShort(name: string) {
  const p = BRAND.name + ' ';
  return name.startsWith(p) ? name.slice(p.length) : name;
}
