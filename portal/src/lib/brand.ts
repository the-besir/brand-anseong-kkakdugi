/**
 * 브랜드에 따라 바뀌는 값 (점주 앱). 본사 웹 admin/src/design/brand.ts 와 같은 값을 둔다.
 * 새 브랜드: 이 파일과 portal/public 의 로고 · 아이콘만 바꾼다 (design-references/브랜드-템플릿/README.md B3 · B4)
 */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
export const BRAND = {
  name: '안성깍두기',
  /** 밝은 바탕용 로고 (글자가 진한 것) */
  logo: `${BASE}/logo-k.png`,
  /** 전자계약 화면 아래 회사 이름 */
  company: '주식회사 푸름에프엔비',
} as const;

/** 매장 이름에서 브랜드 이름을 뺀다: "안성깍두기 평택고덕점" → "평택고덕점" (로고 옆처럼 브랜드가 이미 보일 때) */
export function storeShort(name: string) {
  const p = BRAND.name + ' ';
  return name.startsWith(p) ? name.slice(p.length) : name;
}
