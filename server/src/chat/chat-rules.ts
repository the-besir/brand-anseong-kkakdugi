/**
 * AI 비서 대화의 순수 함수 (chat-rules.spec.ts).
 */
import type { ChatSource } from '@the-besir/shared';

/** 도구 결과가 이보다 길면 잘라서 알린다 */
export const MAX_TOOL_CHARS = 40_000;

export function clip(text: string, max = MAX_TOOL_CHARS) {
  if (text.length <= max) return text;
  return (
    text.slice(0, max) +
    `\n…(결과가 길어 ${max.toLocaleString()}자에서 잘랐어요. 기간을 줄여 다시 부르세요)`
  );
}

export function prevMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** 메뉴 키 → 본사 화면 주소 (기존 앱 go(view, sub)) */
export function screenHref(menu: string, tab?: string) {
  const base = menu === 'dash' ? '/' : `/${menu}`;
  return tab ? `${base}?tab=${encodeURIComponent(tab)}` : base;
}

/** 이어서 말하기: 이만큼 안에 끝난 대화만 앞 대화로 넘긴다 (기존 앱은 5분, 조금 넉넉히) */
export const FOLLOW_MS = 30 * 60_000;
export const FOLLOW_MAX = 6;

/**
 * 앞 대화 고르기. rows 는 최신순. 지금 말(currentId)보다 앞이고, 끝났고(DONE), 최근 30분 안,
 * 그리고 사이에 30분 넘게 끊긴 곳이 있으면 거기까지만. 오래된 것부터 돌려준다.
 */
export function pickHistory<
  T extends {
    id: string;
    status: string;
    answer: string | null;
    createdAt: Date;
  },
>(rows: T[], currentId: string, now = Date.now()): T[] {
  const out: T[] = [];
  let last = now;
  let seen = false;
  for (const r of rows) {
    if (r.id === currentId) {
      seen = true;
      last = r.createdAt.getTime();
      continue;
    }
    if (!seen) continue; // 지금 말보다 뒤(동시에 보낸 것)는 빼고
    const t = r.createdAt.getTime();
    if (last - t > FOLLOW_MS) break;
    last = t;
    if (r.status === 'DONE' && r.answer) out.push(r);
    if (out.length >= FOLLOW_MAX) break;
  }
  return out.reverse();
}

/** 답이 끊긴 채 남은 것: 서버가 다시 켜지면 RUNNING 이 영원히 남는다 */
export const STALE_MS = 5 * 60_000;
export const isStale = (status: string, createdAt: Date, now = Date.now()) =>
  status === 'RUNNING' && now - createdAt.getTime() > STALE_MS;

/** 응답 블록에서 웹 검색 출처를 모은다 (중복 주소 빼고 최대 n개) */
export function collectSources(blocks: unknown[], n = 5): ChatSource[] {
  const out: ChatSource[] = [];
  const seen = new Set<string>();
  const add = (title: unknown, url: unknown) => {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url) || seen.has(url))
      return;
    seen.add(url);
    out.push({ title: typeof title === 'string' && title ? title : url, url });
  };
  const B = blocks as {
    type?: string;
    content?: unknown;
    citations?: unknown;
  }[];
  // 답에 실제로 인용한 것을 앞에, 그다음 검색 결과
  for (const b of B)
    if (b?.type === 'text' && Array.isArray(b.citations))
      for (const c of b.citations as { title?: unknown; url?: unknown }[])
        add(c?.title, c?.url);
  for (const b of B)
    if (b?.type === 'web_search_tool_result' && Array.isArray(b.content))
      for (const r of b.content as {
        type?: string;
        title?: unknown;
        url?: unknown;
      }[])
        if (r?.type === 'web_search_result') add(r.title, r.url);
  return out.slice(0, n);
}
