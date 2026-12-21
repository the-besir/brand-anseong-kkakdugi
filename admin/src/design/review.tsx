'use client';

import './review.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { DEV, useSkin } from './skin';
import { useUrlParam } from './url-param';
import { OPTIONS } from './options';

/**
 * 시안 검토 막대 (2026-12-19). 사용자: '페이지마다 내가 확인해서 저장하고 다른 페이지 넘어가는 식으로'.
 *  - 화면마다 메모를 남기고(원하면 '위치 찍기'로 화면 위 자리를 눌러 표시), '이 화면 끝 · 다음'으로 넘어간다
 *  - 메모가 없으면 '괜찮음', 있으면 '고칠 것 있음'으로 적힌다. 위 칸 줄을 누르면 그 화면으로 바로 간다
 *  - 저장: 개발 서버의 /hq/dev-review → design-references/krea-mood/검토/review.json · 검토.md
 *    (저장 주소가 없는 빌드에서는 이 브라우저에만 남는다)
 *  - 개발 모드에서 2차 시안을 볼 때만 보인다
 */
export const REVIEW_PAGES = [
  ['/', '대시보드'],
  ['/brief', '오늘의 브리핑'],
  ['/ai', 'AI 비서'],
  ['/cal', '캘린더'],
  ['/stores', '매장'],
  ['/sales', '매출'],
  ['/logi', '물류 · 발주'],
  ['/mkt', '마케팅'],
  ['/sv', '매장 점검'],
  ['/notice', '점주 소통'],
  ['/open', '가맹 개설'],
  ['/contract', '계약서'],
  ['/area', '상권 분석'],
  ['/comp', '경쟁 · 배달'],
  ['/acct', '회계'],
  ['/approvals', '승인함'],
  ['/routines', '루틴'],
  ['/conn', '연동'],
  ['/settings', '계정 관리'],
  ['/me', '마이페이지'],
] as const;

type Spot = { sel: string; x: number; y: number; w: number; h: number; text: string };
/** fix: 지난 차례 메모에 Claude 가 적은 '고친 것' */
type Memo = { id: string; text: string; tab: string; tabLabel?: string; spot?: Spot; opts: Record<string, string>; at: string; fix?: string };
type Status = '' | 'ok' | 'fix';
/** prev: 지난 차례 메모 (다시 볼 때 무엇을 말했고 무엇을 고쳤는지 같이 보인다) */
type PageRec = { label: string; status: Status; memos: Memo[]; at?: string; prev?: Memo[] };
type Data = { updated?: string; order?: string[]; round?: number; pages: Record<string, PageRec> };

const API = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/dev-review`;
const LS = 'tb.review';
const LS_OPEN = 'tb.review.open';
const now = () => {
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
};
const ALL = REVIEW_PAGES.map((p) => p[0] as string);
/** 차례마다 고친 화면만 다시 볼 때 쓰는 하위 화면 이름 (review.json 의 order 에 넣으면 그 화면들만 돈다) */
const EXTRA: Record<string, string> = {
  '/mkt/post': '마케팅 · 전 매장 게시물',
  '/mkt/reply': '마케팅 · 댓글 관리',
  '/mkt/links': '마케팅 · 매장 링크',
  '/mkt/acct': '마케팅 · 계정 관리',
  '/more': '더보기 (아래 탭)',
};
const labelOf = (p: string) => REVIEW_PAGES.find((x) => x[0] === p)?.[1] ?? EXTRA[p] ?? p;

/** 지금 화면에 걸린 선택지 값 (메모를 남길 때 어떤 시안을 보고 있었는지 같이 적는다) */
function optsHere(path: string): Record<string, string> {
  const q = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const k of Object.keys(OPTIONS)) {
    const o = OPTIONS[k];
    if (o.at !== '*' && o.at !== path) continue;
    let v = q.get(k);
    if (!v) {
      try {
        v = localStorage.getItem(`tb.opt.${k}`);
      } catch {}
    }
    out[k] = o.pick.some((p) => p[0] === v) ? (v as string) : o.pick[0][0];
  }
  return out;
}

/** 눌러 고른 자리를 다시 찾을 수 있게 짧은 경로로 적는다 */
function selOf(el: Element): string {
  const parts: string[] = [];
  let e: Element | null = el;
  while (e && e !== document.body && parts.length < 5) {
    if (e.id) {
      parts.unshift(`#${CSS.escape(e.id)}`);
      break;
    }
    const cls = [...e.classList].filter((c) => !c.startsWith('is-')).slice(0, 2);
    let s = e.tagName.toLowerCase() + cls.map((c) => `.${CSS.escape(c)}`).join('');
    const p: Element | null = e.parentElement;
    if (p) {
      const tag = e.tagName;
      const same = [...p.children].filter((c) => c.tagName === tag && cls.every((k) => c.classList.contains(k)));
      if (same.length > 1) s += `:nth-child(${[...p.children].indexOf(e) + 1})`;
    }
    parts.unshift(s);
    e = p;
  }
  return parts.join(' > ');
}

/** 지금 고른 탭 이름 (화면마다 탭 모양이 달라 보이는 것 중 첫 번째) */
function tabLabel(): string {
  const el = document.querySelector(
    '.tb-main [role="tab"][aria-selected="true"], .tb-main nav [aria-current="page"], .tb-main .tb-tabs [aria-pressed="true"]',
  );
  return el?.textContent?.trim().slice(0, 24) ?? '';
}

export function ReviewBar() {
  const skin = useSkin();
  if (!DEV || skin !== 'n') return null;
  return <Bar />;
}

function Bar() {
  const path = usePathname();
  const router = useRouter();
  const tab = useUrlParam('tab');
  const [data, setData] = useState<Data>({ pages: {} });
  const [mode, setMode] = useState<'file' | 'local' | 'wait'>('wait');
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState('');
  const [spot, setSpot] = useState<Spot | null>(null);
  const [picking, setPicking] = useState(false);
  const [hl, setHl] = useState<DOMRect | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [, tick] = useState(0);
  const loaded = useRef(false);

  // 불러오기: 파일 → 없으면 이 브라우저. 다른 곳(Claude 가 다음 차례를 준비하는 등)에서 파일이 바뀔 수 있으니
  // 화면으로 돌아올 때마다 다시 읽는다 (3차 검토 때 오래된 내용이 새 파일을 덮어쓴 일이 있었다)
  const base = useRef<string | undefined>(undefined);
  const pull = useCallback(
    () =>
      fetch(API)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: Data) => {
          const next = d?.pages ? d : { pages: {} };
          base.current = next.updated;
          setData(next);
          setMode('file');
        }),
    [],
  );
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(LS_OPEN) !== '0');
    } catch {}
    pull()
      .catch(() => {
        try {
          const v = localStorage.getItem(LS);
          if (v) setData(JSON.parse(v));
        } catch {}
        setMode('local');
      })
      .finally(() => (loaded.current = true));
    const back = () => document.visibilityState === 'visible' && pull().catch(() => {});
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [pull]);

  /** 파일이 그새 바뀌었으면(409) 파일 쪽을 바탕으로, 이 화면에서 새로 남긴 메모 · 확인만 얹는다 */
  const merge = (srv: Data, mine: Data): Data => {
    const pages = { ...srv.pages };
    for (const [p, r] of Object.entries(mine.pages)) {
      const s0 = pages[p];
      if (!s0) {
        pages[p] = r;
        continue;
      }
      const seen = new Set([...s0.memos, ...(s0.prev ?? [])].map((m) => m.id));
      const add = r.memos.filter((m) => !seen.has(m.id));
      const changed = add.length || (r.at && (!s0.at || r.at > s0.at));
      if (!changed) continue;
      const memos = [...s0.memos, ...add];
      pages[p] = { ...s0, memos, status: r.status ? (memos.length ? 'fix' : 'ok') : s0.status, at: r.at ?? s0.at };
    }
    return { ...srv, pages };
  };

  const save = useCallback(
    (next: Data) => {
      const d = { ...next, updated: now(), order: next.order?.length ? next.order : ALL };
      setData(d);
      try {
        localStorage.setItem(LS, JSON.stringify(d));
      } catch {}
      if (mode === 'local') return;
      const post = (body: Data, retry: boolean): Promise<void> =>
        fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, base: base.current }) }).then(async (r) => {
          if (r.status === 409 && retry) {
            const srv = (await r.json()) as Data;
            const m = { ...merge(srv, body), updated: now(), order: d.order };
            base.current = srv.updated;
            setData(m);
            return post(m, false);
          }
          if (r.ok) base.current = body.updated;
          setMode(r.ok ? 'file' : 'local');
        });
      post(d, true).catch(() => setMode('local'));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode],
  );

  // 이번 차례에 볼 화면: 파일에 order 가 있으면 그 화면들만 (고친 화면만 다시 보는 차례), 없으면 전체
  const order = data.order?.length ? data.order : ALL;
  const known = order.includes(path);
  const rec: PageRec = data.pages[path] ?? { label: labelOf(path), status: '', memos: [] };
  const idx = order.indexOf(path);
  const done = order.filter((p) => data.pages[p]?.status).length;
  const fixes = order.filter((p) => data.pages[p]?.status === 'fix').length;

  const putRec = (r: PageRec) => save({ ...data, pages: { ...data.pages, [path]: { ...r, label: data.pages[path]?.label ?? labelOf(path), at: now() } } });

  const addMemo = () => {
    const text = draft.trim();
    if (!text) return null;
    const m: Memo = {
      id: Math.random().toString(36).slice(2, 8),
      text,
      tab,
      tabLabel: tabLabel(),
      spot: spot ?? undefined,
      opts: optsHere(path),
      at: now(),
    };
    setDraft('');
    setSpot(null);
    return m;
  };
  const keep = () => {
    const m = addMemo();
    if (m) putRec({ ...rec, status: 'fix', memos: [...rec.memos, m] });
  };
  const remove = (id: string) => {
    const memos = rec.memos.filter((m) => m.id !== id);
    putRec({ ...rec, memos, status: rec.status && (memos.length ? 'fix' : 'ok') });
  };
  const go = (p: string) => {
    setPicking(false);
    setSpot(null);
    router.push(p);
    window.scrollTo(0, 0);
  };
  const finish = () => {
    const m = addMemo();
    const memos = m ? [...rec.memos, m] : rec.memos;
    putRec({ ...rec, memos, status: memos.length ? 'fix' : 'ok' });
    const next = order.slice(idx + 1).find((p) => !data.pages[p]?.status) ?? order[idx + 1];
    if (next) go(next);
  };

  // 위치 찍기: 마우스를 올린 덩어리에 테두리, 누르면 그 자리를 메모에 붙인다 (Esc 로 취소)
  useEffect(() => {
    if (!picking) return;
    const root = document.documentElement;
    root.classList.add('tb-rv-picking');
    const skip = (t: EventTarget | null) => !(t instanceof Element) || !!t.closest('.tb-rv, .tb-optp, .tb-skinsw, .tb-note-count');
    const move = (e: MouseEvent) => setHl(skip(e.target) ? null : (e.target as Element).getBoundingClientRect());
    const click = (e: MouseEvent) => {
      if (skip(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const el = e.target as Element;
      const r = el.getBoundingClientRect();
      setSpot({
        sel: selOf(el),
        x: Math.round(r.left + window.scrollX),
        y: Math.round(r.top + window.scrollY),
        w: Math.round(r.width),
        h: Math.round(r.height),
        text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
      });
      setPicking(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPicking(false);
    document.addEventListener('mousemove', move, true);
    document.addEventListener('click', click, true);
    document.addEventListener('keydown', key);
    return () => {
      root.classList.remove('tb-rv-picking');
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('keydown', key);
      setHl(null);
    };
  }, [picking]);

  // 표시 점은 화면 크기가 바뀌면 다시 놓는다
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);

  /** 저장된 자리: 그 덩어리를 다시 찾으면 지금 위치, 못 찾으면 적어 둔 위치 */
  const placeOf = useCallback((s: Spot) => {
    let el: Element | null = null;
    try {
      el = document.querySelector(s.sel);
    } catch {}
    // 찾지 못하면 저장된 좌표로. 넓은 창에서 찍은 점이 화면 밖으로 나가 가로 스크롤이 생기지 않게 화면 안으로 당긴다
    if (!el) {
      const W = document.documentElement.clientWidth;
      const x = Math.min(s.x, W - 24);
      return { x, y: s.y, w: Math.min(s.w, W - x), h: s.h };
    }
    const r = el.getBoundingClientRect();
    return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
  }, []);

  const spots = useMemo(
    () => rec.memos.map((m, i) => ({ m, n: i + 1 })).filter(({ m }) => m.spot && (m.tab ?? '') === tab),
    [rec.memos, tab],
  );
  const hoverSpot = hover ? rec.memos.find((m) => m.id === hover)?.spot : spot;
  const hoverBox = hoverSpot ? placeOf(hoverSpot) : null;

  if (!open)
    return (
      <button
        type="button"
        className="tb-rv-mini"
        onClick={() => {
          setOpen(true);
          try {
            localStorage.setItem(LS_OPEN, '1');
          } catch {}
        }}
      >
        화면 검토 {done} / {order.length}
      </button>
    );

  return (
    <>
      {spots.map(({ m, n }) => {
        const p = placeOf(m.spot!);
        return (
          <span key={m.id} className="tb-rv-dot" style={{ left: p.x, top: p.y }} aria-hidden="true">
            {n}
          </span>
        );
      })}
      {hoverBox ? (
        <span className="tb-rv-box" style={{ left: hoverBox.x, top: hoverBox.y, width: hoverBox.w, height: hoverBox.h }} aria-hidden="true" />
      ) : null}
      {picking && hl ? (
        <span className="tb-rv-hl" style={{ left: hl.left, top: hl.top, width: hl.width, height: hl.height }} aria-hidden="true" />
      ) : null}

      <section className="tb-rv" aria-label="화면 검토">
        <header className="tb-rv-h">
          <b>화면 검토{data.round && data.round > 1 ? ` ${data.round}차` : ''}</b>
          <span>
            {done} / {order.length} 봄{fixes ? ` · 고칠 것 ${fixes}` : ''}
          </span>
          <button
            type="button"
            className="tb-rv-x"
            onClick={() => {
              setOpen(false);
              setPicking(false);
              try {
                localStorage.setItem(LS_OPEN, '0');
              } catch {}
            }}
          >
            접기
          </button>
        </header>

        <div className="tb-rv-bar" role="list">
          {order.map((p) => {
            const s = data.pages[p]?.status ?? '';
            return (
              <button
                key={p}
                type="button"
                role="listitem"
                className={`is-${s || 'none'} ${p === path ? 'is-cur' : ''}`}
                title={`${data.pages[p]?.label ?? labelOf(p)} · ${s === 'ok' ? '괜찮음' : s === 'fix' ? '고칠 것 있음' : '아직 안 봄'}`}
                aria-label={data.pages[p]?.label ?? labelOf(p)}
                onClick={() => go(p)}
              />
            );
          })}
        </div>

        {known ? (
          <>
            <div className="tb-rv-t">
              <b>{rec.label}</b>
              <span>
                {idx + 1}번째{rec.status === 'ok' ? ' · 괜찮음' : rec.status === 'fix' ? ' · 고칠 것 있음' : ''}
              </span>
            </div>

            {rec.prev?.length ? (
              <details className="tb-rv-pv" open={!rec.status}>
                <summary>
                  지난 메모 {rec.prev.length} · 고친 것
                </summary>
                <ol>
                  {rec.prev.map((m, i) => (
                    <li key={m.id}>
                      <p className="q">
                        {i + 1}. {m.text}
                      </p>
                      {m.fix ? <p className="a">{m.fix}</p> : null}
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}

            {rec.memos.length ? (
              <ol className="tb-rv-l">
                {rec.memos.map((m, i) => (
                  <li key={m.id} onMouseEnter={() => setHover(m.id)} onMouseLeave={() => setHover(null)}>
                    <i>{i + 1}</i>
                    <p>
                      {m.text}
                      {m.tabLabel || m.tab || m.spot ? (
                        <small>{[m.tabLabel || m.tab ? `탭 ${m.tabLabel || m.tab}` : '', m.spot ? '위치 표시함' : ''].filter(Boolean).join(' · ')}</small>
                      ) : null}
                    </p>
                    <button type="button" onClick={() => remove(m.id)} aria-label={`${i + 1}번 메모 지우기`}>
                      지우기
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}

            <textarea
              className="tb-rv-in"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="고칠 점을 적어 주세요. 괜찮으면 비워 두고 다음으로"
              rows={3}
            />
            <div className="tb-rv-r">
              <button type="button" className={`tb-rv-b ${picking || spot ? 'is-on' : ''}`} aria-pressed={picking} onClick={() => (spot ? setSpot(null) : setPicking((v) => !v))}>
                {picking ? '화면에서 누르세요 · Esc 취소' : spot ? '위치 빼기' : '위치 찍기'}
              </button>
              <button type="button" className="tb-rv-b" disabled={!draft.trim()} onClick={keep}>
                메모 남기기
              </button>
            </div>
            {spot ? <p className="tb-rv-s">고른 자리: {spot.text || spot.sel}</p> : null}

            <footer className="tb-rv-f">
              <button type="button" className="tb-rv-b" disabled={idx <= 0} onClick={() => go(order[idx - 1])}>
                이전
              </button>
              <button type="button" className="tb-rv-b is-pri" onClick={finish}>
                {idx === order.length - 1 ? '이 화면 끝' : '이 화면 끝 · 다음'}
              </button>
            </footer>
          </>
        ) : (
          <p className="tb-rv-s">검토 목록에 없는 화면이에요. 위 칸을 눌러 목록 화면으로 가 주세요.</p>
        )}
        <p className="tb-rv-s">{mode === 'file' ? '파일에 저장돼요 · 검토/검토.md' : mode === 'local' ? '이 브라우저에만 저장돼요' : '불러오는 중'}</p>
      </section>
    </>
  );
}
