/** 구글 calendarList 한 줄 (필요한 필드만) */
export interface GCalItem {
  id: string;
  summary?: string;
  summaryOverride?: string;
  accessRole?: string; // owner, writer, reader, freeBusyReader
  primary?: boolean;
}

/** 화면에 보여 줄 캘린더 한 줄 */
export interface CalChoice {
  id: string;
  name: string;
  writable: boolean;
  primary: boolean;
  matched: boolean;
}

/** 이 브랜드 캘린더를 알아보는 기본 낱말 (GOOGLE_CALENDAR_MATCH 로 바꿀 수 있다) */
export const DEFAULT_MATCH = ['안성깍두기', '안성깍뚜기', 'anseongkkakdugi'];

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

export function matchWords(env?: string | null): string[] {
  const w = (env ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return w.length ? w : DEFAULT_MATCH;
}

/** 캘린더 이름(내가 바꿔 둔 이름 포함)이나 ID(공유한 계정 이메일)에 브랜드 낱말이 들어가면 이 브랜드 캘린더 */
export function isBrandCal(c: GCalItem, words: string[]): boolean {
  const hay = norm(
    [c.summaryOverride, c.summary, c.id].filter(Boolean).join(' '),
  );
  return words.some((w) => hay.includes(norm(w)));
}

export const toChoice = (c: GCalItem, words: string[]): CalChoice => ({
  id: c.id,
  name: c.summaryOverride || c.summary || c.id,
  writable: c.accessRole === 'owner' || c.accessRole === 'writer',
  primary: !!c.primary,
  matched: isBrandCal(c, words),
});

/**
 * 이 브랜드 캘린더를 하나 고른다. 일정을 써야 하므로 쓰기 권한이 있는 것만.
 * 1. 연결한 계정 자신이 브랜드 계정이면(기본 캘린더 이름 · ID 에 브랜드 낱말) 그 기본 캘린더
 * 2. 아니면 공유받은 캘린더 중 브랜드 낱말이 맞는 것이 딱 하나일 때 그것
 * 여럿이거나 없으면 화면에서 사람이 고르게 null.
 */
export function pickBrandCal(list: GCalItem[], words: string[]): string | null {
  const ok = list.filter(
    (c) =>
      (c.accessRole === 'owner' || c.accessRole === 'writer') &&
      isBrandCal(c, words),
  );
  const own = ok.find((c) => c.primary);
  if (own) return own.id;
  return ok.length === 1 ? ok[0].id : null;
}
