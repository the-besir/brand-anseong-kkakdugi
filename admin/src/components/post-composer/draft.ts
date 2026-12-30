'use client';

import { useEffect, useState } from 'react';
import type { PcState } from './types';

/** 쓰던 게시글을 이 기기에 둔다 (자동 임시 저장). 사진은 저장소에 올라간 것만 주소로 남는다 */

export const emptyState = (): PcState => ({
  v: 1,
  savedAt: 0,
  md: [],
  sel: [],
  ch: { ig: true, reel: true, story: false, th: true },
  memo: '',
  txt: '',
  th: null,
  ov: {},
  tags: [],
  drafts: null,
  pick: 0,
  when: 'now',
  at: '',
  title: '',
  ext: {},
  pid: null,
  job: null,
  done: [],
});

/** 남겨 둘 만한 내용이 있는지. 매장 · 방식만 고른 것은 세지 않는다 */
export const hasContent = (s: PcState) => s.md.length > 0 || !!s.txt.trim() || !!s.memo.trim() || !!s.pid || !!s.job || Object.keys(s.ov).length > 0;

const EV = 'pc-draft';
export function readDraft(key: string): PcState | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? 'null') as PcState | null;
    if (!s || s.v !== 1) return null;
    const all = { ...emptyState(), ...s };
    return hasContent(all) ? all : null;
  } catch {
    return null;
  }
}
/** 저장했으면 true (저장이 막힌 브라우저 · 자리가 없으면 false) */
export function writeDraft(key: string, s: PcState): boolean {
  try {
    if (!hasContent(s)) localStorage.removeItem(key);
    else {
      const md = s.md.filter((m) => m.id && m.url).map((m) => ({ ...m, src: m.url! }));
      localStorage.setItem(key, JSON.stringify({ ...s, md, savedAt: Date.now() }));
    }
    window.dispatchEvent(new Event(EV));
    return true;
  } catch {
    return false;
  }
}
export function clearDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* 저장이 막힌 브라우저 */
  }
  window.dispatchEvent(new Event(EV));
}
/** 쓰던 글이 있는지 (목록 · 채널 연결 화면에서 '이어 쓰기'를 보일 때) */
export function useDraft(key: string | null) {
  const [d, setD] = useState<PcState | null>(null);
  useEffect(() => {
    if (!key) return setD(null);
    const read = () => setD(readDraft(key));
    read();
    window.addEventListener(EV, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(EV, read);
      window.removeEventListener('storage', read);
    };
  }, [key]);
  return d;
}
/** '사진 2장 · 오늘의 메뉴 …' 한 줄 */
export function draftLine(s: PcState) {
  const t = (s.memo || s.txt || s.title).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  return [s.md.length ? `사진 · 영상 ${s.md.length}개` : '', t.length > 40 ? `${t.slice(0, 40)}…` : t].filter(Boolean).join(' · ') || '쓰던 내용이 남아 있어요';
}
