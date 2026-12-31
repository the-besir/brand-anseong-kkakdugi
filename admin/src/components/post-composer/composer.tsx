'use client';

/**
 * 게시글 만들기 공용 화면 (2026-12-30). 더비서 라이트 · 안성깍두기 · 데모가 같은 파일을 쓴다.
 * 사진 · 영상 → 올릴 곳 → 글 세 칸 + 아래 막대(언제 · 올리기). 쓰는 동안 자동으로 임시 저장하고 다시 들어오면 이어서 쓴다.
 * 제품마다 다른 것(매장 · 저장 · AI · 올리기 · 색)은 PcAdapter 로 받는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './composer.css';
import { clearDraft, emptyState, hasContent, readDraft, writeDraft } from './draft';
import { VarEditor, type VarEditorRef } from './editor';
import type { PcAdapter, PcCh, PcDraftText, PcMedia, PcResult, PcState, PcStore, PcSubmitCtx, PcWriteCtx } from './types';
import { useChipSort } from './use-chip-sort';
import { atKo, atStr, nearKo, nextAt, okAt, WhenPicker } from './when';

const MAX_MD = 10;
const MAX_TAGS = 5;
const TH_MAX = 500;
const IG_MAX = 2200;
const CH: [PcCh, string, string][] = [
  ['ig', '인스타 피드', '피드'],
  ['reel', '릴스', '릴스'],
  ['story', '스토리', '스토리'],
  ['th', '스레드', '스레드'],
];
const IDEAS = ['오늘의 메뉴', '신메뉴 출시', '이번 주 이벤트', '영업시간 안내', '단골 감사 인사', '비 오는 날 추천'];
const FEW = 6;
const tagCount = (s: string) => (s.match(/(^|\s)#[^\s#]+/g) ?? []).length;
/** 받침에 맞춰 은 · 는 */
const eun = (t: string) => {
  const c = t.charCodeAt(t.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 === 0 ? '는' : '은';
};
const chKo = (c: PcCh) => CH.find((x) => x[0] === c)![2];

type SheetKey = 'when' | 'cal' | 'stores' | 'pv' | 'ok' | 'done' | 'past';

function usePhoneAt(max: number) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    const q = matchMedia(`(max-width:${max}px)`);
    const f = () => setOn(q.matches);
    f();
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, [max]);
  return on;
}

/** 창. 휴대폰은 아래에서 올라오고 PC 는 가운데 */
function Sheet({ cls, title, wide, back, foot, onClose, children, closeIcon, backIcon }: { cls: string; title: string; wide?: boolean; back?: () => void; foot?: ReactNode; onClose: () => void; children: ReactNode; closeIcon: ReactNode; backIcon: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    const flow = root.style.overflow;
    const pad = root.style.paddingRight;
    // 세로 막대가 사라지며 화면이 옆으로 밀리지 않게 그만큼 채운다
    const gap = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (gap > 0) root.style.paddingRight = `${gap}px`;
    box.current?.focus({ preventScroll: true });
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        return close.current();
      }
      if (e.key !== 'Tab' || !box.current) return;
      const L = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,a[href]')];
      const a = document.activeElement;
      if (!L.length) return;
      if (e.shiftKey && (a === L[0] || a === box.current)) {
        e.preventDefault();
        L[L.length - 1].focus();
      } else if (!e.shiftKey && a === L[L.length - 1]) {
        e.preventDefault();
        L[0].focus();
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      root.style.overflow = flow;
      root.style.paddingRight = pad;
      was?.focus?.({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div className={`${cls} is-layer`}>
      <div className="pc-dim" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div ref={box} tabIndex={-1} className={`pc-sheet${wide ? ' pc-w' : ''}`} role="dialog" aria-modal="true" aria-label={title} style={{ outline: 'none' }}>
          <header>
            {back ? (
              <button type="button" className="pc-bk" aria-label="뒤로" onClick={back}>
                {backIcon}
              </button>
            ) : null}
            <h3>{title}</h3>
            <button type="button" aria-label="닫기" onClick={onClose}>
              {closeIcon}
            </button>
          </header>
          <div className="pc-b">{children}</div>
          {foot ? <footer>{foot}</footer> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Pick({ on, title, sub, disabled, onClick, check }: { on: boolean; title: string; sub: string; disabled?: boolean; onClick: () => void; check: ReactNode }) {
  return (
    <button type="button" className="pc-pick" aria-pressed={on} disabled={disabled} onClick={onClick}>
      <span className="pc-ck">{check}</span>
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
    </button>
  );
}

export function PostComposer({ a, initial, memo }: { a: PcAdapter; /** 고치려고 불러온 게시물. 있으면 임시 저장보다 먼저 */ initial?: PcState | null; memo?: string }) {
  const phone = usePhoneAt(a.phoneMax);
  const only = a.stores.length === 1;
  const fresh = (): PcState => ({ ...emptyState(), sel: only ? [a.stores[0].id] : a.firstSel, tags: a.defaultTags });
  const [s, setS] = useState<PcState>(fresh);
  const [ready, setReady] = useState(false);
  const [back, setBack] = useState(false);
  const [saved, setSaved] = useState<'' | 'ok' | 'fail'>('');
  const [tab0, setTab] = useState<'ig' | 'th'>('ig');
  const [pvTab, setPvTab] = useState<'ig' | 'th'>('ig');
  const [pv, setPv] = useState(0);
  const [pvCh, setPvCh] = useState<Exclude<PcCh, 'th'>>('ig');
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [find, setFind] = useState('');
  const [tagIn, setTagIn] = useState('');
  const [vars, setVars] = useState(false);
  const [writing, setWriting] = useState(false);
  const [again, setAgain] = useState<string[]>([]);
  const [stage, setStage] = useState('');
  const [results, setResults] = useState<PcResult[]>([]);
  const [cal, setCal] = useState({ v: '', ym: '' });
  const [past, setPast] = useState<PcMedia[] | null>(null);
  const [pastSel, setPastSel] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const ed = useRef<VarEditorRef>(null);
  const A = useRef(a);
  A.current = a;
  const cur = useRef(s);
  /** 이미 올린 것. 올리는 도중에 화면이 다시 그려져도 잃지 않게 따로 둔다 */
  const doneRef = useRef<string[]>([]);
  cur.current = { ...s, done: doneRef.current };
  const alive = useRef(true);
  const locals = useRef<string[]>([]);

  const patch = useCallback((v: Partial<PcState> | ((o: PcState) => Partial<PcState>)) => setS((o) => ({ ...o, ...(typeof v === 'function' ? v(o) : v) })), []);

  /* ───── 이어 쓰기 · 자동 임시 저장 ───── */
  const applyDrafts = useCallback(
    (L: PcDraftText[]) =>
      setS((o) => {
        // 직접 쓰던 글이 있으면 버리지 않고 초안 옆에 남긴다
        const mine = o.drafts ? (L.length === 1 ? o.drafts : []) : o.txt.trim() ? [{ title: '쓰던 글', text: o.txt }] : [];
        const d = L[0];
        return {
          ...o,
          job: null,
          drafts: [...L, ...mine].slice(0, 4),
          pick: 0,
          txt: d.text,
          th: null,
          title: d.title,
          tags: !o.tagsTouched && !A.current.defaultTags.length && d.tags ? d.tags.slice(0, MAX_TAGS) : o.tags,
          ext: A.current.onPick?.(d, o.ext) ?? o.ext,
        };
      }),
    [],
  );
  const resume = useCallback(
    async (job: string, stores: PcStore[]) => {
      if (!A.current.resume) return;
      setWriting(true);
      try {
        const L = await A.current.resume(job, stores);
        if (alive.current && L.length) applyDrafts(L);
      } catch (e) {
        A.current.toast((e as Error).message, true);
        patch({ job: null });
      } finally {
        if (alive.current) setWriting(false);
      }
    },
    [applyDrafts, patch],
  );
  useEffect(() => {
    alive.current = true;
    const d = initial ?? readDraft(a.draftKey);
    if (d) {
      const ids = new Set(a.stores.map((x) => x.id));
      const sel = only ? [a.stores[0].id] : d.sel.filter((x) => ids.has(x));
      const n = { ...d, sel, tags: d.tagsTouched || d.pid ? d.tags : a.defaultTags.length ? a.defaultTags : d.tags };
      doneRef.current = n.done ?? [];
      if (initial) base.current = JSON.stringify({ ...n, done: doneRef.current });
      setS(n);
      if (!initial) setBack(true);
      if (n.job) void resume(n.job, a.stores.filter((x) => sel.includes(x.id)));
    } else if (memo) patch({ memo });
    setReady(true);
    const urls = locals.current;
    return () => {
      alive.current = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** 올리는 중 · 다 올린 뒤에는 화면 상태를 다시 적지 않는다 */
  const hold = useRef(false);
  /** 서버에 있는 것과 같은 상태. 여기서 바뀐 것이 없으면 쓰던 글로 남기지 않는다 */
  const base = useRef<string | null>(null);
  const keep = useCallback(() => {
    if (base.current !== JSON.stringify(cur.current)) return writeDraft(A.current.draftKey, cur.current);
    clearDraft(A.current.draftKey);
    return null;
  }, []);
  const flush = useCallback(() => {
    if (!hold.current) keep();
  }, [keep]);
  const first = useRef(true);
  useEffect(() => {
    if (!ready) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      if (hold.current) return;
      const ok = keep();
      setSaved(ok === null || !hasContent(s) ? '' : ok ? 'ok' : 'fail');
    }, 400);
    return () => clearTimeout(t);
  }, [s, ready, keep]);
  useEffect(() => {
    if (!ready) return;
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [ready, flush]);
  const reset = () => {
    clearDraft(a.draftKey);
    base.current = null;
    hold.current = false;
    doneRef.current = [];
    setS(fresh());
    setBack(false);
    setSaved('');
    setTab('ig');
    setPvTab('ig');
    setPv(0);
    setOpen(null);
    setSheet(null);
    setResults([]);
  };

  /* ───── 지금 상태에서 나오는 값 ───── */
  const N = a.stores.length;
  const sel = useMemo(() => a.stores.filter((x) => s.sel.includes(x.id)), [a.stores, s.sel]);
  const multi = sel.length > 1;
  const hasImg = s.md.some((m) => m.type === 'image');
  const hasVid = s.md.some((m) => m.type === 'video');
  const can: Record<PcCh, boolean> = { ig: hasImg, reel: hasVid, story: s.md.length > 0, th: true };
  const hint: Record<PcCh, string> = {
    ig: hasImg ? '사진 · 4:5로 맞춰요' : '사진을 넣으면',
    reel: hasVid ? '첫 번째 영상' : '영상을 넣으면',
    story: s.md.length ? '첫 번째 1개 · 24시간' : '사진을 넣으면',
    th: s.md.length ? '글 + 사진' : '글만도 돼요',
  };
  const chs = CH.map((c) => c[0]).filter((c) => s.ch[c] && can[c]);
  const thOn = chs.includes('th');
  const igOn = chs.includes('ig') || chs.includes('reel');
  /** 스토리만 고름: 글이 어디에도 안 붙는다 */
  const storyOnly = chs.length > 0 && chs.every((c) => c === 'story');
  /** 스토리와 같이 올라가는 다른 방식 */
  const withStory = chs.includes('story') ? chs.filter((c) => c !== 'story') : [];
  // 고른 매장 가운데 연결된 곳이 하나라도 있는 채널만 탭 · 요약에 보인다
  const thHas = !sel.length || sel.some((x) => x.th);
  const igHas = !sel.length || sel.some((x) => x.ig);
  const both = thOn && thHas && igOn && igHas;
  const tab: 'ig' | 'th' = both ? tab0 : thOn && !(igOn && igHas) ? 'th' : 'ig';
  const targ = (x: PcStore) => chs.filter((c) => (c === 'th' ? x.th : x.ig));
  const live = sel.filter((x) => targ(x).length);
  const textOf = useCallback(
    (x: PcStore, c: 'ig' | 'th', o: PcState = s) => {
      const v = o.ov[x.id] ?? {};
      if (v[c] != null) return v[c]!;
      if (c === 'th' && o.th == null && v.ig != null) return v.ig;
      return a.fill(c === 'th' && o.th != null ? o.th : o.txt, x);
    },
    [a, s],
  );
  const tagsOf = (x: PcStore) => [...new Set(s.tags.map((t) => a.fill(t, x).replace(/\s+/g, '')))].filter(Boolean);
  const tagLine = (x: PcStore) => tagsOf(x).map((t) => `#${t}`).join(' ');
  const full = (x: PcStore, c: 'ig' | 'th') => [textOf(x, c).trim(), c === 'ig' || a.thTags ? tagLine(x) : ''].filter(Boolean).join('\n\n');
  const edited = (x: PcStore) => s.ov[x.id]?.ig != null || s.ov[x.id]?.th != null;
  const common = tab === 'th' ? (s.th ?? s.txt) : s.txt;
  const up = s.md.filter((m) => !m.id).length;
  const times = { dinner: nextAt(16, 50), lunch: nextAt(10, 30) };
  const whenDate = s.when === 'now' ? null : s.when === 'at' ? new Date(s.at) : times[s.when];
  const whenKo = (week = false) => (s.when === 'now' ? '지금 바로' : s.when === 'at' ? atKo(s.at, week) : nearKo(times[s.when]));

  /** 아직 못 올리는 이유와 그 칸 */
  const miss = ((): [string, string] | null => {
    if (up) return ['사진 · 영상을 올리는 중이에요', 'pc-s1'];
    if (writing) return ['글을 쓰고 있어요', 'pc-s3'];
    if (!sel.length) return ['올릴 매장을 골라 주세요', 'pc-s2'];
    if (!chs.length) return s.md.length ? ['올리는 방식을 골라 주세요', 'pc-s2'] : ['사진을 넣어 주세요', 'pc-s1'];
    if (!live.length) return [thOn && !chs.some((c) => c !== 'th') ? '고른 매장에 스레드 연결이 없어요' : '고른 매장에 인스타 · 스레드 연결이 없어요', 'pc-s2'];
    if (!s.md.length && s.ch.ig && !s.txt.trim() && !s.th?.trim()) return ['사진을 넣어 주세요', 'pc-s1'];
    const need = (c: 'ig' | 'th') => (c === 'ig' ? igOn : thOn);
    for (const x of live)
      for (const c of ['ig', 'th'] as const) {
        if (!need(c) || !x[c]) continue;
        const who = multi ? `${x.short} ` : '';
        if (!textOf(x, c).trim()) return [multi && s.txt.trim() ? `${who}글이 비어 있어요` : '글을 써 주세요', 'pc-s3'];
        if (c === 'th' && full(x, 'th').length > TH_MAX) return [`${who}스레드 글이 ${TH_MAX}자를 넘어요`, 'pc-s3'];
        if (c === 'ig' && full(x, 'ig').length > IG_MAX) return [`${who}인스타 글이 ${IG_MAX}자를 넘어요`, 'pc-s3'];
        if (c === 'ig' && tagCount(full(x, 'ig')) > MAX_TAGS) return [`${who}해시태그가 ${MAX_TAGS}개를 넘어요`, 'pc-s3'];
      }
    if (s.when === 'at' && !(whenDate && whenDate.getTime() > Date.now())) return ['지난 시각이에요. 다시 정해 주세요', 'when'];
    return null;
  })();

  /* ───── 사진 ───── */
  const addFiles = (L: File[]) => {
    const ok = L.filter((f) => /^(image|video)\//.test(f.type));
    if (ok.length < L.length) a.toast('사진이나 영상만 넣을 수 있어요', true);
    const room = MAX_MD - cur.current.md.length;
    if (ok.length > room) a.toast(`사진 · 영상은 ${MAX_MD}개까지 넣을 수 있어요`);
    const add = ok.slice(0, Math.max(0, room)).map((f): [File, PcMedia] => {
      const src = URL.createObjectURL(f);
      locals.current.push(src);
      return [f, { key: src, src, type: f.type.startsWith('video') ? 'video' : 'image' }];
    });
    patch((o) => ({ md: [...o.md, ...add.map((x) => x[1])] }));
    add.forEach(([f, m]) =>
      a
        .upload(f)
        .then((r) => patch((o) => ({ md: o.md.map((x) => (x.key === m.key ? { ...x, ...r } : x)) })))
        .catch((e: Error) => {
          a.toast(`${f.name}: ${e.message}`, true);
          patch((o) => ({ md: o.md.filter((x) => x.key !== m.key) }));
        }),
    );
  };
  const mv = (i: number, d: number) =>
    patch((o) => {
      const md = [...o.md];
      [md[i], md[i + d]] = [md[i + d], md[i]];
      return { md };
    });
  const openPast = () => {
    setPast(null);
    setPastSel([]);
    setSheet('past');
    a.past()
      .then(setPast)
      .catch((e: Error) => {
        a.toast(e.message, true);
        setPast([]);
      });
  };
  const drop = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      addFiles([...e.dataTransfer.files]);
    },
  };

  /* ───── 글 ───── */
  const setCommon = (v: string) =>
    patch((o) => {
      if (tab === 'th' && (both || o.th != null)) return { th: v };
      return { txt: v, drafts: o.drafts?.map((d, i) => (i === o.pick ? { ...d, text: v } : d)) ?? null };
    });
  const setOne = (id: string, v: string) =>
    patch((o) => {
      const was = o.ov[id] ?? {};
      const k = tab === 'th' && (both || o.th != null || was.th != null) ? 'th' : 'ig';
      return { ov: { ...o.ov, [id]: { ...was, [k]: v } } };
    });
  const undo = (id: string) =>
    patch((o) => {
      const ov = { ...o.ov };
      delete ov[id];
      return { ov };
    });
  const ctx = (): PcWriteCtx => ({ stores: sel, md: s.md.filter((m) => m.id), memo: s.memo.trim(), text: s.txt, channels: chs, tags: s.tags });
  const write = async () => {
    if (!sel.length) return a.toast('올릴 매장을 먼저 골라 주세요');
    if (up) return a.toast('사진 · 영상을 올리는 중이에요. 잠시 뒤에 눌러 주세요');
    if (!s.memo.trim() && !s.md.length && !s.txt.trim()) return a.toast('사진을 넣거나 무엇을 알릴지 적어 주세요');
    setWriting(true);
    try {
      const L = await a.write(ctx(), (job) => {
        patch({ job });
      });
      if (!alive.current || !L.length) return;
      const n = sel.filter(edited).length;
      applyDrafts(L);
      if (n) a.toast(`따로 고친 매장 ${n}곳의 글은 그대로 뒀어요`);
    } catch (e) {
      patch({ job: null });
      a.toast((e as Error).message, true);
    } finally {
      if (alive.current) setWriting(false);
    }
  };
  const rewrite = async (L: PcStore[]) => {
    if (again.length) return;
    setAgain(L.map((x) => x.id));
    try {
      const r = await a.rewrite({ ...ctx(), stores: L, text: common });
      const ids = L.filter((x) => r[x.id]);
      ids.forEach((x) => setOne(x.id, r[x.id]));
      if (L.length > 1) a.toast(ids.length === L.length ? `매장 ${ids.length}곳 글을 다르게 썼어요` : `${L.length}곳 중 ${ids.length}곳만 새로 썼어요`, ids.length < L.length);
    } catch (e) {
      a.toast((e as Error).message, true);
    } finally {
      setAgain([]);
    }
  };
  const pickDraft = (i: number) => {
    const d = s.drafts![i];
    patch((o) => ({ pick: i, txt: d.text, th: null, title: d.title, ext: a.onPick?.(d, o.ext) ?? o.ext }));
  };
  const setTags = (tags: string[]) => {
    patch({ tags, tagsTouched: true });
    a.onTags?.(tags);
  };
  const sort = useChipSort(s.tags, setTags);
  const tagFull = s.tags.length >= MAX_TAGS;
  /** 다 못 넣은 말은 칸에 남겨 둔다. 하나를 빼면 이어서 넣을 수 있다 */
  const tagEl = useRef<HTMLInputElement>(null);
  /** 해시태그 칸의 커서 자리에 {지역} 같은 매장 정보 낱말을 넣는다 */
  const tagVar = (k: string) => {
    const el = tagEl.current;
    const at = el?.selectionStart ?? tagIn.length;
    const end = el?.selectionEnd ?? at;
    const tok = `{${k}}`;
    setTagIn(tagIn.slice(0, at) + tok + tagIn.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + tok.length, at + tok.length);
    });
  };
  /** 태그 칩 글자: {지역} 자리는 글과 같은 색 낱말로 보인다 */
  const tagParts = (t: string) =>
    t.split(/(\{[^{}]+\})/).map((x, i) =>
      /^\{[^{}]+\}$/.test(x) ? (
        <span key={i} className="pc-tv">
          {x.slice(1, -1) === '매장' ? '매장 이름' : x.slice(1, -1)}
        </span>
      ) : (
        x
      ),
    );
  const addTag = (quiet = false) => {
    const L = [...new Set(tagIn.split(/[\s,]+/).map((t) => t.replace(/^#+/, '').trim()))].filter((t) => t && !s.tags.includes(t));
    const room = MAX_TAGS - s.tags.length;
    setTagIn(L.slice(Math.max(room, 0)).join(' '));
    if (L.length > room && !quiet) a.toast(`해시태그는 ${MAX_TAGS}개까지예요. 하나를 빼면 넣을 수 있어요`);
    if (L.length && room > 0) setTags([...s.tags, ...L.slice(0, room)]);
  };

  /* ───── 올리기 ───── */
  const connect = (x: PcStore, c: 'ig' | 'th') => {
    flush();
    a.onConnect(x, c);
  };
  const sctx = (): PcSubmitCtx => ({
    state: cur.current,
    stores: live,
    channels: chs,
    at: whenDate,
    text: (x, c) => textOf(x, c).trim(),
    tags: tagsOf,
    onPid: (pid) => {
      cur.current = { ...cur.current, pid };
      patch({ pid });
      writeDraft(a.draftKey, cur.current);
    },
    onStage: (t) => alive.current && setStage(t),
    onDone: (k) => {
      // 화면을 떠나도 남게 바로 적는다
      doneRef.current = [...doneRef.current, k];
      cur.current = { ...cur.current, done: doneRef.current };
      writeDraft(a.draftKey, cur.current);
    },
  });
  const post = async () => {
    if (stage) return;
    setSheet(null);
    setStage(s.when === 'now' ? '올리는 중' : '예약하는 중');
    hold.current = true;
    const done0 = live;
    try {
      const r = await a.submit(sctx());
      const bad = r.filter((x) => x.error).map((x) => x.id);
      if (!bad.length) clearDraft(a.draftKey);
      else {
        // 다 올라간 매장은 잊는다. 다시 고르면 새로 올리겠다는 뜻이다
        doneRef.current = doneRef.current.filter((k) => bad.some((id) => k.startsWith(`${id}:`)));
        const next = { ...cur.current, sel: bad, done: doneRef.current };
        cur.current = next;
        writeDraft(a.draftKey, next);
        if (alive.current) setS(next);
      }
      if (!alive.current) return;
      setLast({ stores: done0, when: s.when === 'now' ? null : whenKo(true), noTh: thOn });
      setResults(r);
      setSheet('done');
      if (bad.length) hold.current = false;
    } catch (e) {
      hold.current = false;
      const next = cur.current;
      writeDraft(a.draftKey, next);
      if (alive.current) setS(next);
      a.toast((e as Error).message, true);
    } finally {
      if (alive.current) setStage('');
    }
  };
  const [last, setLast] = useState<{ stores: PcStore[]; when: string | null; noTh: boolean }>({ stores: [], when: null, noTh: false });
  const go = () => {
    if (miss) {
      a.toast(miss[0]);
      if (miss[1] === 'when') return setSheet('when');
      return document.getElementById(miss[1])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (multi) setSheet('ok');
    else void post();
  };
  const serverSave = async () => {
    if (up) return a.toast('사진 · 영상을 올리는 중이에요. 잠시 뒤에 눌러 주세요');
    setStage('저장하는 중');
    const was = cur.current;
    try {
      const pid = await a.onServerSave!({ ...sctx(), stores: sel });
      // 메모 · AI 초안은 서버에 없어서, 있으면 이 기기에 계속 남긴다
      base.current = was.memo.trim() || was.drafts ? null : JSON.stringify({ ...was, pid });
      patch({ pid });
      a.toast('게시물 목록에 임시 저장했어요');
    } catch (e) {
      a.toast((e as Error).message, true);
    } finally {
      setStage('');
    }
  };

  const leave = () => {
    flush();
    a.onExit();
  };

  if (phone === null || !ready) return null;
  const ic = a.icon;
  const root = `pc is-${a.skin}${phone ? ' is-ph' : ''}`;
  const sheetIcons = { closeIcon: ic('x'), backIcon: ic('chevL') };

  /* ───── 그리기 ───── */
  const step = (n: number, t: string, done: boolean) => (
    <header>
      <span className={`pc-n${done ? ' pc-done' : ''}`}>{done ? ic('check', true) : n}</span>
      <h2>{t}</h2>
    </header>
  );
  const view = (m: PcMedia, alt: string) => (m.type === 'video' ? <video src={m.src} muted playsInline preload="metadata" /> : <img src={m.src} alt={alt} />);
  const store0 = sel[0] ?? a.stores[0];

  const photos = (
    <section className="pc-sec" id="pc-s1">
      {step(1, '사진 · 영상', s.md.length > 0)}
      {!s.md.length ? (
        <div className={`pc-drop${over ? ' is-over' : ''}`} {...drop}>
          {ic('image')}
          <b>사진이나 영상을 넣어 주세요</b>
          <span className="pc-sub">한 번 넣으면 고른 곳에 모두 써요 · {MAX_MD}개까지</span>
          <div className="pc-bs">
            <button type="button" className="pc-btn pc-d" onClick={() => file.current?.click()}>
              {ic('up', true)}사진 · 영상 올리기
            </button>
            <button type="button" className="pc-btn" onClick={openPast}>
              지난 게시물에서
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="pc-thumbs" {...drop}>
            {s.md.map((m, i) => (
              <div key={m.key} className="pc-th">
                {view(m, `${i + 1}번째 사진`)}
                <span className="pc-no">{i ? i + 1 : '대표'}</span>
                {m.type === 'video' ? <span className="pc-vd">영상</span> : null}
                {!m.id ? (
                  <span className="pc-upl" role="status" aria-label="올리는 중">
                    {ic('refresh', false, 'pc-spin')}
                  </span>
                ) : null}
                <button type="button" className="pc-x" aria-label={`${i + 1}번째 빼기`} onClick={() => patch((o) => ({ md: o.md.filter((x) => x.key !== m.key) }))}>
                  {ic('x', true)}
                </button>
                {i ? (
                  <button type="button" className="pc-mv pc-l" aria-label={`${i + 1}번째 앞으로`} onClick={() => mv(i, -1)}>
                    {ic('chevL', true)}
                  </button>
                ) : null}
                {i < s.md.length - 1 ? (
                  <button type="button" className="pc-mv pc-r" aria-label={`${i + 1}번째 뒤로`} onClick={() => mv(i, 1)}>
                    {ic('chevR', true)}
                  </button>
                ) : null}
              </div>
            ))}
            {s.md.length < MAX_MD ? (
              <button type="button" className="pc-add" onClick={() => file.current?.click()}>
                {ic('plus')}
                {s.md.length} / {MAX_MD}
              </button>
            ) : null}
          </div>
          <div className="pc-tools">
            {s.md.length < MAX_MD ? (
              <button type="button" className="pc-btn pc-sm" onClick={openPast}>
                지난 게시물에서
              </button>
            ) : null}
          </div>
          {store0 ? a.mediaTools?.(s, (v) => patch((o) => ({ ext: { ...o.ext, ...v } })), store0) : null}
        </>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => {
          const L = [...(e.target.files ?? [])];
          e.target.value = '';
          addFiles(L);
        }}
      />
    </section>
  );

  const pickStore = (x: PcStore) => (
    <Pick
      key={x.id}
      on={s.sel.includes(x.id)}
      title={x.name}
      sub={x.handle ? `@${x.handle}` : x.ig || x.th ? '연결됨' : '인스타 · 스레드 연결 필요'}
      check={ic('check')}
      onClick={() => patch((o) => ({ sel: o.sel.includes(x.id) ? o.sel.filter((v) => v !== x.id) : [...o.sel, x.id] }))}
    />
  );
  const allBtn = (cls: string) => (
    <button type="button" className={cls} onClick={() => patch({ sel: sel.length < N ? a.stores.map((x) => x.id) : [] })}>
      {sel.length < N ? '모두 고르기' : '모두 빼기'}
    </button>
  );
  // 많으면 고른 매장부터 6곳. 누를 때마다 자리가 바뀌지 않게 매장 순서대로 보인다
  const topIds = new Set([...sel, ...a.stores.filter((x) => !s.sel.includes(x.id))].slice(0, FEW).map((x) => x.id));
  const noTh = thOn ? sel.filter((x) => !x.th) : [];
  const noIg = chs.some((c) => c !== 'th') ? sel.filter((x) => !x.ig) : [];
  const noteOf = (L: PcStore[], c: 'ig' | 'th') =>
    L.length ? (
      <p className="pc-note">
        {ic('alert', true)}
        <span>
          {!only ? (L.length > 3 ? `${L.slice(0, 3).map((x) => x.short).join(', ')} 외 ${L.length - 3}곳은 ` : `${L.map((x) => x.short).join(', ')}${eun(L[L.length - 1].short)} `) : ''}
          {c === 'th' ? '스레드' : '인스타'}가 연결되지 않아 {L.some((x) => targ(x).length) ? `${c === 'th' ? '인스타' : '스레드'}에만 올라가요` : '올라가지 않아요'}.{' '}
          <a
            href="#connect"
            onClick={(e) => {
              e.preventDefault();
              connect(L[0], c);
            }}
          >
            {c === 'th' ? '스레드' : '인스타'} 연결하기
          </a>
        </span>
      </p>
    ) : null;
  const where = (
    <section className="pc-sec" id="pc-s2">
      {step(2, '올릴 곳', live.length > 0)}
      {N > 1 ? (
        <>
          <div className="pc-lab">
            매장 {sel.length} / {N}
            <span className="pc-r">{allBtn('pc-btn pc-sm pc-t')}</span>
          </div>
          <div className="pc-picks pc-st">{(N <= FEW ? a.stores : a.stores.filter((x) => topIds.has(x.id))).map(pickStore)}</div>
          {N > FEW ? (
            <button
              type="button"
              className="pc-btn"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                setFind('');
                setSheet('stores');
              }}
            >
              매장 {N}곳 모두 보기{ic('chevR', true)}
            </button>
          ) : null}
          {a.storeNote}
        </>
      ) : null}
      <div className="pc-lab">올리는 방식 · 여러 개 고를 수 있어요</div>
      <div className="pc-picks pc-ch">
        {CH.map(([c, t]) => (
          <Pick key={c} on={s.ch[c] && can[c]} disabled={!can[c]} title={t} sub={hint[c]} check={ic('check')} onClick={() => patch((o) => ({ ch: { ...o.ch, [c]: !o.ch[c] } }))} />
        ))}
      </div>
      {storyOnly ? (
        <p className="pc-note">
          {ic('alert', true)}
          <span>스토리는 글 없이 첫 번째 사진 · 영상 1개만 올라가요.</span>
        </p>
      ) : withStory.length ? (
        <p className="pc-note">
          {ic('alert', true)}
          <span>
            스토리와 함께 <b>{withStory.map((c) => CH.find((x) => x[0] === c)![1]).join(' · ')}</b>에도 올라가요. 글은 {withStory.map(chKo).join(' · ')}에만 붙고, 스토리는 사진 · 영상만 올라가요.
          </span>
        </p>
      ) : null}
      {noteOf(noIg, 'ig')}
      {noteOf(noTh, 'th')}
    </section>
  );

  const lens = sel.map((x) => (tab === 'th' ? full(x, 'th') : textOf(x, 'ig')).length);
  const maxLen = Math.max(0, ...lens);
  const shown = all || sel.length <= FEW ? sel : sel.slice(0, FEW - 1);
  const nEd = sel.filter(edited).length;
  const text = storyOnly ? (
    <section className="pc-sec" id="pc-s3">
      {step(3, '글', true)}
      <p className="pc-sub">스토리에는 글이 붙지 않아요. 글을 같이 올리려면 올리는 방식에서 인스타 피드나 스레드를 골라 주세요.</p>
    </section>
  ) : (
    <section className="pc-sec" id="pc-s3">
      {step(3, '글', !!s.txt.trim() || !!s.th?.trim())}
      <div className="pc-aibox">
        <input
          className="pc-in"
          aria-label="무엇을 알릴까요"
          placeholder="무엇을 알릴까요? 예: 신메뉴 매운 갈비찜"
          value={s.memo}
          maxLength={500}
          onChange={(e) => patch({ memo: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && !writing) void write();
          }}
        />
        <button type="button" className="pc-btn pc-d pc-lg" disabled={writing} onClick={() => void write()}>
          {writing ? ic('refresh', false, 'pc-spin') : ic('ai')}
          {writing ? '쓰는 중' : s.drafts ? '다시 쓰기' : 'AI로 쓰기'}
        </button>
      </div>
      {!s.drafts && !writing ? (
        <div className="pc-chips">
          {IDEAS.map((t) => (
            <button key={t} type="button" className="pc-chip" aria-pressed={s.memo === t} onClick={() => patch({ memo: t })}>
              {t}
            </button>
          ))}
        </div>
      ) : null}
      {writing ? (
        <div className="pc-load" role="status">
          <b style={{ fontWeight: 600 }}>{multi ? `매장 ${sel.length}곳에 올릴 글을 쓰고 있어요` : '글을 쓰고 있어요'}</b>
          <span className="pc-sub">{a.writeNote}</span>
        </div>
      ) : (
        <>
          <div className="pc-trow">
            {s.drafts && s.drafts.length > 1 ? (
              <div className={`pc-seg${both ? '' : ' pc-full'}`} role="tablist" aria-label="초안">
                {s.drafts.map((d, i) => (
                  <button key={i} type="button" role="tab" title={d.title} aria-selected={s.pick === i} onClick={() => pickDraft(i)}>
                    {d.title === '쓰던 글' ? d.title : `초안 ${i + 1}`}
                  </button>
                ))}
              </div>
            ) : null}
            {both ? (
              <div className="pc-seg pc-r" role="tablist" aria-label="글 종류">
                {(['ig', 'th'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="tab"
                    aria-selected={tab === c}
                    onClick={() => {
                      setTab(c);
                      setPvTab(c);
                    }}
                  >
                    {c === 'ig' ? '인스타' : '스레드'}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <VarEditor
            ref={ed}
            value={common}
            vars={a.vars}
            one={!multi}
            show={(k) => (multi ? (k === '매장' ? '매장 이름' : k) : store0 ? a.fill(`{${k}}`, store0) || k : k)}
            onChange={setCommon}
            label={multi ? '공통 글' : '올릴 글'}
            placeholder="직접 쓰거나 AI로 채워 보세요"
          />
          <div className="pc-meta">
            <span className={tab === 'th' && maxLen > TH_MAX ? 'pc-bad' : undefined}>
              {multi ? '가장 긴 매장 ' : ''}
              {maxLen}
              {tab === 'th' ? ` / ${TH_MAX}` : ''}자{tab === 'th' && maxLen > TH_MAX ? ` · 스레드는 ${TH_MAX}자까지예요` : ''}
            </span>
            {tab === 'th' && both ? (
              s.th == null ? (
                <span>인스타 글과 같아요. 고치면 스레드만 바뀌어요</span>
              ) : (
                <button type="button" className="pc-btn pc-sm pc-t" onClick={() => patch({ th: null })}>
                  인스타 글과 같게
                </button>
              )
            ) : null}
            {multi ? (
              <button type="button" className="pc-varb" aria-expanded={vars} onMouseDown={(e) => e.preventDefault()} onClick={() => setVars(!vars)}>
                매장 정보 넣기
                {ic('chevD', true)}
              </button>
            ) : null}
          </div>
          {multi && vars ? (
            <div className="pc-varp">
              <p className="pc-sub">매장마다 알맞은 말로 바뀌어요</p>
              <div>
                {a.vars.map((v) => (
                  <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => ed.current?.insert(v)}>
                    {v === '매장' ? '매장 이름' : v}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="pc-grp">
            <h3>해시태그</h3>
            <span>
              {s.tags.length} / {MAX_TAGS}
            </span>
          </div>
          {tab === 'th' && !a.thTags ? <p className="pc-sub pc-grps">인스타 글에만 붙어요</p> : null}
          <div className="pc-tags">
            {s.tags.map((t, i) => (
              <span key={t} className={`pc-tag pc-mvt${sort.dragging === i ? ' is-drag' : ''}`} tabIndex={s.tags.length > 1 ? 0 : undefined} title={s.tags.length > 1 ? '끌어서 순서를 바꿀 수 있어요' : undefined} {...sort.bind(i)}>
                #{multi || !store0 ? tagParts(t) : a.fill(t, store0)}
                <button type="button" data-chip-x="" aria-label={`${t.replace(/[{}]/g, '')} 빼기`} onClick={() => setTags(s.tags.filter((_, k) => k !== i))}>
                  {ic('x', true)}
                </button>
              </span>
            ))}
          </div>
          {/* 5개가 차도 칸은 숨기지 않는다 (2026-12-30 결정). 넘친 말은 칸에 남는다 */}
          <div className="pc-tagadd">
            <input
              ref={tagEl}
              className="pc-tagin"
              placeholder="해시태그를 적고 엔터"
              aria-label="해시태그 넣기"
              value={tagIn}
              enterKeyHint="done"
              onChange={(e) => setTagIn(e.target.value)}
              onBlur={() => addTag(true)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== ',')) return;
                e.preventDefault();
                addTag();
              }}
            />
            {tagIn.trim() ? (
              <button type="button" className="pc-btn pc-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => addTag()}>
                넣기
              </button>
            ) : null}
          </div>
          {tagFull ? <p className="pc-sub">하나를 빼면 다른 해시태그를 넣을 수 있어요</p> : null}
          {multi && a.vars.length ? (
            <div className="pc-varp pc-tagvars">
              <p className="pc-sub">해시태그에 넣으면 매장마다 알맞은 말로 바뀌어요 (예: #지역맛집 → #안성맛집)</p>
              <div>
                {a.vars.map((v) => (
                  <button key={v} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => tagVar(v)}>
                    {v === '매장' ? '매장 이름' : v}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {multi && common.trim() ? (
            <>
              <div className="pc-grp">
                <h3>매장별 글</h3>
                <span>
                  {sel.length}곳{nEd ? ` · ${nEd}곳 따로 고침` : ''}
                </span>
                <span className="pc-r">
                  <button type="button" className="pc-btn pc-sm" disabled={again.length > 0} onClick={() => void rewrite(sel)}>
                    {again.length > 1 ? ic('refresh', true, 'pc-spin') : ic('ai', true)}
                    {again.length > 1 ? '쓰는 중' : '매장마다 다르게'}
                  </button>
                </span>
              </div>
              <p className="pc-sub">
                다르게 쓸 매장만 눌러서 고치세요.
                {a.rewriteNote ? ` ${a.rewriteNote(sel.length)}` : ''}
              </p>
              <ul className="pc-sl">
                {shown.map((x) => {
                  const o = open === x.id;
                  const t = textOf(x, tab);
                  const off = !x[tab];
                  return (
                    <li key={x.id} className={o ? 'pc-open' : undefined}>
                      <button
                        type="button"
                        className="pc-row"
                        aria-expanded={o}
                        onClick={() => {
                          setOpen(o ? null : x.id);
                          setPv(sel.indexOf(x));
                        }}
                      >
                        <span className="pc-av">{x.short.slice(0, 1)}</span>
                        <span className="pc-t">
                          <span className="pc-nm">
                            <span>{x.name}</span>
                            <span className={`pc-bd${edited(x) && !off ? ' pc-e' : ''}`}>{off ? `${tab === 'th' ? '스레드' : '인스타'} 연결 없음` : edited(x) ? '따로 고침' : '공통 글'}</span>
                          </span>
                          {!o ? <span className="pc-p">{off ? (targ(x).length ? `${tab === 'th' ? '인스타' : '스레드'}에만 올라가요` : '올라가지 않아요') : t.replace(/\n+/g, ' ')}</span> : null}
                        </span>
                        {ic('chevD')}
                      </button>
                      {o ? (
                        <div className="pc-edit">
                          <textarea className="pc-ta" rows={6} aria-label={`${x.name} 글`} value={t} onChange={(e) => setOne(x.id, e.target.value)} />
                          <div className="pc-as">
                            <button type="button" className="pc-btn pc-sm" disabled={again.length > 0} onClick={() => void rewrite([x])}>
                              {again.includes(x.id) ? ic('refresh', true, 'pc-spin') : ic('ai', true)}
                              {again.includes(x.id) ? '쓰는 중' : '이 매장만 다시 쓰기'}
                            </button>
                            {edited(x) ? (
                              <button type="button" className="pc-btn pc-sm pc-t" onClick={() => undo(x.id)}>
                                공통 글로 되돌리기
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {shown.length < sel.length ? (
                <button type="button" className="pc-btn" style={{ width: '100%', marginTop: 12 }} onClick={() => setAll(true)}>
                  나머지 {sel.length - shown.length}곳 보기
                </button>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </section>
  );

  const card = () => {
    if (!sel.length) return <p className="pc-sub">매장을 고르면 보여요.</p>;
    if (a.preview) {
      const all = s.md.map((m) => ({ url: m.src, type: m.type }));
      const on = chs.length ? chs : (['ig'] as PcCh[]);
      return a.preview(
        sel.map((x) => ({
          id: x.id,
          name: x.name,
          handle: x.handle || x.name,
          posts: on
            .filter((c) => (c === 'th' ? x.th : x.ig))
            .map((c) => {
              const k = c === 'th' ? 'th' : 'ig';
              const t = textOf(x, k).trim();
              const tg = c !== 'th' || a.thTags ? tagLine(x) : '';
              const vid = all.filter((m) => m.type === 'video');
              return {
                ch: c,
                text: c === 'story' ? '' : t && tg ? `${t}\n\n${tg}` : t,
                media: c === 'story' ? all.slice(0, 1) : c === 'reel' ? vid.slice(0, 1) : c === 'ig' ? all.filter((m) => m.type === 'image') : all,
              };
            }),
        })),
        { at: Math.min(pv, sel.length - 1), ch: pvTab === 'th' ? 'th' : pvCh },
        (at, c) => {
          setPv(at);
          if (!c) return;
          setPvTab(c === 'th' ? 'th' : 'ig');
          if (c !== 'th') setPvCh(c);
        },
      );
    }
    const i = Math.min(pv, sel.length - 1);
    const x = sel[i];
    const thV = thOn && thHas;
    const igV = igHas && chs.some((k) => k !== 'th');
    const c: 'ig' | 'th' = !thV ? 'ig' : !igV ? 'th' : pvTab;
    const th = c === 'th';
    const t = textOf(x, c).trim();
    const m = s.md[0];
    const who = x.handle || x.name;
    const tags = !th || a.thTags ? tagLine(x) : '';
    const head = (
      <div className="pc-h">
        <span className="pc-av">{who.slice(0, 1).toUpperCase()}</span>
        <span>{who}</span>
      </div>
    );
    const image =
      m || !th ? (
        <div className="pc-im">
          {m ? (a.cover?.(s, x) ?? view(m, '')) : ic('image')}
          {s.md.length > 1 ? <span className="pc-cnt">1/{s.md.length}</span> : null}
        </div>
      ) : null;
    const tx = (
      <p className="pc-tx">
        {!th ? <b>{who} </b> : null}
        {t || <em>글이 여기 보여요</em>}
        {t && tags ? (
          <>
            {'\n\n'}
            <i>{tags}</i>
          </>
        ) : null}
      </p>
    );
    const icons = (
      <div className="pc-ic" aria-hidden="true">
        {ic('heart')}
        {ic('reply')}
        {ic('send')}
        {th ? null : ic('save')}
      </div>
    );
    return (
      <>
        {sel.length > 1 ? (
          <div className="pc-pvs">
            <button type="button" aria-label="이전 매장" onClick={() => setPv((i - 1 + sel.length) % sel.length)}>
              {ic('chevL', true)}
            </button>
            <span>
              {x.name}{' '}
              <span style={{ color: 'var(--pc-ink2)' }}>
                {i + 1}/{sel.length}
              </span>
            </span>
            <button type="button" aria-label="다음 매장" onClick={() => setPv((i + 1) % sel.length)}>
              {ic('chevR', true)}
            </button>
          </div>
        ) : null}
        <div className="pc-pvh">
          <div className="pc-seg" role="tablist" aria-label="미리보기">
            {(['ig', 'th'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={c === k} disabled={k === 'th' ? !thV : c === 'th' && !igV} onClick={() => setPvTab(k)}>
                {k === 'ig' ? '인스타' : '스레드'}
              </button>
            ))}
          </div>
        </div>
        {!x[c] ? (
          <p className="pc-sub">이 매장은 {th ? '스레드' : '인스타'}가 연결되지 않아 올라가지 않아요.</p>
        ) : th ? (
          <div className="pc-card pc-thr">
            {head}
            {tx}
            {image}
            {icons}
          </div>
        ) : (
          <div className="pc-card">
            {head}
            {image}
            {icons}
            {tx}
          </div>
        )}
      </>
    );
  };

  const n = live.length;
  const bar = (
    <div className="pc-bar">
      <div className="pc-in2">
        <p className="pc-sum">
          {miss ? (
            miss[0]
          ) : (
            <>
              <b>{n > 1 ? `매장 ${n}곳` : live[0]?.name}</b> · {chs.filter((c) => (c === 'th' ? thHas : igHas)).map(chKo).join(', ')}
            </>
          )}
        </p>
        <div className="pc-g">
          <button type="button" className="pc-btn pc-lg" aria-haspopup="dialog" disabled={!!stage} onClick={() => setSheet('when')}>
            {ic('clock')}
            {whenKo()}
            {ic('chevD', true)}
          </button>
          <button type="button" className="pc-btn pc-lg pc-p" disabled={!!stage} aria-live="polite" onClick={go}>
            {stage || (s.ext.sched && s.when !== 'now' ? '수정 저장' : s.when === 'now' ? (n > 1 ? `${n}곳에 올리기` : '올리기') : n > 1 ? `${n}곳에 예약하기` : '예약하기')}
          </button>
        </div>
      </div>
    </div>
  );

  const nc = (x: PcStore, on: boolean) =>
    on && !x.th ? (
      <span className="pc-nc">
        {ic('alert', true)}스레드 연결 안 됨
        <button type="button" onClick={() => connect(x, 'th')}>
          연결하기
        </button>
      </span>
    ) : null;
  const opt = (k: PcState['when'], t: string, sub: string) => (
    <button
      key={k}
      type="button"
      className="pc-opt"
      aria-pressed={s.when === k}
      onClick={() => {
        if (k !== 'at') return patch({ when: k });
        const v = okAt(s.at || atStr(nextAt(11, 30)));
        setCal({ v, ym: v.slice(0, 7) });
        setSheet('cal');
      }}
    >
      <span>
        {t}
        {sub ? <small>{sub}</small> : null}
      </span>
      {s.when === k ? ic('check') : k === 'at' ? ic('chevR', false, 'pc-go') : null}
    </button>
  );
  const near = (['dinner', 'lunch'] as const).slice().sort((p, q) => times[p].getTime() - times[q].getTime());
  const failed = results.filter((r) => r.error);
  const exit = () => {
    setSheet(null);
    a.onExit();
  };

  const sheets = (
    <>
      {sheet === 'when' ? (
        <Sheet
          cls={root}
          title="언제 올릴까요?"
          onClose={() => setSheet(null)}
          {...sheetIcons}
          foot={
            <button type="button" className="pc-btn pc-lg pc-p" onClick={() => setSheet(null)}>
              {whenKo()}
              {s.when === 'now' ? '' : '에'} 올리기로 정하기
            </button>
          }
        >
          {opt('now', '지금 바로', '')}
          {near.map((k) => opt(k, k === 'dinner' ? '저녁 전' : '점심 전', nearKo(times[k])))}
          {opt('at', '날짜 · 시간 정하기', s.when === 'at' ? atKo(s.at, true) : '')}
        </Sheet>
      ) : null}
      {sheet === 'cal' ? (
        <Sheet
          cls={root}
          wide
          title="날짜 · 시간 정하기"
          back={() => setSheet('when')}
          onClose={() => setSheet(null)}
          {...sheetIcons}
          foot={
            <button
              type="button"
              className="pc-btn pc-lg pc-p"
              onClick={() => {
                patch({ when: 'at', at: okAt(cal.v) });
                setSheet(null);
              }}
            >
              {atKo(cal.v, true)}
              {cal.v.endsWith('00') ? '로' : '으로'} 정하기
            </button>
          }
        >
          <WhenPicker value={cal.v} month={cal.ym} onChange={(v) => setCal((o) => ({ ...o, v }))} onMonth={(ym) => setCal((o) => ({ ...o, ym }))} icon={(k) => ic(k)} />
        </Sheet>
      ) : null}
      {sheet === 'stores' ? (
        <Sheet
          cls={root}
          wide
          title={`올릴 매장 ${sel.length}곳`}
          onClose={() => setSheet(null)}
          {...sheetIcons}
          foot={
            <>
              {allBtn('pc-btn pc-lg')}
              <button type="button" className="pc-btn pc-lg pc-p" onClick={() => setSheet(null)}>
                {sel.length}곳 고르기
              </button>
            </>
          }
        >
          <input className="pc-in" placeholder="매장 이름이나 계정으로 찾기" aria-label="매장 찾기" style={{ marginBottom: 12 }} value={find} onChange={(e) => setFind(e.target.value)} />
          <div className="pc-picks pc-st">{a.stores.filter((x) => !find.trim() || `${x.name} ${x.handle}`.toLowerCase().includes(find.trim().toLowerCase().replace(/^@/, ''))).map(pickStore)}</div>
        </Sheet>
      ) : null}
      {sheet === 'pv' ? (
        <Sheet cls={root} title="미리보기" onClose={() => setSheet(null)} {...sheetIcons}>
          {card()}
        </Sheet>
      ) : null}
      {sheet === 'past' ? (
        <Sheet
          cls={root}
          wide
          title="지난 게시물에서 고르기"
          onClose={() => setSheet(null)}
          {...sheetIcons}
          foot={
            <button
              type="button"
              className="pc-btn pc-lg pc-p"
              disabled={!pastSel.length}
              onClick={() => {
                const L = pastSel.map((k) => past!.find((x) => x.key === k)!).filter((x) => !s.md.some((m) => m.id === x.id));
                patch((o) => ({ md: [...o.md, ...L].slice(0, MAX_MD) }));
                setSheet(null);
              }}
            >
              {pastSel.length ? `${pastSel.length}개 넣기` : '넣을 사진을 골라 주세요'}
            </button>
          }
        >
          {!past ? (
            <p className="pc-sub" role="status">
              불러오는 중이에요
            </p>
          ) : !past.length ? (
            <p className="pc-sub">지난 게시물에 쓴 사진이 아직 없어요. 새로 올리면 다음부터 여기서 고를 수 있어요.</p>
          ) : (
            <div className="pc-past">
              {past.map((m, i) => {
                const at = pastSel.indexOf(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={at >= 0}
                    aria-label={`지난 ${m.type === 'video' ? '영상' : '사진'} ${i + 1}`}
                    onClick={() => {
                      if (at >= 0) return setPastSel(pastSel.filter((k) => k !== m.key));
                      if (pastSel.length >= MAX_MD - s.md.length) return a.toast(`${MAX_MD - s.md.length}개까지 더 넣을 수 있어요`);
                      setPastSel([...pastSel, m.key]);
                    }}
                  >
                    {view(m, '')}
                    {at >= 0 ? <span className="pc-no">{at + 1}</span> : null}
                  </button>
                );
              })}
            </div>
          )}
        </Sheet>
      ) : null}
      {sheet === 'ok' ? (
        <Sheet
          cls={root}
          title={s.ext.sched && s.when !== 'now' ? `매장 ${n}곳 예약을 이렇게 바꿀까요?` : `매장 ${n}곳에 ${s.when === 'now' ? '올릴까요' : '예약할까요'}?`}
          onClose={() => setSheet(null)}
          {...sheetIcons}
          foot={
            <>
              <button type="button" className="pc-btn pc-lg" onClick={() => setSheet(null)}>
                더 고치기
              </button>
              <button type="button" className="pc-btn pc-lg pc-p" onClick={() => void post()}>
                {s.when === 'now' ? '올리기' : s.ext.sched ? '수정 저장' : '예약하기'}
              </button>
            </>
          }
        >
          <div className="pc-big">
            <span>언제</span>
            <span>{whenKo(true)}</span>
          </div>
          <ul className="pc-cf">
            {sel.map((x) => (
              <li key={x.id}>
                <div>
                  <span className="pc-nl">
                    {x.name}
                    {edited(x) ? <span className="pc-bd pc-e">따로 고침</span> : null}
                  </span>
                  {nc(x, thOn)}
                </div>
                <span>{targ(x).map(chKo).join(', ') || '올라가지 않아요'}</span>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}
      {sheet === 'done' ? (
        <Sheet
          cls={root}
          title={failed.length ? `${failed.length}곳에 올리지 못했어요` : last.when ? (s.ext.sched ? '예약 게시물을 수정했어요' : '예약했어요') : '올리고 있어요'}
          onClose={failed.length ? () => setSheet(null) : exit}
          {...sheetIcons}
          foot={
            failed.length ? (
              <>
                <button type="button" className="pc-btn pc-lg" onClick={() => setSheet(null)}>
                  고치기
                </button>
                <button type="button" className="pc-btn pc-lg pc-p" onClick={() => void post()}>
                  다시 올리기
                </button>
              </>
            ) : (
              <>
                <button type="button" className="pc-btn pc-lg" onClick={reset}>
                  새 글 쓰기
                </button>
                <button type="button" className="pc-btn pc-lg pc-p" onClick={exit}>
                  게시물 보기
                </button>
              </>
            )
          }
        >
          <p className="pc-sub" style={{ marginBottom: 12 }}>
            {failed.length
              ? '올라간 곳은 다시 올라가지 않아요. 못 올린 곳만 다시 올려요.'
              : last.when
                ? '게시물 목록에서 예약을 확인하고 취소할 수 있어요.'
                : '화면을 닫아도 계속 올라가요. 다 올라갔는지는 게시물 목록에서 볼 수 있어요.'}
          </p>
          <ul className="pc-cf">
            {last.stores.map((x) => {
              const r = results.find((v) => v.id === x.id);
              return (
                <li key={x.id}>
                  <div>
                    {x.name}
                    {r?.error ? <p className="pc-err">{r.error}</p> : nc(x, last.noTh)}
                  </div>
                  <span className={r?.error ? 'pc-bad' : undefined}>{r?.error ? '못 올렸어요' : (last.when ?? '올리는 중')}</span>
                </li>
              );
            })}
          </ul>
        </Sheet>
      ) : null}
    </>
  );

  const page = (
    <div className={root}>
      <div className="pc-main">
        <div className="pc-scroll">
          <div className="pc-wrap">
            <div className="pc-head">
              {phone ? (
                <button type="button" className="pc-back" aria-label="닫기" onClick={leave}>
                  {ic('x')}
                </button>
              ) : null}
              <h1>{s.ext.sched ? '예약 게시물 수정' : s.pid ? '게시글 수정' : '게시글 만들기'}</h1>
              <span className="pc-saved" role="status">
                {saved === 'ok' ? (
                  <>
                    {ic('check', true)}
                    {phone ? '저장됨' : '자동 저장됨'}
                  </>
                ) : saved === 'fail' ? (
                  '이 기기에 저장하지 못했어요'
                ) : null}
              </span>
              {/* 예약된 것을 고칠 때는 임시 저장을 두지 않는다 (서버가 예약을 푼다) */}
              {a.onServerSave && !s.ext.sched ? (
                <button type="button" className={`pc-btn pc-sm${phone ? ' pc-t' : ''}`} disabled={!!stage} onClick={() => void serverSave()}>
                  임시 저장
                </button>
              ) : null}
              {phone ? null : (
                <button type="button" className="pc-btn pc-sm" onClick={leave}>
                  나가기
                </button>
              )}
              <button type="button" className="pc-btn pc-sm pc-t pc-pv" onClick={() => setSheet('pv')}>
                미리보기
              </button>
            </div>
            <div className="pc-col">
              {back ? (
                <div className="pc-back2" style={{ marginBottom: phone ? undefined : 0 }}>
                  <span>쓰던 글을 불러왔어요. 이어서 쓰면 돼요</span>
                  <button type="button" className="pc-btn pc-sm" onClick={() => (a.onNew ? a.onNew() : window.confirm('쓰던 글을 지우고 새로 쓸까요? 지우면 되돌릴 수 없어요.') && reset())}>
                    새로 쓰기
                  </button>
                </div>
              ) : null}
              {a.notice}
              {photos}
              {where}
              {text}
            </div>
            <aside className="pc-aside">
              <div>{card()}</div>
            </aside>
          </div>
        </div>
        {bar}
      </div>
      {sheets}
    </div>
  );
  return phone ? createPortal(page, document.body) : page;
}
