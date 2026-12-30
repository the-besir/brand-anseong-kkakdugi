'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, SkForm, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { PostComposer } from '@/components/post-composer/composer';
import {
  clearDraft,
  draftLine,
  emptyState,
  useDrafts,
} from '@/components/post-composer/draft';
import { PostPreview } from '@/components/post-preview';
import type {
  PcAdapter,
  PcCh,
  PcIcon,
  PcMedia,
  PcState,
  PcStore,
  PcSubmitCtx,
} from '@/components/post-composer/types';
import { atStr } from '@/components/post-composer/when';
import type { Conn } from '../acct';
import { MKT_PAGES, igHandle, openStores, type Store } from '../common';
import {
  PST_TAGS,
  PST_TAG_MAX,
  fitFeed,
  pstFill,
  pstTagList,
  pstTargets,
  pstVars,
  uploadFile,
  ymd,
  type PostRow,
  type Slot,
  type Target,
  type Vars,
} from '../post';
import './post-n.css';
import { MktAlert } from './mkt-ui';
import { dtKo } from '../post';

/**
 * 게시글 만들기 (2026-12-30). 화면은 components/post-composer (더비서 라이트와 같은 파일)이고,
 * 여기서는 깍두기의 매장 계정 · AI · 올리기를 잇는다. 목록 · 다시 올리기는 post-n.tsx.
 * 서버는 칸(post · reel · story · th)마다 미디어를 받으므로 넣은 것을 칸마다 나눠 보낸다 (toSlots).
 */

const VARS = ['매장', '지역', '동네', '영업시간'];
const MAX_MD = 10;
/** 글 끝의 해시태그 줄은 뺀다 (따로 붙인다) */
export const capBody = (c: string) => {
  const L = c.trimEnd().split('\n');
  let i = L.length;
  while (i > 0 && (!L[i - 1].trim() || /^\s*#/.test(L[i - 1]))) i--;
  return L.slice(0, i).join('\n').trimEnd();
};

const NAME: Partial<
  Record<
    PcIcon,
    | 'image'
    | 'up'
    | 'x'
    | 'chevL'
    | 'chevR'
    | 'chevD'
    | 'check'
    | 'alert'
    | 'ai'
    | 'refresh'
    | 'clock'
    | 'reply'
    | 'send'
    | 'plus'
  >
> = {
  image: 'image',
  up: 'up',
  x: 'x',
  chevL: 'chevL',
  chevR: 'chevR',
  chevD: 'chevD',
  check: 'check',
  alert: 'alert',
  ai: 'ai',
  refresh: 'refresh',
  clock: 'clock',
  reply: 'reply',
  send: 'send',
  plus: 'plus',
};
/** 인스타 미리보기에만 쓰는 그림 (하트 · 저장) */
const LINE: Partial<Record<PcIcon, string>> = {
  heart:
    'M12 20.2S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.5c0 6.1-8.5 10.9-8.5 10.9Z',
  save: 'M6 4h12v16.5l-6-4.6-6 4.6V4Z',
};
const icon: PcAdapter['icon'] = (n, small, cls) => {
  const c = `pc-i${small ? ' pc-s' : ''}${cls ? ` ${cls}` : ''}`;
  const nm = NAME[n];
  return nm ? (
    <Icon name={nm} size={small ? 16 : 20} className={c} />
  ) : (
    <svg
      viewBox="0 0 24 24"
      className={c}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={LINE[n]} />
    </svg>
  );
};

type Feed = { fileId: string; url: string };
const feedOf = (m: PcMedia) => m.extra?.feed as Feed | undefined;

/** 넣은 것을 칸마다 나눈다: 피드는 사진(비율에 맞게 자른 것), 릴스는 첫 영상, 스토리는 첫 번째 1개, 스레드는 사진(없으면 영상 1개) */
function toSlots(md: PcMedia[]): Record<Slot, string[]> {
  const img = md.filter((m) => m.type === 'image');
  const vid = md.filter((m) => m.type === 'video');
  return {
    post: img.map((m) => feedOf(m)?.fileId ?? m.id!),
    reel: vid.slice(0, 1).map((m) => m.id!),
    story: md.slice(0, 1).map((m) => m.id!),
    th: (img.length ? img : vid.slice(0, 1)).map((m) => m.id!),
  };
}

const vOf = (s: PcStore) => s.vars as Vars;
const fill = (t: string, s: PcStore) => pstFill(t, vOf(s));

/** 스레드가 이어진 계정인지. 연결 목록을 못 보는 사람이면 모르는 것이므로 이어진 것으로 둔다 (서버가 올릴 때 다시 본다) */
function thOn(t: Target, conns: Conn[] | null) {
  if (!conns) return true;
  const scopes = new Set(t.stores.map((s) => s.id));
  return conns.some(
    (c) =>
      c.kind === 'threads' &&
      c.hasToken &&
      c.status !== 'expired' &&
      c.status !== 'revoked' &&
      (scopes.has(c.scope) ||
        (t.hq && c.scope === 'hq') ||
        (c.username ?? '').replace(/^@/, '').toLowerCase() ===
          t.handle.toLowerCase()),
  );
}

/** 서버에 저장된 게시물 → 고치는 화면. 칸마다 나뉜 사진 · 영상은 한 줄로 모은다 */
export function stateOf(p: PostRow, T: Target[]): PcState {
  const M = (slot: Slot): PcMedia[] =>
    p.media
      .filter((m) => m.slot === slot && m.url)
      .map((m) => ({
        key: m.fileId,
        id: m.fileId,
        url: m.url!,
        src: m.url!,
        type: m.type,
      }));
  // 인스타 비율에 맞게 잘린 사진이면 원본(스레드 · 스토리에 쓴 것)을 살려 둔다. 다시 저장해도 스레드에는 원본이 올라가게
  const th = M('th').filter((m) => m.type === 'image');
  const feed = M('post');
  const post = feed.map((m, i) => {
    const o =
      th.length === feed.length
        ? th[i]
        : i === 0 && !th.length
          ? M('story').find((x) => x.type === 'image')
          : undefined;
    return o && o.id !== m.id
      ? { ...o, extra: { feed: { fileId: m.id!, url: m.url! } } }
      : m;
  });
  // 피드 사진(잘린 것)이 있으면 스레드 사진은 같은 사진으로 본다
  const rest = [...M('reel'), ...M('story'), ...M('th')].filter(
    (m) => !(post.length && m.type === 'image'),
  );
  const md: PcMedia[] = [];
  for (const m of [...post, ...rest])
    if (!md.some((x) => x.id === m.id)) md.push(m);
  const on = new Set(p.targets.map((t) => t.channel));
  const handles = new Set(p.targets.map((t) => t.handle));
  const sel = T.filter((t) => handles.has(t.handle));
  const ov: PcState['ov'] = {};
  for (const t of sel) {
    const base = pstFill(p.body, pstVars(t));
    const of = (c: PcCh[]) =>
      p.targets.find((x) => x.handle === t.handle && c.includes(x.channel));
    const ig = of(['ig', 'reel']);
    const th = of(['th']);
    const igT = ig ? capBody(ig.caption) : null;
    const v: { ig?: string; th?: string } = {};
    if (igT != null && igT.trim() !== base) v.ig = igT;
    if (th && th.caption.trim() !== (v.ig ?? base).trim()) v.th = th.caption;
    if (v.ig != null || v.th != null) ov[t.key] = v;
  }
  return {
    ...emptyState(),
    md: md.slice(0, MAX_MD),
    sel: sel.map((t) => t.key),
    ch: {
      ig: on.has('ig'),
      reel: on.has('reel'),
      story: on.has('story'),
      th: on.has('th'),
    },
    txt: p.body,
    ov,
    tags: pstTagList(p.tags).slice(0, PST_TAG_MAX),
    tagsTouched: true,
    title: p.title,
    when: p.scheduledAt ? 'at' : 'now',
    at: p.scheduledAt ? atStr(new Date(p.scheduledAt)) : '',
    pid: p.id,
    // 예약된 것을 고치는 중: 저장해야 바뀌고, 그 전에는 원래 내용대로 올라간다
    ext: p.status === 'SCHEDULED' ? { sched: true } : {},
  };
}

export const usePostDraftKey = () => {
  const { me } = useMe();
  return me ? `kk.post-draft:${me.user.id}` : null;
};

const draftHead = (d: PcState) =>
  d.ext?.sched
    ? '수정하던 예약 게시물이 있어요'
    : d.pid
      ? '수정하던 게시글이 있어요'
      : '쓰던 게시글이 있어요';
const draftKind = (d: PcState) =>
  d.ext?.sched ? '예약 게시물 수정' : d.pid ? '게시글 수정' : '새 게시글';

/** 쓰던 게시글이 있으면 알린다 (게시물 목록 · 계정 관리). 여러 개면 한 상자에 줄로 보인다 */
export function PostDraftAlert({
  onGo,
  canClear,
  last,
}: {
  onGo: (key: string) => void;
  canClear?: boolean;
  /** 가장 최근 것 하나만 */
  last?: boolean;
}) {
  const [all, setAll] = useState(false);
  const every = useDrafts(usePostDraftKey());
  const L = last ? every.slice(0, 1) : every;
  if (!L.length) return null;
  const acts = (key: string) => (
    <div className="tb-pst-draft-a">
      {canClear ? (
        <button
          type="button"
          className="tb-btn tb-btn-text is-s"
          onClick={() =>
            window.confirm('쓰던 내용을 지울까요? 지우면 되돌릴 수 없어요.') &&
            clearDraft(key)
          }
        >
          지우기
        </button>
      ) : null}
      <button
        type="button"
        className="tb-btn tb-btn-dark is-s"
        onClick={() => onGo(key)}
      >
        이어 쓰기
      </button>
    </div>
  );
  if (L.length === 1) {
    const { key, s: d } = L[0];
    return (
      <div className="tb-pst-draft">
        <MktAlert tone="info" head={draftHead(d)} action={acts(key)}>
          {draftLine(d)}
          {d.ext?.sched ? ' · 저장하지 않으면 원래 내용대로 올라가요' : ''}
        </MktAlert>
      </div>
    );
  }
  return (
    <section className="tb-pst-draft is-many" aria-label="쓰던 게시글">
      <h3>쓰던 게시글 {L.length}개</h3>
      <ul>
        {(all ? L : L.slice(0, 2)).map(({ key, s: d }) => (
          <li key={key}>
            <p>
              <b>{draftLine(d)}</b>
              <span>
                {draftKind(d)} · {dtKo(new Date(d.savedAt).toISOString())}
              </span>
            </p>
            {acts(key)}
          </li>
        ))}
      </ul>
      {L.length > 2 ? (
        <button
          type="button"
          className="tb-btn tb-btn-text"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? '접기' : `${L.length - 2}개 더 보기`}
        </button>
      ) : null}
    </section>
  );
}

export function PostNew({
  rows,
  posts,
  draftKey,
  initial,
  onNew,
  onExit,
}: {
  rows: Store[] | null;
  posts: PostRow[];
  /** 이 글을 임시로 둘 자리. 글마다 다르다 */
  draftKey: string;
  /** 지금 글은 남기고 새 글 */
  onNew: () => void;
  /** 고치려고 불러온 게시물 */
  initial: PcState | null;
  /** 게시물 목록으로 (목록을 새로 읽는다) */
  onExit: () => void;
}) {
  const router = useRouter();
  const open = useMemo(() => openStores(rows), [rows]);
  const T = useMemo(() => pstTargets(open), [open]);
  const no = open.filter((s) => !igHandle(s.links?.insta));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tags, setTags] = useState<string[] | null>(null);
  const [storage, setStorage] = useState<boolean | null>(null);
  /** undefined 읽는 중 · null 볼 수 없음 */
  const [conns, setConns] = useState<Conn[] | null | undefined>(undefined);

  useEffect(() => {
    api<{ postTags?: string[] | null }>('mkt/settings')
      .then((r) => setTags(r.postTags ?? pstTagList(PST_TAGS)))
      .catch(() => setTags(pstTagList(PST_TAGS)));
    api<{ enabled: boolean }>('files/status')
      .then((r) => setStorage(r.enabled))
      .catch(() => setStorage(null));
    api<Conn[]>('connections')
      .then(setConns)
      .catch(() => setConns(null));
  }, []);
  const stores = useMemo(
    () =>
      T.map((t): PcStore => ({
        id: t.key,
        name: t.name,
        short: t.name,
        handle: t.handle,
        ig: true,
        th: thOn(t, conns ?? null),
        vars: pstVars(t),
      })),
    [T, conns],
  );
  if (!tags || conns === undefined || !stores.length)
    return <SkForm fields={6} />;

  const dto = (c: PcSubmitCtx) => {
    const st = c.state;
    const S = toSlots(st.md.filter((m) => m.id));
    const media = (Object.keys(S) as Slot[])
      .filter((slot) => c.channels.includes(slot === 'post' ? 'ig' : slot))
      .flatMap((slot) =>
        S[slot].map((fileId, sort) => ({ fileId, slot, sort })),
      );
    const targets = c.stores.flatMap((s) => {
      const t = T.find((x) => x.key === s.id)!;
      const line = c
        .tags(s)
        .map((x) => `#${x}`)
        .join(' ');
      const ig = [c.text(s, 'ig'), line].filter(Boolean).join('\n\n');
      return c.channels
        .filter((ch) => ch !== 'th' || s.th)
        .map((channel) => ({
          handle: t.handle,
          name: t.name.slice(0, 120),
          hq: t.hq,
          storeIds: t.stores.map((x) => x.id),
          channel,
          caption:
            channel === 'story' ? '' : channel === 'th' ? c.text(s, 'th') : ig,
        }));
    });
    const body = st.txt.trim() ? st.txt : (st.th ?? '');
    const first = pstFill(body, vOf(c.stores[0] ?? stores[0]))
      .split('\n')
      .find((l) => l.trim());
    return {
      title: (
        st.title.trim() ||
        st.memo.trim() ||
        first?.trim() ||
        `${ymd(new Date())} 게시물`
      ).slice(0, 80),
      body,
      tags: st.tags.map((x) => `#${x}`).join(' '),
      scheduledAt: (c.at ?? new Date()).toISOString(),
      media,
      targets,
    };
  };
  const put = async (c: PcSubmitCtx, d: ReturnType<typeof dto>) => {
    const pid = c.state.pid;
    const r = await api<PostRow>(pid ? `mkt/posts/${pid}` : 'mkt/posts', {
      method: pid ? 'PUT' : 'POST',
      body: d,
    });
    c.onPid(r.id);
    return r.id;
  };

  const notice: ReactNode =
    storage === false ? (
      <MktAlert tone="risk" head="사진 · 영상 저장소가 아직 없어요">
        서버에 저장소 설정을 넣어야 올릴 수 있어요.
      </MktAlert>
    ) : null;
  const adapter: PcAdapter = {
    preview: (accounts, sel, onSel) => (
      <PostPreview
        accounts={accounts}
        sel={sel}
        onSel={(v) => onSel(v.at, v.ch)}
      />
    ),
    skin: 'kkak',
    phoneMax: 860,
    draftKey,
    onNew,
    stores,
    firstSel: [],
    vars: VARS,
    fill,
    defaultTags: tags.slice(0, PST_TAG_MAX),
    onTags: (v) => {
      // 넣고 빼면 바로 저장해서 다음 게시물에도 쓴다
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        api('mkt/settings', { method: 'PUT', body: { postTags: v } }).catch(
          (e: Error) => toast(`해시태그를 저장하지 못했어요. ${e.message}`),
        );
      }, 400);
    },
    thTags: false,
    icon,
    toast: (t) => toast(t),
    upload: async (f) => {
      // 인스타 비율에 안 맞는 사진은 잘린 것을 따로 올려 피드에만 쓴다 (스레드 · 스토리는 원본)
      const fit = await fitFeed(f);
      const [r, c] = await Promise.all([
        uploadFile(f),
        fit === f ? null : uploadFile(fit),
      ]);
      if (c)
        toast(
          '인스타 피드에는 비율(세로 4:5 ~ 가로 1.91:1)에 맞게 가운데를 잘라 올려요',
        );
      return {
        id: r.id,
        url: r.url,
        extra: c ? { feed: { fileId: c.id, url: c.url } } : undefined,
      };
    },
    past: async () => {
      const seen = new Set<string>();
      return posts.flatMap((p) =>
        p.media.flatMap((m): PcMedia[] => {
          if (!m.url || seen.has(m.fileId)) return [];
          seen.add(m.fileId);
          return [
            {
              key: m.fileId,
              id: m.fileId,
              url: m.url,
              src: m.url,
              type: m.type,
            },
          ];
        }),
      );
    },
    write: async (c) => {
      const r = await api<{ title: string; body: string }>('mkt/posts/draft', {
        body: {
          fileIds: c.md.filter((m) => m.type === 'image').map((m) => m.id!),
          hint: c.memo || c.text,
        },
      });
      return [{ title: r.title, text: r.body }];
    },
    rewrite: async (c) => {
      const out: Record<string, string> = {};
      // 서버는 한 번에 30곳까지 받는다
      for (let i = 0; i < c.stores.length; i += 30) {
        const L = c.stores.slice(i, i + 30);
        const r = await api<Record<string, string>>('mkt/posts/captions', {
          body: {
            base: c.text,
            tags: c.tags.map((x) => `#${x}`).join(' '),
            targets: L.map((s) => ({ key: s.id, vars: s.vars })),
          },
        });
        L.forEach((s) => {
          if (r[s.id]) out[s.id] = capBody(fill(r[s.id], s));
        });
      }
      return out;
    },
    writeNote: '보통 10~30초 걸려요',
    submit: async (c) => {
      const d = dto(c);
      const id = await put(c, d);
      try {
        await api(`mkt/posts/${id}/schedule`, {
          body: c.at ? { scheduledAt: d.scheduledAt } : { now: true },
        });
      } catch (e) {
        throw c.state.ext.sched
          ? new Error(
              `고친 내용은 저장했지만 예약이 풀렸어요. 다시 눌러 주세요. ${(e as Error).message}`,
            )
          : e;
      }
      return c.stores.map((s) => ({ id: s.id }));
    },
    onServerSave: async (c) => put(c, dto(c)),
    onConnect: () => router.push(MKT_PAGES.acct),
    onExit,
    notice,
    storeNote: no.length ? (
      <div style={{ marginTop: 12 }}>
        <MktAlert
          tone="warn"
          head={`인스타 계정이 없는 매장 ${no.length}곳`}
          action={
            <button
              type="button"
              className="tb-btn is-s"
              onClick={() => router.push(MKT_PAGES.acct)}
            >
              계정 관리에서 넣기
            </button>
          }
        >
          {no.map((s) => s.name).join(', ')}
        </MktAlert>
      </div>
    ) : null,
  };
  return <PostComposer a={adapter} initial={initial} />;
}
