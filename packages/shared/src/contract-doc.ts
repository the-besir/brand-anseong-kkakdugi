/**
 * 전자계약 문서 문법 (기존 본사앱과 같음)
 * - {{항목}}        본사가 계약서를 만들 때 채우는 칸
 * - {{역할:항목}}   그 역할의 서명자가 서명할 때 채우는 칸 (예: {{을:자택 주소}})
 * - [[서명:역할]]   서명 자리 (예: [[서명:갑]], [[서명:을]])
 * - 【...】 으로 시작하는 줄은 큰 제목, "제N조" 로 시작하는 줄은 조항
 */

const HQ_FIELD = /\{\{\s*([^}:]+?)\s*\}\}/g;
const ROLE_FIELD = /\{\{\s*([^}:]+?)\s*:\s*([^}]+?)\s*\}\}/g;
const SIGN_SPOT = /\[\[\s*서명\s*:\s*([^\]]+?)\s*\]\]/g;

const uniq = <T>(xs: T[]) => [...new Set(xs)];

/** 본사가 채울 항목 이름들 (본문 순서) */
export const docHqFields = (body: string) =>
  uniq([...body.matchAll(HQ_FIELD)].map((m) => m[1]));

/** 그 역할 서명자가 채울 항목 이름들 */
export const docRoleFields = (body: string, role: string) =>
  uniq(
    [...body.matchAll(ROLE_FIELD)]
      .filter((m) => m[1] === role)
      .map((m) => m[2]),
  );

/** 서명하는 역할들 (서명 자리가 있는 역할, 본문 순서) */
export const docSignRoles = (body: string) =>
  uniq([...body.matchAll(SIGN_SPOT)].map((m) => m[1]));

/** 그 역할의 서명 자리 수 */
export const docSignSpots = (body: string, role: string) =>
  [...body.matchAll(SIGN_SPOT)].filter((m) => m[1] === role).length;

export type DocPart =
  | { t: 'text'; v: string }
  | { t: 'hq'; key: string; v: string | null }
  | { t: 'input'; role: string; key: string; v: string | null }
  | { t: 'sign'; role: string; spot: number };

export interface DocLine {
  kind: 'heading' | 'article' | 'para' | 'gap';
  parts: DocPart[];
}

/**
 * 본문을 줄 · 조각으로 나눈다. 화면(본사 · 서명 페이지)은 이 결과로 그린다.
 * spot 은 문서 전체에서 서명 자리 순번(0부터).
 */
export function docParse(
  body: string,
  fields: Record<string, string>,
  inputs: Record<string, Record<string, string>> = {},
): DocLine[] {
  let spot = 0;
  const TOKEN =
    /\{\{\s*([^}:]+?)\s*:\s*([^}]+?)\s*\}\}|\{\{\s*([^}:]+?)\s*\}\}|\[\[\s*서명\s*:\s*([^\]]+?)\s*\]\]/g;
  return body.split('\n').map((raw) => {
    if (!raw.trim()) return { kind: 'gap', parts: [] };
    const parts: DocPart[] = [];
    let last = 0;
    for (const m of raw.matchAll(TOKEN)) {
      if (m.index! > last)
        parts.push({ t: 'text', v: raw.slice(last, m.index) });
      if (m[1])
        parts.push({
          t: 'input',
          role: m[1],
          key: m[2],
          v: inputs[m[1]]?.[m[2]] ?? null,
        });
      else if (m[3])
        parts.push({ t: 'hq', key: m[3], v: fields[m[3]] ?? null });
      else parts.push({ t: 'sign', role: m[4], spot: spot++ });
      last = m.index! + m[0].length;
    }
    if (last < raw.length) parts.push({ t: 'text', v: raw.slice(last) });
    const kind = /^【.*】/.test(raw)
      ? 'heading'
      : /^제\s?\d+조/.test(raw)
        ? 'article'
        : 'para';
    return { kind, parts };
  });
}
