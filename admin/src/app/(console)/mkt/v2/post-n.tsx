'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useChipSort } from '@/components/post-composer/use-chip-sort';
import { Icon, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { openStores, type Store } from '../common';
import {
  CH_KO,
  PST_TAGS,
  PST_TAG_MAX,
  T_ST,
  dtKo,
  pstTagCount,
  pstTagLine,
  pstTagList,
  pstTargets,
  pstVars,
  type PStatus,
  type PostRow,
  type Slot,
  type Target,
} from '../post';
import {
  ExtIcon,
  MktDialog,
  MktEmpty,
  MktSeg,
  MktSkN,
  usePhone,
  type Tone,
} from './mkt-ui';
import {
  clearDraft,
  listDrafts,
  newDraftKey,
  useDrafts,
} from '@/components/post-composer/draft';
import type { PcState } from '@/components/post-composer/types';
import {
  ActionSheet,
  PreviewDialog,
  type PvAccount,
  type PvAction,
} from '@/components/post-preview';
import {
  PostDraftAlert,
  PostNew,
  capBody,
  stateOf,
  usePostDraftKey,
} from './post-new';
import './post-n.css';

/**
 * 마케팅 > 전 매장 게시물 (/mkt/post) 2차.
 * 게시물 목록 · 계정별 결과 · 다시 올리기. 만들기 · 고치기는 post-new.tsx (더비서 라이트와 같은 화면, 2026-12-30).
 * 데이터 · 처리는 옛 화면(post.tsx)과 같다: files/upload · mkt/posts · mkt/posts/captions · mkt/posts/:id/(schedule|now|cancel|retry)
 */

const SLOT_TAG: Record<Slot, string> = {
  post: '게시물',
  reel: '릴스',
  story: '스토리',
  th: '스레드',
};

/** 게시물 상태 → 점 색 · 말 */
const P_TONE: Record<PStatus, [Tone, string]> = {
  DRAFT: ['off', '임시 저장'],
  PENDING_APPROVAL: ['warn', '승인 대기'],
  SCHEDULED: ['off', '예약'],
  PUBLISHING: ['warn', '올리는 중'],
  DONE: ['ok', '완료'],
  PARTIAL: ['risk', '일부 실패'],
  FAILED: ['risk', '실패'],
  CANCELED: ['off', '취소'],
};
const T_TONE: Record<string, Tone> = {
  posted: 'ok',
  failed: 'risk',
  publishing: 'warn',
  pending: 'off',
  canceled: 'off',
  skipped: 'off',
};

type LF = 'all' | 'todo' | 'wait' | 'end';
const LF_OF: Record<PStatus, LF> = {
  DRAFT: 'todo',
  PENDING_APPROVAL: 'todo',
  FAILED: 'todo',
  PARTIAL: 'todo',
  SCHEDULED: 'wait',
  PUBLISHING: 'wait',
  DONE: 'end',
  CANCELED: 'end',
};

function Dot({ tone }: { tone: Tone }) {
  return <i className={`tb-mkt-dot is-${tone}`} aria-hidden="true" />;
}

/* ---------- 게시물 한 개의 진행 막대 + 숫자 ---------- */
function Progress({ p }: { p: PostRow }) {
  const n = p.targets.length || 1;
  const ok = p.targets.filter((t) => t.status === 'posted').length;
  const bad = p.targets.filter((t) => t.status === 'failed').length;
  return (
    <span className="tb-pst-prog">
      <span className="tb-pst-bar" aria-hidden="true">
        {ok ? <i className="is-ok" style={{ flexGrow: ok }} /> : null}
        {bad ? <i className="is-risk" style={{ flexGrow: bad }} /> : null}
        {n - ok - bad > 0 ? <i style={{ flexGrow: n - ok - bad }} /> : null}
      </span>
      <span>
        {ok}/{p.targets.length} 올라감{bad ? ` · 실패 ${bad}` : ''}
      </span>
    </span>
  );
}

/* ---------- 계정별 결과 줄 ---------- */
function TargetList({ p }: { p: PostRow }) {
  const errs = [
    ...new Set(p.targets.map((t) => t.error).filter(Boolean)),
  ].slice(0, 3);
  return (
    <>
      <ul className="tb-pst-tg">
        {p.targets.map((t) => {
          const lb = T_ST[t.status]?.[0] ?? t.status;
          const body = (
            <>
              <Dot tone={T_TONE[t.status] ?? 'off'} />
              <span className="tb-pst-tg-h">@{t.handle}</span>
              <span className="tb-pst-tg-c">{CH_KO[t.channel]}</span>
              <span className="tb-pst-tg-s">{lb}</span>
              {t.url ? <ExtIcon size={16} /> : null}
            </>
          );
          return (
            <li key={t.id} title={t.error ?? undefined}>
              {t.url ? (
                <a href={t.url} target="_blank" rel="noreferrer">
                  {body}
                </a>
              ) : (
                <span>{body}</span>
              )}
            </li>
          );
        })}
      </ul>
      {errs.length ? <p className="tb-pst-err">{errs.join(' · ')}</p> : null}
    </>
  );
}

/* ---------- 실패한 곳 다시 올리기: 글 · 해시태그를 고쳐서 ---------- */
const FIX_ST = ['failed', 'publishing', 'canceled'];
/** 글 끝의 해시태그 줄을 뗀 본문 */
/** 해시태그: 위 칸에서 넣고, 아래 라벨을 끌어서 순서를 바꾸거나 빼기 (인스타 제한에 맞춰 5개까지) */
function TagChips({
  value,
  onChange,
  label = '해시태그',
  saved = false,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  label?: string;
  /** 넣고 빼면 바로 저장돼서 다음 게시물에도 그대로 들어간다 */
  saved?: boolean;
}) {
  const [inp, setInp] = useState('');
  const { bind, dragging } = useChipSort(value, onChange);
  const full = value.length >= PST_TAG_MAX;
  const add = () => {
    const L = pstTagList(inp).filter((t) => !value.includes(t));
    setInp('');
    if (!L.length) return;
    const room = PST_TAG_MAX - value.length;
    if (L.length > room)
      toast(
        `해시태그는 ${PST_TAG_MAX}개까지예요. 인스타가 그 이상은 받지 않아요`,
      );
    if (room > 0) onChange([...value, ...L.slice(0, room)]);
  };
  return (
    <div className="tb-pst-f">
      <span>
        {label} · {value.length}/{PST_TAG_MAX}
      </span>
      <div className="tb-pst-tag-add">
        <input
          className="tb-in"
          value={inp}
          disabled={full}
          placeholder={
            full
              ? `${PST_TAG_MAX}개를 다 넣었어요`
              : '해시태그를 적고 엔터 · 예: {지역}맛집'
          }
          aria-label="해시태그 넣기"
          onChange={(e) => setInp(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          className="tb-btn"
          disabled={full || !inp.trim()}
          onClick={add}
        >
          넣기
        </button>
      </div>
      {value.length ? (
        <ul className="tb-pst-tags" aria-label="넣은 해시태그">
          {value.map((t, i) => (
            <li
              key={t}
              className={`tb-pst-tag${dragging === i ? ' is-drag' : ''}`}
              tabIndex={0}
              aria-label={`#${t}, ${i + 1}번째. 끌거나 좌우 화살표로 옮겨요`}
              {...bind(i)}
            >
              <Icon name="grip" size={14} />#{t}
              <button
                type="button"
                data-chip-x
                aria-label={`#${t} 빼기`}
                onClick={() => onChange(value.filter((x) => x !== t))}
              >
                <Icon name="x" size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <small className="tb-pst-meta">
        {full ? `인스타는 해시태그를 ${PST_TAG_MAX}개까지만 받아요. ` : ''}
        {value.length > 1 ? '끌어서 순서를 바꿀 수 있어요 · ' : ''}
        {'{지역} · {동네} 같은 단어는 매장마다 바뀌어요'}
        {saved
          ? ' · 넣고 빼면 바로 저장돼서 다음 게시물에도 그대로 들어가요'
          : ''}
      </small>
    </div>
  );
}
function RetryDialog({
  p,
  T,
  onClose,
  onDone,
}: {
  p: PostRow;
  T: Target[];
  onClose: () => void;
  onDone: () => void;
}) {
  const again = p.targets.filter((t) => FIX_ST.includes(t.status));
  const [tags, setTags] = useState<string[]>(() =>
    pstTagList(p.tags ?? PST_TAGS).slice(0, PST_TAG_MAX),
  );
  const [caps, setCaps] = useState<Record<string, string>>(() =>
    Object.fromEntries(again.map((t) => [t.id, t.caption])),
  );
  const [busy, setBusy] = useState(false);
  /** 인스타 글 끝 해시태그를 새 태그로 바꾼다 (스레드 글은 그대로) */
  const applyTags = () => {
    const c = { ...caps };
    again.forEach((t) => {
      if (t.channel === 'th') return;
      const tg = T.find((x) => x.handle === t.handle);
      const tagLine = pstTagLine(tags, tg ? pstVars(tg) : undefined);
      c[t.id] = [capBody(c[t.id] ?? ''), tagLine].filter(Boolean).join('\n\n');
    });
    setCaps(c);
    toast('인스타 글의 해시태그를 바꿨어요');
  };
  const go = async () => {
    const over = again.find(
      (t) => t.channel !== 'th' && pstTagCount(caps[t.id] ?? '') > PST_TAG_MAX,
    );
    if (over)
      return toast(
        `@${over.handle} 글의 해시태그가 ${PST_TAG_MAX}개를 넘어요. 인스타는 ${PST_TAG_MAX}개까지만 받아요`,
      );
    setBusy(true);
    try {
      await api(`mkt/posts/${p.id}/retry`, {
        method: 'POST',
        body: { captions: caps, tags: pstTagLine(tags) },
      });
      toast('다시 올리기 시작했어요');
      onDone();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <MktDialog
      wide
      title="실패한 곳 다시 올리기"
      onClose={onClose}
      foot={
        <div className="tb-pst-acts">
          <button type="button" className="tb-btn is-s" onClick={onClose}>
            닫기
          </button>
          <button
            type="button"
            className="tb-btn is-s tb-btn-pri"
            disabled={busy}
            onClick={() => void go()}
          >
            {busy ? '올리는 중' : `${again.length}곳 다시 올리기`}
          </button>
        </div>
      }
    >
      <div className="tb-pst-dlg tb-pst-fix">
        <TagChips value={tags} onChange={setTags} />
        <div className="tb-pst-acts">
          <button type="button" className="tb-btn is-s" onClick={applyTags}>
            인스타 글에 이 해시태그 넣기
          </button>
        </div>
        {again.map((t) => (
          <label key={t.id} className="tb-pst-f">
            <span>
              @{t.handle} · {CH_KO[t.channel]}
            </span>
            <textarea
              className="tb-in tb-pst-ta"
              rows={8}
              value={caps[t.id] ?? ''}
              onChange={(e) =>
                setCaps((c) => ({ ...c, [t.id]: e.target.value }))
              }
            />
            {t.error ? <small className="tb-pst-err">{t.error}</small> : null}
          </label>
        ))}
      </div>
    </MktDialog>
  );
}

/** 저장된 게시물 → 계정마다 실제로 올라갈 모양 (글은 계정별로 만들어 둔 글 그대로) */
function previewOf(p: PostRow): PvAccount[] {
  const m = new Map<string, PvAccount>();
  for (const t of p.targets) {
    const a = m.get(t.handle) ?? {
      id: t.handle,
      name: t.name,
      handle: t.handle,
      posts: [],
    };
    const slot: Slot = t.channel === 'ig' ? 'post' : t.channel;
    a.posts.push({
      ch: t.channel,
      text: t.caption,
      state: {
        label:
          p.status === 'DRAFT'
            ? '임시 저장'
            : p.status === 'SCHEDULED'
              ? '예약'
              : T_ST[t.status]?.[0] ?? t.status,
        tone:
          t.status === 'posted'
            ? 'ok'
            : t.status === 'failed'
              ? 'bad'
              : t.status === 'publishing'
                ? 'warn'
                : undefined,
        url: t.url,
        error: t.error,
      },
      media: p.media
        .filter((x) => x.slot === slot)
        .sort((x, y) => x.sort - y.sort),
    });
    m.set(t.handle, a);
  }
  return [...m.values()];
}
/** 고른 사진 · 영상 수. 같은 사진이 채널마다(피드용으로 자른 것 · 스레드용 원본) 따로 저장돼 있어 한 번만 센다 */
const mediaN = (p: PostRow) => {
  const feed = p.media.filter((m) => m.slot === 'post');
  const rest = p.media.filter(
    (m) => m.slot !== 'post' && !(feed.length && m.type === 'image'),
  );
  return new Set([...feed, ...rest].map((m) => m.fileId)).size;
};
/** 아직 한 곳도 안 올라간 게시물만 고친다 (서버도 같은 규칙) */
const canEdit = (p: PostRow) =>
  ['DRAFT', 'SCHEDULED', 'CANCELED', 'FAILED'].includes(p.status) &&
  !p.targets.some((t) => t.status === 'posted' || t.status === 'publishing');

type Act = 'cancel' | 'retry' | 'delete' | 'now';
/** 미리보기 창 아래 버튼. 목록 줄의 Actions 와 같은 규칙 */
function previewActs(
  p: PostRow,
  onEdit: () => void,
  onAct: (a: Act) => void,
): PvAction[] {
  const L: PvAction[] = [];
  const failed = p.targets.some(
    (t) => t.status === 'failed' || t.status === 'canceled',
  );
  if (p.status !== 'PUBLISHING')
    L.push({
      label: '지우기',
      tone: 'danger',
      ask: ASK.delete(p.title),
      onClick: () => onAct('delete'),
    });
  if (p.status === 'SCHEDULED' || p.status === 'PUBLISHING')
    L.push({ label: '예약 취소', onClick: () => onAct('cancel') });
  if (p.status === 'SCHEDULED')
    L.push({
      label: '지금 올리기',
      ask: ASK.now(p.title),
      onClick: () => onAct('now'),
    });
  if (failed && p.status !== 'PUBLISHING')
    L.push({
      label: '다시 올리기',
      tone: canEdit(p) ? undefined : 'main',
      onClick: () => onAct('retry'),
    });
  if (canEdit(p)) L.push({ label: '수정하기', tone: 'main', onClick: onEdit });
  return L;
}

const ASK: Record<'delete' | 'now', (t: string) => string> = {
  delete: (t) => `"${t}"을 지울까요? 이미 올라간 글은 그대로 남아요`,
  now: (t) => `"${t}"을 예약 시각을 기다리지 않고 지금 올릴까요?`,
};

/** 게시물 한 개에 할 수 있는 일 (지우기 · 지금 올리기는 한 번 더 묻는다) */
function Actions({
  p,
  onEdit,
  onAct,
}: {
  p: PostRow;
  onEdit: () => void;
  onAct: (a: Act) => void;
}) {
  const [ask, setAsk] = useState<'delete' | 'now' | null>(null);
  const failed = p.targets.filter(
    (t) => t.status === 'failed' || t.status === 'canceled',
  ).length;
  if (ask)
    return (
      <div className="tb-pst-acts is-ask" role="alert">
        <span>{ASK[ask](p.title)}</span>
        <button
          type="button"
          className="tb-btn is-s"
          onClick={() => setAsk(null)}
        >
          아니요
        </button>
        <button
          type="button"
          className={`tb-btn is-s ${ask === 'delete' ? 'tb-pst-dan' : 'tb-btn-pri'}`}
          onClick={() => {
            setAsk(null);
            onAct(ask);
          }}
        >
          {ask === 'delete' ? '지우기' : '지금 올리기'}
        </button>
      </div>
    );
  return (
    <div className="tb-pst-acts">
      {failed > 0 && p.status !== 'PUBLISHING' ? (
        <button
          type="button"
          className="tb-btn is-s tb-btn-pri"
          onClick={() => onAct('retry')}
        >
          실패한 곳 다시 올리기
        </button>
      ) : null}
      {canEdit(p) ? (
        <button type="button" className="tb-btn is-s" onClick={onEdit}>
          수정하기
        </button>
      ) : null}
      {p.status === 'SCHEDULED' ? (
        <button
          type="button"
          className="tb-btn is-s"
          onClick={() => setAsk('now')}
        >
          지금 올리기
        </button>
      ) : null}
      {p.status === 'SCHEDULED' || p.status === 'PUBLISHING' ? (
        <button
          type="button"
          className="tb-btn is-s"
          onClick={() => onAct('cancel')}
        >
          예약 취소
        </button>
      ) : null}
      {p.status !== 'PUBLISHING' ? (
        <button
          type="button"
          className="tb-btn tb-btn-text tb-pst-del"
          onClick={() => setAsk('delete')}
        >
          지우기
        </button>
      ) : null}
    </div>
  );
}

/** 휴대폰 목록 줄: 자주 쓰는 버튼 둘 + 더보기 (나머지 · 지우기) */
function PhoneActs({
  p,
  open,
  onPreview,
  onOpen,
  onEdit,
  onAct,
}: {
  p: PostRow;
  open: boolean;
  onPreview: () => void;
  onOpen: () => void;
  onEdit: () => void;
  onAct: (a: Act) => void;
}) {
  const [more, setMore] = useState(false);
  const all = previewActs(p, onEdit, onAct);
  const first =
    all.find((x) => x.label === '다시 올리기') ??
    all.find((x) => x.tone === 'main');
  const rest = all.filter((x) => x !== first).reverse();
  return (
    <div className="tb-pst-acts is-ph">
      {first ? (
        <button type="button" className="tb-btn is-s" onClick={first.onClick}>
          {first.label}
        </button>
      ) : null}
      <button type="button" className="tb-btn is-s" onClick={onPreview}>
        미리보기
      </button>
      <button
        type="button"
        className="tb-btn is-s is-more"
        aria-haspopup="dialog"
        aria-label={`${p.title} 더보기`}
        onClick={() => setMore(true)}
      >
        <Icon name="more" size={20} />
      </button>
      {more ? (
        <ActionSheet
          title={p.title}
          actions={[
            { label: `계정별 결과 ${open ? '접기' : '보기'}`, onClick: onOpen },
            ...rest,
          ]}
          onClose={() => setMore(false)}
        />
      ) : null}
    </div>
  );
}

function Cover({ p, size }: { p: PostRow; size: 's' | 'l' }) {
  const m = p.media.find((x) => x.url);
  return (
    <span className={`tb-pst-cover is-${size}`}>
      {m?.type === 'video' || !m ? (
        <Icon name="image" size={size === 'l' ? 24 : 20} />
      ) : null}
      {m ? (
        m.type === 'video' ? (
          <video src={m.url!} muted playsInline preload="metadata" />
        ) : (
          <img src={m.url!} alt="" />
        )
      ) : null}
      {mediaN(p) > 1 ? (
        <span className="tb-pst-kind">{mediaN(p)}</span>
      ) : m?.type === 'video' ? (
        <span className="tb-pst-kind">영상</span>
      ) : null}
    </span>
  );
}

export function PostN({ rows }: { rows: Store[] | null }) {
  const lv = useOption('mkt_pst_list');
  const T = useMemo(() => pstTargets(openStores(rows)), [rows]);
  const phone = usePhone();
  const key = usePostDraftKey();
  const drafts = useDrafts(key);
  const [posts, setPosts] = useState<PostRow[] | null>(null);
  const [lf, setLf] = useState<LF>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [dlg, setDlg] = useState<string | null>(null);
  const [fixId, setFixId] = useState<string | null>(null);
  const [pvId, setPvId] = useState<string | null>(null);
  /** 만드는 화면. init 이 있으면 불러온 게시물을 고친다 */
  const [make, setMake] = useState<{
    key: string;
    init: PcState | null;
  } | null>(null);

  const load = useCallback(() => {
    api<PostRow[]>('mkt/posts')
      .then(setPosts)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    // 계정 관리에서 '이어 쓰기'로 돌아옴: 가장 최근에 쓰던 글
    if (!key) return;
    if (new URLSearchParams(window.location.search).get('new') === '1') {
      setMake({ key: listDrafts(key)[0]?.key ?? newDraftKey(key), init: null });
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [key]);
  /** at 이 있으면 그 쓰던 글을 이어서, 없으면 새 글 (쓰던 글은 그대로 남는다) */
  const openNew = (init: PcState | null = null, at?: string) => {
    if (!key) return;
    setDlg(null);
    setPvId(null);
    setMake({ key: at ?? newDraftKey(key), init });
    window.scrollTo(0, 0);
  };
  const edit = (p: PostRow) => {
    // 같은 게시물을 고치던 중이면 고치던 대로 이어서 연다
    const mine = drafts.find((d) => d.s.pid === p.id);
    if (mine) return openNew(null, mine.key);
    const gone = new Set(
      p.targets
        .filter((t) => !T.some((x) => x.handle === t.handle))
        .map((t) => t.handle),
    );
    if (gone.size)
      toast(
        `지금 매장 목록에 없는 계정 ${gone.size}곳은 빠져요: ${[...gone].map((h) => `@${h}`).join(', ')}`,
      );
    openNew(stateOf(p, T));
  };
  const act = async (p: PostRow, a: Act) => {
    if (a === 'retry') return setFixId(p.id);
    try {
      await api(
        a === 'delete' ? `mkt/posts/${p.id}` : `mkt/posts/${p.id}/${a}`,
        {
          method: a === 'delete' ? 'DELETE' : 'POST',
          body: a === 'delete' ? undefined : {},
        },
      );
      toast(
        a === 'cancel'
          ? '예약을 취소했어요'
          : a === 'now'
            ? '올리기 시작했어요'
            : '지웠어요',
      );
      if (a === 'delete') {
        drafts.forEach((d) => d.s.pid === p.id && clearDraft(d.key));
        setDlg(null);
      }
      load();
      if (a === 'now') [6000, 20000].forEach((ms) => setTimeout(load, ms));
    } catch (e) {
      toast((e as Error).message);
    }
  };


  const L = posts ?? [];
  const cnt = (f: LF) =>
    f === 'all' ? L.length : L.filter((p) => LF_OF[p.status] === f).length;
  const shown = lf === 'all' ? L : L.filter((p) => LF_OF[p.status] === lf);
  const cur2 = dlg ? (L.find((p) => p.id === dlg) ?? null) : null;
  const pvP = pvId ? (L.find((p) => p.id === pvId) ?? null) : null;
  const fixP = fixId ? (L.find((p) => p.id === fixId) ?? null) : null;

  /* ----- 목록 ----- */
  const list = (
    <section className="tb-pst-sec tb-pst-list">
      <header className="tb-pst-h is-list">
        <h2>게시물 목록</h2>
        <MktSeg
          label="게시물 거르기"
          value={lf}
          onChange={setLf}
          items={[
            ['all', `전체 ${cnt('all')}`],
            ['todo', `할 일 ${cnt('todo')}`],
            ['wait', `예약 · 올리는 중 ${cnt('wait')}`],
            ['end', `끝남 ${cnt('end')}`],
          ]}
        />
        <div className="tb-pst-ha">
          {!phone ? (
            <button
              type="button"
              className="tb-btn tb-btn-pri is-s"
              onClick={() => openNew()}
            >
              <Icon name="plus" size={16} />
              게시글 만들기
            </button>
          ) : null}
          <button type="button" className="tb-btn is-s" onClick={load}>
            <Icon name="refresh" size={16} />
            새로고침
          </button>
        </div>
      </header>
      {posts == null ? (
        <MktSkN label="게시물을 불러오는 중" rows={4} />
      ) : !shown.length ? (
        <MktEmpty
          head={
            L.length
              ? '여기에 해당하는 게시물이 없어요'
              : '아직 만든 게시물이 없어요'
          }
        />
      ) : lv === 'b' ? (
        <ul className="tb-pst-grid">
          {shown.map((p) => {
            const [tone, lb] = P_TONE[p.status];
            return (
              <li key={p.id}>
                <button type="button" onClick={() => setDlg(p.id)}>
                  <Cover p={p} size="l" />
                  <b>{p.title}</b>
                  <span className="tb-pst-st">
                    <Dot tone={tone} />
                    {lb}
                    <span>{p.scheduledAt ? dtKo(p.scheduledAt) : ''}</span>
                  </span>
                  <Progress p={p} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="tb-pst-rows">
          {shown.map((p) => {
            const [tone, lb] = P_TONE[p.status];
            const on = openId === p.id;
            return (
              <li key={p.id} className="tb-pst-row">
                <button
                  type="button"
                  className="tb-pst-cv"
                  aria-label={`${p.title} 미리보기`}
                  onClick={() => setPvId(p.id)}
                >
                  <Cover p={p} size="s" />
                </button>
                <div className="tb-pst-row-m">
                  <div className="tb-pst-row-t">
                    <b>{p.title}</b>
                    <span className="tb-pst-st">
                      <Dot tone={tone} />
                      {lb}
                    </span>
                  </div>
                  <p className="tb-pst-meta">
                    {p.scheduledAt
                      ? `${dtKo(p.scheduledAt)} 예약`
                      : '시각 안 정함'}{' '}
                    · 사진 · 영상 {mediaN(p)}개 · 계정{' '}
                    {new Set(p.targets.map((t) => t.handle)).size}곳
                  </p>
                  <div className="tb-pst-row-p">
                    <Progress p={p} />
                    {phone ? null : (
                      <>
                        <button
                          type="button"
                          className="tb-btn tb-btn-text"
                          onClick={() => setPvId(p.id)}
                        >
                          미리보기
                        </button>
                        <button
                          type="button"
                          className="tb-btn tb-btn-text"
                          aria-expanded={on}
                          onClick={() => setOpenId(on ? null : p.id)}
                        >
                          계정별 결과 {on ? '접기' : '보기'}
                          <Icon name="chevD" size={16} />
                        </button>
                      </>
                    )}
                  </div>
                  {on ? (
                    <TargetList p={p} />
                  ) : p.targets.some((t) => t.error) ? (
                    <p className="tb-pst-err">
                      {
                        [
                          ...new Set(
                            p.targets.map((t) => t.error).filter(Boolean),
                          ),
                        ][0]
                      }
                    </p>
                  ) : null}
                </div>
                {phone ? (
                  <PhoneActs
                    p={p}
                    open={on}
                    onPreview={() => setPvId(p.id)}
                    onOpen={() => setOpenId(on ? null : p.id)}
                    onEdit={() => edit(p)}
                    onAct={(a) => void act(p, a)}
                  />
                ) : (
                  <Actions
                    p={p}
                    onEdit={() => edit(p)}
                    onAct={(a) => void act(p, a)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
  const rest = (
    <>
      <p className="tb-pst-note">
        승인하면 예약 시각부터 5분마다 몇 계정씩 나눠 올리고, 올라간 글 링크를
        목록에 보여 줘요. 인스타는 본사 페이스북 페이지에 연결된 비즈니스
        계정만, 스레드는 계정마다 토큰이 있어야 올라가요. 로그인이 안 된 계정은
        실패로 보이니 계정 관리에서 넣고 &lsquo;실패한 곳 다시 올리기&rsquo;를
        눌러 주세요.
      </p>

      {fixP ? (
        <RetryDialog
          p={fixP}
          T={T}
          onClose={() => setFixId(null)}
          onDone={() => {
            setFixId(null);
            load();
            [6000, 20000].forEach((ms) => setTimeout(load, ms));
          }}
        />
      ) : null}
      {pvP ? (
        <PreviewDialog
          accounts={previewOf(pvP)}
          status={P_TONE[pvP.status][1]}
          when={pvP.scheduledAt}
          onClose={() => setPvId(null)}
          actions={previewActs(
            pvP,
            () => edit(pvP),
            (a) => {
              // 다시 올리기는 따로 창이 떠서 이 창을 먼저 닫는다
              if (a !== 'cancel') setPvId(null);
              void act(pvP, a);
            },
          )}
        />
      ) : null}
      {cur2 ? (
        <MktDialog
          wide
          title={cur2.title}
          onClose={() => setDlg(null)}
          foot={
            <Actions
              p={cur2}
              onEdit={() => edit(cur2)}
              onAct={(a) => void act(cur2, a)}
            />
          }
        >
          <div className="tb-pst-dlg">
            <div className="tb-pst-ths is-s">
              {cur2.media
                .filter((m) => m.url)
                .map((m, i) => (
                  <figure key={`${m.fileId}-${i}`} className="tb-pst-th is-d">
                    {m.type === 'video' ? (
                      <video
                        src={m.url!}
                        muted
                        playsInline
                        preload="metadata"
                      />
                    ) : (
                      <img src={m.url!} alt="" />
                    )}
                    <span className="tb-pst-kind">{SLOT_TAG[m.slot]}</span>
                  </figure>
                ))}
            </div>
            <p className="tb-pst-meta">
              <span className="tb-pst-st">
                <Dot tone={P_TONE[cur2.status][0]} />
                {P_TONE[cur2.status][1]}
              </span>{' '}
              ·{' '}
              {cur2.scheduledAt
                ? `${dtKo(cur2.scheduledAt)} 예약`
                : '시각 안 정함'}
            </p>
            <Progress p={cur2} />
            <TargetList p={cur2} />
          </div>
        </MktDialog>
      ) : null}
    </>
  );


  if (make)
    return (
      <PostNew
        key={make.key}
        draftKey={make.key}
        onNew={() => openNew()}
        rows={rows}
        posts={L}
        initial={make.init}
        onExit={() => {
          setMake(null);
          window.scrollTo(0, 0);
          load();
          [6000, 20000].forEach((ms) => setTimeout(load, ms));
        }}
      />
    );
  return (
    <div className={`tb-pst${phone ? ' is-ph' : ''}`}>
      <PostDraftAlert canClear onGo={(k) => openNew(null, k)} />
      {phone ? (
        <div className="tb-pst-ph">
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            onClick={() => openNew()}
          >
            게시글 만들기
          </button>
          <p>사진 한 번으로 여러 매장 인스타 · 스레드에 같이 올려요</p>
        </div>
      ) : null}
      {list}
      {rest}
    </div>
  );
}
