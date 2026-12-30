'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useChipSort } from '@/components/use-chip-sort';
import { Icon, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { MKT_PAGES, igHandle, openStores, today, type Store } from '../common';
import {
  CH_KO,
  PST_BASE,
  PST_TAGS,
  PST_TAG_MAX,
  T_ST,
  dtKo,
  fitFeed,
  hm,
  pstFill,
  pstNextSlot,
  pstTagCount,
  pstTagLine,
  pstTagList,
  pstTargets,
  pstThFrom,
  pstVaried,
  pstVars,
  uploadFile,
  ymd,
  type Md,
  type PStatus,
  type PostRow,
  type Slot,
  type Target,
} from '../post';
import {
  ExtIcon,
  MktAlert,
  MktDialog,
  MktEmpty,
  MktSeg,
  MktSkN,
  usePhone,
  type Tone,
} from './mkt-ui';
import './post-n.css';
import { DateTimeField } from '@/components/date-field';

/**
 * 마케팅 > 전 매장 게시물 (/mkt/post) 2차.
 * 더비서 라이트 '게시글 만들기'와 같은 순서(2026-12-30): 사진 · 영상을 한 번 넣고 → 어느 매장에 → 어떻게(게시물 · 릴스 · 스토리 · 스레드) → 글 → 매장별 글 → 언제.
 * 서버는 칸(post · reel · story · th)마다 미디어를 받으므로, 올릴 때 화면이 넣은 것을 칸마다 나눠 보낸다 (toSlots).
 * 모양은 Krea 업로드 화면에서 가져온 원리:
 *  - 빈 올리기 칸은 회색 덩어리 하나(그림 · 한 줄 · 규칙 · 올리기). 넣으면 칸이 줄고 사진은 흰 위에 크게
 *  - 지난 사진 고르기 창은 고른 순서를 번호로
 *  - 맨 아래 회색 받침에 준비 상태 + 실행 버튼
 *  - 결과는 대표 사진 + 상태 + 진행
 * 데이터 · 처리는 옛 화면(post.tsx)과 같다: files/upload · mkt/posts · mkt/posts/captions · mkt/posts/:id/(schedule|now|cancel|retry)
 */

const SLOT_TAG: Record<Slot, string> = {
  post: '게시물',
  reel: '릴스',
  story: '스토리',
  th: '스레드',
};
const ACCEPT = {
  image: 'image/jpeg,image/png,image/webp,image/heic',
  video: 'video/mp4,video/quicktime',
  any: 'image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime',
} as const;
/** 한 게시물에 넣을 수 있는 사진 · 영상 수 (인스타 · 스레드 묶음 최대) */
const MAX_MD = 10;

/** 넣은 사진 · 영상 한 개. 인스타 게시물 비율(4:5 ~ 1.91:1)에 맞춰 자른 사진이 따로 있으면 feed */
type Mx = Md & { feed?: Md };

/** 어떻게 올릴까요 (라이트와 같은 네 가지) */
type Ch = 'ig' | 'reel' | 'story' | 'th';
const CHS: Ch[] = ['ig', 'reel', 'story', 'th'];
const CH_LABEL: Record<Ch, string> = {
  ig: '인스타 게시물',
  reel: '릴스',
  story: '스토리',
  th: '스레드',
};

/** 넣은 것을 칸마다 나눈다: 게시물은 사진(잘린 것), 릴스는 첫 영상, 스토리는 첫 번째 1개, 스레드는 사진(없으면 영상 1개) */
function toSlots(md: Mx[]): Record<Slot, Md[]> {
  const img = md.filter((m) => m.type === 'image');
  const vid = md.filter((m) => m.type === 'video');
  return {
    post: img.slice(0, MAX_MD).map((m) => m.feed ?? m),
    reel: vid.slice(0, 1),
    story: md.slice(0, 1),
    th: img.length ? img.slice(0, MAX_MD) : vid.slice(0, 1),
  };
}

/** 그 방식으로 올릴 수 있는지, 아래 작은 글 */
function chState(c: Ch, md: Mx[]): [boolean, string] {
  const img = md.some((m) => m.type === 'image');
  const vid = md.some((m) => m.type === 'video');
  if (c === 'ig')
    return img ? [true, '사진 · 4:5로 맞춰요'] : [false, '사진을 넣으면'];
  if (c === 'reel')
    return vid ? [true, '첫 번째 영상'] : [false, '영상을 넣으면'];
  if (c === 'story')
    return md.length
      ? [true, '첫 번째 1개 · 24시간']
      : [false, '사진 · 영상을 넣으면'];
  return [true, md.length ? '글 + 사진' : '글만'];
}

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

/* ---------- 사진 한 칸 (순서 번호 · 앞뒤 · 빼기) ---------- */
function Thumb({
  m,
  i,
  n,
  onMove,
  onRm,
  size,
}: {
  m: Md;
  i: number;
  n: number;
  onMove: (d: number) => void;
  onRm: () => void;
  size: 'l' | 's';
}) {
  return (
    <figure className={`tb-pst-th is-${size}${m.fileId ? '' : ' is-up'}`}>
      {m.type === 'video' ? (
        <video src={m.url} muted playsInline />
      ) : (
        <img src={m.url} alt={`${i + 1}번째`} />
      )}
      <span className="tb-pst-no">{i + 1}</span>
      {m.type === 'video' ? <span className="tb-pst-kind">영상</span> : null}
      {!m.fileId ? <span className="tb-pst-kind">올리는 중</span> : null}
      <span className="tb-pst-tctl">
        {i > 0 ? (
          <button type="button" aria-label="앞으로" onClick={() => onMove(-1)}>
            <Icon name="chevL" size={16} />
          </button>
        ) : null}
        {i < n - 1 ? (
          <button type="button" aria-label="뒤로" onClick={() => onMove(1)}>
            <Icon name="chevR" size={16} />
          </button>
        ) : null}
        <button type="button" aria-label="빼기" onClick={onRm}>
          <Icon name="trash" size={16} />
        </button>
      </span>
    </figure>
  );
}

/** 끌어다 놓기 받는 칸: 파일을 놓으면 onFiles */
function useDrop(onFiles: (f: File[]) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    bind: {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        if (!over) setOver(true);
      },
      onDragLeave: (e: DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setOver(false);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        const f = Array.from(e.dataTransfer.files || []);
        if (f.length) onFiles(f);
      },
    },
  };
}

/** 파일 고르기 버튼 (label 안에 숨은 input) */
function PickBtn({
  cls,
  children,
  onFiles,
}: {
  cls: string;
  children: ReactNode;
  onFiles: (f: File[]) => void;
}) {
  return (
    <label className={cls}>
      <input
        type="file"
        hidden
        multiple
        accept={ACCEPT.any}
        onChange={(e) => {
          const f = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (f.length) onFiles(f);
        }}
      />
      {children}
    </label>
  );
}

/* ---------- 지난 게시물 사진에서 고르기 (고른 순서를 번호로) ---------- */
function PastPicker({
  posts,
  room,
  onPick,
  onClose,
}: {
  posts: PostRow[];
  room: number;
  onPick: (m: Md[]) => void;
  onClose: () => void;
}) {
  const pool = useMemo(() => {
    const seen = new Set<string>();
    const L: (Md & { from: string })[] = [];
    posts.forEach((p) =>
      p.media.forEach((m) => {
        if (!m.url || !m.fileId || seen.has(m.fileId)) return;
        seen.add(m.fileId);
        L.push({ url: m.url, type: m.type, fileId: m.fileId, from: p.title });
      }),
    );
    return L;
  }, [posts]);
  const [sel, setSel] = useState<string[]>([]);
  const max = Math.max(0, room);
  const tap = (id: string) =>
    setSel((s) =>
      s.includes(id)
        ? s.filter((x) => x !== id)
        : s.length >= max
          ? (toast(`${max}개까지 더 넣을 수 있어요`), s)
          : [...s, id],
    );
  return (
    <MktDialog
      wide
      title="지난 게시물 사진 · 영상에서 고르기"
      onClose={onClose}
      foot={
        <>
          <span className="tb-pst-pick-n">
            {sel.length
              ? `${sel.length}개 골랐어요 · 누른 순서대로 넣어요`
              : `${max}개까지 더 넣을 수 있어요`}
          </span>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            disabled={!sel.length}
            onClick={() => {
              onPick(
                sel
                  .map((id) => pool.find((x) => x.fileId === id)!)
                  .map(({ url, type, fileId }) => ({ url, type, fileId })),
              );
              onClose();
            }}
          >
            넣기
          </button>
        </>
      }
    >
      {pool.length ? (
        <ul className="tb-pst-pick">
          {pool.map((m) => {
            const at = sel.indexOf(m.fileId!);
            return (
              <li key={m.fileId}>
                <button
                  type="button"
                  aria-pressed={at >= 0}
                  title={m.from}
                  onClick={() => tap(m.fileId!)}
                >
                  {m.type === 'video' ? (
                    <video src={m.url} muted playsInline />
                  ) : (
                    <img src={m.url} alt="" />
                  )}
                  {at >= 0 ? (
                    <span className="tb-pst-no is-on">{at + 1}</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <MktEmpty head="쓸 수 있는 지난 사진 · 영상이 없어요">
          새로 올리면 다음부터 여기서 고를 수 있어요.
        </MktEmpty>
      )}
    </MktDialog>
  );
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
const capBody = (c: string) => {
  const L = c.trimEnd().split('\n');
  let i = L.length;
  while (i > 0 && (!L[i - 1].trim() || /^\s*#/.test(L[i - 1]))) i--;
  return L.slice(0, i).join('\n').trimEnd();
};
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

type Act = 'cancel' | 'retry' | 'delete' | 'now';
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
  const done = p.targets.filter((t) => t.status === 'posted').length;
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
      {p.status === 'DRAFT' ||
      p.status === 'CANCELED' ||
      (p.status === 'FAILED' && done === 0) ? (
        <button type="button" className="tb-btn is-s" onClick={onEdit}>
          불러와서 고치기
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
      {p.media.length > 1 ? (
        <span className="tb-pst-kind">{p.media.length}</span>
      ) : m?.type === 'video' ? (
        <span className="tb-pst-kind">영상</span>
      ) : null}
    </span>
  );
}

export function PostN({ rows }: { rows: Store[] | null }) {
  const router = useRouter();
  const lv = useOption('mkt_pst_list');
  const open = openStores(rows);
  const T = useMemo(() => pstTargets(open), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const no = open.filter((s) => !igHandle(s.links?.insta));

  const [md, setMd] = useState<Mx[]>([]);
  /** 어떻게 올릴까요. 사람이 한 번 고치면(touched) 넣은 것에 따라 바꾸지 않는다 */
  const [kinds, setKinds] = useState<Record<Ch, boolean>>({
    ig: true,
    reel: true,
    story: false,
    th: true,
  });
  const touched = useRef(false);
  const [title, setTitle] = useState('');
  const [base, setBase] = useState(PST_BASE);
  /** 해시태그는 글과 따로 둔다. 올릴 때 매장 글 끝에 매장 단어로 바꿔 붙인다 */
  const [tags, setTags] = useState<string[]>(() => pstTagList(PST_TAGS));
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [when, setWhen] = useState<'now' | 'next' | 'at'>('next');
  const [whenAt, setWhenAt] = useState('');
  const [caps, setCaps] = useState<Record<string, string>>({});
  const [thCaps, setThCaps] = useState<Record<string, string>>({});
  const baseRef = useRef<HTMLTextAreaElement>(null);
  const [pid, setPid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(0);
  const [posts, setPosts] = useState<PostRow[] | null>(null);
  const [storage, setStorage] = useState<boolean | null>(null);
  const [past, setPast] = useState(false);
  const [ask, setAsk] = useState(false);
  const [lf, setLf] = useState<LF>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [dlg, setDlg] = useState<string | null>(null);
  const [fixId, setFixId] = useState<string | null>(null);
  const phone = usePhone();
  const [flow, setFlow] = useState(false);
  const [fs, setFs] = useState(0);
  const flowBody = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!flow) return;
    const el = document.documentElement;
    const was = el.style.overflow;
    el.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.tb-mkt-dlg-bg'))
        setFlow(false);
    };
    document.addEventListener('keydown', key);
    return () => {
      el.style.overflow = was;
      document.removeEventListener('keydown', key);
    };
  }, [flow]);

  const load = useCallback(() => {
    api<PostRow[]>('mkt/posts')
      .then(setPosts)
      .catch((e: Error) => toast(e.message));
  }, []);
  /** 저장해 둔 해시태그 (없으면 화면 기본값). 넣고 빼고 순서를 바꾸면 바로 저장한다 */
  const savedTags = useRef<string[]>(pstTagList(PST_TAGS));
  const tagTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeTags = (v: string[]) => {
    setTags(v);
    savedTags.current = v;
    if (tagTimer.current) clearTimeout(tagTimer.current);
    tagTimer.current = setTimeout(() => {
      api('mkt/settings', { method: 'PUT', body: { postTags: v } }).catch(
        (e: Error) => toast(`해시태그를 저장하지 못했어요. ${e.message}`),
      );
    }, 400);
  };
  useEffect(() => {
    load();
    api<{ postTags?: string[] | null }>('mkt/settings')
      .then((r) => {
        if (!r.postTags) return;
        savedTags.current = r.postTags.slice(0, PST_TAG_MAX);
        // 이미 손대기 시작했으면(고치기로 연 게시물 등) 그대로 둔다
        setTags((cur) =>
          cur.join(' ') === pstTagList(PST_TAGS).join(' ')
            ? savedTags.current
            : cur,
        );
      })
      .catch(() => undefined);
    api<{ enabled: boolean }>('files/status')
      .then((r) => setStorage(r.enabled))
      .catch(() => setStorage(null));
  }, [load]);

  const selT = T.filter((t) => sel[t.key]);
  const selN = selT.length;
  /** 실제로 올릴 방식 = 고른 것 중 넣은 것으로 올릴 수 있는 것 */
  const chs = Object.fromEntries(
    CHS.map((c) => [c, kinds[c] && chState(c, md)[0]]),
  ) as Record<Ch, boolean>;
  const chList = CHS.filter((c) => chs[c]);
  const firstImg = md[0] ?? null;
  const nMd = md.length;
  const nFeed = md.filter((m) => m.type === 'image').length;
  // 처음엔 넣은 것에 맞춰 고른다: 사진이 있으면 게시물, 영상이 있으면 릴스
  const hasImg = nFeed > 0;
  const hasVid = md.some((m) => m.type === 'video');
  useEffect(() => {
    if (touched.current) return;
    setKinds((k) => ({ ...k, ig: hasImg, reel: hasVid }));
  }, [hasImg, hasVid]);
  const toggleCh = (c: Ch) => {
    touched.current = true;
    setKinds((k) => ({ ...k, [c]: !k[c] }));
  };
  const nx = pstNextSlot();
  const nxText = `${ymd(nx) === today() ? '오늘' : '내일'} ${hm(nx)}`;

  /* ----- 사진 · 영상 넣기: 한 번 넣으면 게시물 · 릴스 · 스토리 · 스레드가 같이 쓴다 ----- */
  /** 파일 하나 올리고 끝나면 id 를 채운다. 실패하면 그 칸을 뺀다 */
  const send = (f: File, local: string, feed: boolean) => {
    setUp((n) => n + 1);
    uploadFile(f)
      .then((r) =>
        setMd((L) =>
          L.map((x) =>
            feed
              ? x.feed?.url === local
                ? { ...x, feed: { ...x.feed, fileId: r.id } }
                : x
              : x.url === local
                ? { ...x, fileId: r.id }
                : x,
          ),
        ),
      )
      .catch((e: Error) => {
        toast(`${f.name}: ${e.message}`);
        setMd((L) =>
          L.filter((x) => (feed ? x.feed?.url !== local : x.url !== local)),
        );
      })
      .finally(() => setUp((n) => n - 1));
  };
  const pick = async (files: File[]) => {
    const ok = files.filter((f) => /^(image|video)\//.test(f.type));
    if (ok.length < files.length) toast('사진이나 영상만 넣을 수 있어요');
    const list = ok.slice(0, Math.max(0, MAX_MD - md.length));
    if (list.length < ok.length)
      toast(`사진 · 영상은 ${MAX_MD}개까지 넣을 수 있어요`);
    if (!list.length) return;
    // 인스타 게시물 비율에 안 맞는 사진은 잘린 것을 따로 만들어 게시물에만 쓴다 (스레드 · 스토리는 원본)
    const fit = await Promise.all(list.map(fitFeed));
    const add: Mx[] = list.map((f, i) => ({
      url: URL.createObjectURL(f),
      type: f.type.startsWith('video') ? 'video' : 'image',
      ...(fit[i] !== f
        ? { feed: { url: URL.createObjectURL(fit[i]), type: 'image' as const } }
        : {}),
    }));
    if (add.some((m) => m.feed))
      toast(
        '인스타 게시물에는 비율(세로 4:5 ~ 가로 1.91:1)에 맞게 가운데를 잘라 올려요',
      );
    setMd((L) => [...L, ...add].slice(0, MAX_MD));
    list.forEach((f, i) => {
      send(f, add[i].url, false);
      if (add[i].feed) send(fit[i], add[i].feed!.url, true);
    });
  };
  const addPast = (L: Md[]) =>
    setMd((m) =>
      m
        .concat(L.filter((x) => !m.some((y) => y.fileId === x.fileId)))
        .slice(0, MAX_MD),
    );
  const mv = (i: number, d: number) =>
    setMd((m) => {
      const a = m.slice();
      const j = i + d;
      if (j < 0 || j >= a.length) return m;
      [a[i], a[j]] = [a[j], a[i]];
      return a;
    });
  const rm = (i: number) => setMd((m) => m.filter((_, x) => x !== i));
  const room = MAX_MD - md.length;

  const ins = (t: string) => {
    const el = baseRef.current;
    if (!el) return;
    const a = el.selectionStart || el.value.length;
    const v = el.value.slice(0, a) + t + el.value.slice(el.selectionEnd || a);
    setBase(v);
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = a + t.length;
    });
  };
  const make = () => {
    if (!selT.length) return toast('먼저 올릴 매장 계정을 골라 주세요');
    const c = { ...caps };
    const tc = { ...thCaps };
    selT.forEach((t, i) => {
      const v = pstVars(t);
      c[t.key] = pstVaried(base, v, t.key, i);
      tc[t.key] = pstThFrom(c[t.key], v);
    });
    setCaps(c);
    setThCaps(tc);
  };
  /** 인스타에 올라갈 글 = 매장 글 + 해시태그 줄 */
  const igCap = (t: Target) =>
    [(caps[t.key] ?? '').trim(), pstTagLine(tags, pstVars(t))]
      .filter(Boolean)
      .join('\n\n');
  /** AI 초안: 넣은 사진을 보고 게시물 이름 · 기본 글을 쓴다. 기본 글을 고쳐 뒀으면 그 내용을 메모로 같이 넘긴다 */
  const [drafting, setDrafting] = useState(false);
  const aiDraft = async () => {
    const ids = md
      .filter((m) => m.type !== 'video' && m.fileId)
      .map((m) => m.fileId!);
    const hint = base.trim() && base !== PST_BASE ? base : '';
    if (!ids.length && !hint)
      return toast(
        '먼저 사진을 넣거나, 기본 글에 쓰고 싶은 내용을 적어 주세요',
      );
    setDrafting(true);
    try {
      const r = await api<{ title: string; body: string; photos: number }>(
        'mkt/posts/draft',
        { body: { fileIds: ids, hint } },
      );
      if (r.title) setTitle(r.title);
      setBase(r.body);
      toast(
        r.photos
          ? `사진 ${r.photos}장을 보고 초안을 썼어요. 고쳐서 쓰세요`
          : '적어 둔 내용으로 초안을 썼어요. 고쳐서 쓰세요',
      );
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setDrafting(false);
    }
  };
  const aiWrite = async () => {
    if (!selT.length) return toast('먼저 올릴 매장 계정을 골라 주세요');
    setBusy(true);
    try {
      const r = await api<Record<string, string>>('mkt/posts/captions', {
        body: {
          base,
          tags: pstTagLine(tags),
          targets: selT.map((t) => ({ key: t.key, vars: pstVars(t) })),
        },
      });
      const c = { ...caps };
      const tc = { ...thCaps };
      selT.forEach((t) => {
        if (!r[t.key]) return;
        const v = pstVars(t);
        c[t.key] = capBody(pstFill(r[t.key], v));
        tc[t.key] = pstThFrom(c[t.key], v);
      });
      setCaps(c);
      setThCaps(tc);
      toast(`${Object.keys(r).length}곳 글을 새로 썼어요`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** 흐름 단계 옮기기. 매장별 글 단계로 넘어갈 때 글이 비어 있으면 기본 글로 채워 둔다 */
  const goStep = (n: number) => {
    if (
      n === 4 &&
      fs < 4 &&
      selN &&
      (chs.ig || chs.reel) &&
      selT.some((t) => !(caps[t.key] ?? '').trim())
    )
      make();
    setAsk(false);
    setFs(n);
    requestAnimationFrame(() => flowBody.current?.scrollTo(0, 0));
  };
  const reset = () => {
    setPid(null);
    setMd([]);
    touched.current = false;
    setKinds({ ig: true, reel: true, story: false, th: true });
    setTitle('');
    setBase(PST_BASE);
    setTags(savedTags.current);
    setSel({});
    setCaps({});
    setThCaps({});
    setWhen('next');
    setWhenAt('');
    setAsk(false);
  };
  const dto = () => {
    const S = toSlots(md);
    const media = (Object.keys(S) as Slot[])
      .filter((slot) => chs[slot === 'post' ? 'ig' : slot])
      .flatMap((slot) =>
        S[slot].map((m, sort) => ({ fileId: m.fileId!, slot, sort })),
      );
    const targets = selT.flatMap((t) => {
      const b = {
        handle: t.handle,
        name: t.name,
        hq: t.hq,
        storeIds: t.stores.map((x) => x.id),
      };
      const L: { channel: 'ig' | 'reel' | 'story' | 'th'; caption: string }[] =
        [];
      if (chs.ig) L.push({ channel: 'ig', caption: igCap(t) });
      if (chs.reel) L.push({ channel: 'reel', caption: igCap(t) });
      if (chs.story) L.push({ channel: 'story', caption: '' });
      if (chs.th)
        L.push({ channel: 'th', caption: (thCaps[t.key] ?? '').slice(0, 500) });
      return L.map((x) => ({ ...b, ...x }));
    });
    const at =
      when === 'now'
        ? new Date()
        : when === 'at' && whenAt
          ? new Date(whenAt)
          : nx;
    return {
      title: title.trim() || `${ymd(new Date())} 게시물`,
      body: base,
      tags: pstTagLine(tags),
      scheduledAt: at.toISOString(),
      media,
      targets,
    };
  };
  /** 올리기 전에 막히는 것 (없으면 null) */
  const block = (): string | null => {
    if (up > 0) return '사진 · 영상을 아직 올리는 중이에요';
    if (!chList.length) return "'어떻게 올릴까요'에서 하나 이상 골라 주세요";
    if (!selN) return '올릴 매장 계정을 골라 주세요';
    if ((chs.ig || chs.reel) && selT.some((t) => !(caps[t.key] ?? '').trim()))
      return "'매장별 글 만들기'를 먼저 눌러 주세요";
    if (chs.ig || chs.reel) {
      const over = selT.find((t) => pstTagCount(igCap(t)) > PST_TAG_MAX);
      if (over)
        return `@${over.handle} 글의 해시태그가 ${PST_TAG_MAX}개를 넘어요. 인스타는 ${PST_TAG_MAX}개까지만 받아요`;
    }
    if (when === 'at' && !whenAt) return '올릴 날짜 · 시간을 정해 주세요';
    return null;
  };
  const save = async (approve: boolean) => {
    const b = block();
    if (b) return toast(b);
    const d = dto();
    setBusy(true);
    try {
      const r = await api<PostRow>(pid ? `mkt/posts/${pid}` : 'mkt/posts', {
        method: pid ? 'PUT' : 'POST',
        body: d,
      });
      if (approve) {
        await api(`mkt/posts/${r.id}/schedule`, {
          body: when === 'now' ? { now: true } : { scheduledAt: d.scheduledAt },
        });
        toast(
          when === 'now'
            ? '올리기 시작했어요. 잠시 뒤 목록에 링크가 보여요'
            : '승인했어요. 예약 시각에 차례로 올라가요',
        );
        reset();
        setFlow(false);
        if (when === 'now') [6000, 20000].forEach((ms) => setTimeout(load, ms));
      } else {
        setPid(r.id);
        toast('임시 저장했어요');
      }
      load();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
      setAsk(false);
    }
  };
  const edit = (p: PostRow) => {
    const M = (slot: Slot) =>
      p.media
        .filter((m) => m.slot === slot && m.url)
        .map((m) => ({ url: m.url!, type: m.type, fileId: m.fileId }));
    // 칸마다 나뉘어 저장된 것을 한 줄로 모은다. 게시물 사진(잘린 것)이 있으면 스레드 사진은 같은 사진으로 본다
    const post = M('post');
    const rest = [...M('reel'), ...M('story'), ...M('th')].filter(
      (m) => !(post.length && m.type === 'image'),
    );
    const all: Mx[] = [];
    for (const m of [...post, ...rest])
      if (!all.some((x) => x.fileId === m.fileId)) all.push(m);
    setPid(p.id);
    setMd(all.slice(0, MAX_MD));
    touched.current = true;
    const on = new Set(p.targets.map((t) => t.channel));
    setKinds({
      ig: on.has('ig'),
      reel: on.has('reel'),
      story: on.has('story'),
      th: on.has('th'),
    });
    setTitle(p.title);
    setBase(p.body);
    setTags(pstTagList(p.tags).slice(0, PST_TAG_MAX));
    const keys = new Set(p.targets.map((t) => t.handle));
    setSel(
      Object.fromEntries(
        T.filter((t) => keys.has(t.handle)).map((t) => [t.key, true]),
      ),
    );
    setCaps(
      Object.fromEntries(
        p.targets
          .filter((t) => t.channel === 'ig' || t.channel === 'reel')
          .map((t) => [t.handle, capBody(t.caption)]),
      ),
    );
    setThCaps(
      Object.fromEntries(
        p.targets
          .filter((t) => t.channel === 'th')
          .map((t) => [t.handle, t.caption]),
      ),
    );
    if (p.scheduledAt) {
      setWhen('at');
      setWhenAt(
        new Date(new Date(p.scheduledAt).getTime() + 9 * 3600e3)
          .toISOString()
          .slice(0, 16),
      );
    }
    setDlg(null);
    if (phone) {
      setFs(0);
      setAsk(false);
      setFlow(true);
    } else window.scrollTo(0, 0);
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
        if (pid === p.id) reset();
        setDlg(null);
      }
      load();
      if (a === 'now') [6000, 20000].forEach((ms) => setTimeout(load, ms));
    } catch (e) {
      toast((e as Error).message);
    }
  };

  /* ----- 1. 사진 · 영상: 큰 올리기 칸 하나 ----- */
  const thumbs = md.map((m, i) => (
    <Thumb
      key={m.url}
      m={m}
      i={i}
      n={md.length}
      size="l"
      onMove={(d) => mv(i, d)}
      onRm={() => rm(i)}
    />
  ));
  const dropA = useDrop((f) => void pick(f));

  /* ----- 맨 아래 받침: 준비 상태 ----- */
  const b = block();
  const willN = new Set(selT.map((t) => t.handle)).size;
  const capN = selT.filter((t) => (caps[t.key] ?? '').trim()).length;
  const needCap = chs.ig || chs.reel;
  const whenText =
    when === 'now'
      ? '지금 바로'
      : when === 'at'
        ? whenAt
          ? dtKo(new Date(whenAt).toISOString())
          : '날짜 · 시간 정하기'
        : `${nxText} 예약`;
  const checks: [Tone, string][] = [
    [
      nMd || chs.th ? 'ok' : 'off',
      nMd ? `사진 · 영상 ${nMd}개` : chs.th ? '스레드 글만' : '올릴 것 없음',
    ],
    [
      chList.length ? 'ok' : 'off',
      chList.length
        ? chList.map((c) => SLOT_TAG[c === 'ig' ? 'post' : c]).join(' · ')
        : '올릴 방식 안 고름',
    ],
    [selN ? 'ok' : 'off', selN ? `매장 계정 ${selN}곳` : '매장 안 고름'],
    [
      !selN ? 'off' : !needCap ? 'ok' : capN === selN ? 'ok' : 'warn',
      !needCap
        ? selN
          ? '인스타 글 필요 없음'
          : '매장별 글 아직'
        : `매장별 글 ${capN}/${selN}곳`,
    ],
    [when === 'at' && !whenAt ? 'warn' : 'ok', whenText],
  ];

  /* ----- 목록 ----- */
  const L = posts ?? [];
  const cnt = (f: LF) =>
    f === 'all' ? L.length : L.filter((p) => LF_OF[p.status] === f).length;
  const shown = lf === 'all' ? L : L.filter((p) => LF_OF[p.status] === lf);
  const cur2 = dlg ? (L.find((p) => p.id === dlg) ?? null) : null;
  const fixP = fixId ? (L.find((p) => p.id === fixId) ?? null) : null;

  /** 단계 머리. 다 채우면 번호 자리가 체크로 바뀐다 (라이트와 같이) */
  const step = (
    n: number,
    t: string,
    d?: ReactNode,
    a?: ReactNode,
    done?: boolean,
  ) => (
    <header className="tb-pst-h">
      <span className={`tb-pst-n${done ? ' is-done' : ''}`}>
        {done ? <Icon name="check" size={16} /> : n}
      </span>
      <h2>{t}</h2>
      {d ? <p>{d}</p> : null}
      {a ? <div className="tb-pst-ha">{a}</div> : null}
    </header>
  );

  const alertPid = pid ? (
    <MktAlert
      tone="info"
      head="불러온 게시물을 고치는 중"
      action={
        <button type="button" className="tb-btn is-s" onClick={reset}>
          새로 쓰기
        </button>
      }
    >
      저장하면 이 게시물이 바뀌어요.
    </MktAlert>
  ) : null;
  const alertStorage =
    storage === false ? (
      <MktAlert tone="risk" head="사진 · 영상 저장소가 아직 없어요">
        서버에 저장소 설정을 넣어야 올릴 수 있어요.
      </MktAlert>
    ) : null;
  const sec1 = (
    <section className="tb-pst-sec">
      {step(
        1,
        '사진 · 영상',
        `한 번 넣으면 게시물 · 릴스 · 스토리 · 스레드에 같이 써요 · ${MAX_MD}개까지`,
        undefined,
        nMd > 0,
      )}
      <div className="tb-pst-up is-a">
        {md.length === 0 ? (
          <div
            className={`tb-pst-drop${dropA.over ? ' is-over' : ''}`}
            {...dropA.bind}
          >
            <span className="tb-pst-art" aria-hidden="true">
              <i />
              <i />
              <i>
                <Icon name="image" size={24} />
              </i>
            </span>
            <b>사진 · 영상을 여기로 끌어다 놓거나 올려 주세요</b>
            <span>
              첫 번째가 대표예요. 릴스는 영상, 스토리는 첫 번째 1개가 올라가요
            </span>
            <span className="tb-pst-drop-a">
              <PickBtn cls="tb-btn tb-btn-pri" onFiles={(f) => void pick(f)}>
                <Icon name="up" size={16} />
                사진 · 영상 올리기
              </PickBtn>
              <button
                type="button"
                className="tb-btn"
                onClick={() => setPast(true)}
              >
                지난 게시물에서 고르기
              </button>
            </span>
          </div>
        ) : (
          <>
            <div
              className={`tb-pst-drop is-bar${dropA.over ? ' is-over' : ''}`}
              {...dropA.bind}
            >
              <span>
                <b>{md.length}개</b> ·{' '}
                {room > 0
                  ? `${room}개 더 넣을 수 있어요. 끌어다 놓아도 돼요`
                  : '더 넣을 수 없어요'}
              </span>
              {room > 0 ? (
                <>
                  <button
                    type="button"
                    className="tb-btn"
                    onClick={() => setPast(true)}
                  >
                    지난 게시물에서
                  </button>
                  <PickBtn
                    cls="tb-btn tb-btn-dark"
                    onFiles={(f) => void pick(f)}
                  >
                    <Icon name="up" size={16} />더 넣기
                  </PickBtn>
                </>
              ) : null}
            </div>
            <div className="tb-pst-ths">{thumbs}</div>
            {base === PST_BASE && !title ? (
              <div className="tb-pst-ai">
                <button
                  type="button"
                  className="tb-btn tb-btn-dark"
                  disabled={drafting || up > 0}
                  onClick={() =>
                    void aiDraft().then(() =>
                      document.getElementById('pst-text')?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      }),
                    )
                  }
                >
                  <Icon name="ai" size={16} />
                  {drafting ? 'AI 가 쓰는 중' : 'AI 초안 쓰기'}
                </button>
                <span>사진을 보고 게시물 이름과 기본 글을 써요</span>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
  /* ----- 3. 어떻게 올릴까요 ----- */
  const secHow = (
    <section className="tb-pst-sec">
      {step(
        3,
        '어떻게 올릴까요',
        '넣은 사진 · 영상에 맞춰 골라 뒀어요. 눌러서 바꿀 수 있어요',
        undefined,
        chList.length > 0,
      )}
      <ul className="tb-pst-accs is-ch">
        {CHS.map((c) => {
          const [ok, hint] = chState(c, md);
          const on = ok && kinds[c];
          return (
            <li key={c}>
              <button
                type="button"
                className="tb-pst-acc"
                aria-pressed={on}
                disabled={!ok}
                onClick={() => toggleCh(c)}
              >
                <span className="tb-pst-box">
                  {on ? <Icon name="check" size={16} /> : null}
                </span>
                <span className="tb-pst-acc-t">
                  <b>{CH_LABEL[c]}</b>
                  <span>{hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
  const sec2 = (
    <section className="tb-pst-sec" id="pst-text">
      {step(
        4,
        '글 쓰기',
        '{지역} 같은 단어는 매장마다 자동으로 바뀌어요',
        <button
          type="button"
          className="tb-btn is-s"
          disabled={drafting}
          title="넣은 사진(영상 빼고 4장까지)을 보고 게시물 이름과 기본 글을 써요. 기본 글을 고쳐 뒀으면 그 내용을 방향으로 삼아요"
          onClick={() => void aiDraft()}
        >
          <Icon name="ai" size={16} />
          {drafting ? 'AI 가 쓰는 중' : 'AI 초안'}
        </button>,
        base.trim() !== '' && base !== PST_BASE,
      )}
      <div className="tb-pst-form">
        <label className="tb-pst-f">
          <span>게시물 이름 · 앱에서만 보여요</span>
          <input
            className="tb-in"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="예: 12월 첫째 주 철판 쭈꾸미"
          />
        </label>
        <div className="tb-pst-f">
          <span className="tb-pst-f-h">
            기본 글
            <span className="tb-pst-vars">
              {['매장', '지역', '동네', '영업시간'].map((k) => (
                <button
                  key={k}
                  type="button"
                  className="tb-btn is-s"
                  onClick={() => ins(`{${k}}`)}
                >
                  {`{${k}}`} 넣기
                </button>
              ))}
            </span>
          </span>
          <textarea
            ref={baseRef}
            className="tb-in tb-pst-ta"
            rows={7}
            value={base}
            onChange={(e) => setBase(e.target.value)}
          />
        </div>
        <TagChips value={tags} onChange={changeTags} saved />
      </div>
    </section>
  );
  const sec3 = (
    <section className="tb-pst-sec">
      {step(
        2,
        '어느 매장에 올릴까요',
        `매장 계정 ${T.length}곳 중 ${selN}곳`,
        <button
          type="button"
          className="tb-btn is-s"
          onClick={() =>
            setSel(Object.fromEntries(T.map((t) => [t.key, selN < T.length])))
          }
        >
          {selN < T.length ? '모두 고르기' : '모두 빼기'}
        </button>,
        selN > 0,
      )}
      <ul className="tb-pst-accs">
        {T.map((t) => (
          <li key={t.key}>
            <button
              type="button"
              className="tb-pst-acc"
              aria-pressed={!!sel[t.key]}
              onClick={() => setSel((o) => ({ ...o, [t.key]: !o[t.key] }))}
            >
              <span className="tb-pst-box">
                {sel[t.key] ? <Icon name="check" size={16} /> : null}
              </span>
              <span className="tb-pst-acc-t">
                <b>{t.name}</b>
                <span>@{t.handle}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {no.length ? (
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
      ) : null}
    </section>
  );
  const sec4 = (
    <section className="tb-pst-sec">
      {step(
        6,
        '언제 올릴까요',
        '기본은 점심 전 10:30, 저녁 전 16:50 중 다가오는 시각이에요',
        undefined,
        when !== 'at' || !!whenAt,
      )}
      <div className="tb-pst-when">
        <MktSeg
          label="올릴 때"
          value={when}
          onChange={setWhen}
          items={[
            ['now', '지금 바로'],
            ['next', `다음 매장 시간 · ${nxText}`],
            ['at', '날짜 · 시간 정하기'],
          ]}
        />
        {when === 'at' ? (
          <DateTimeField
            className="tb-pst-dt"
            value={whenAt}
            onChange={setWhenAt}
            ariaLabel="올릴"
          />
        ) : null}
      </div>
    </section>
  );
  const sec5 = (
    <section className="tb-pst-sec">
      {step(
        5,
        '매장별 글',
        '눌러서 바로 고칠 수 있어요',
        <>
          <button
            type="button"
            className="tb-btn is-s"
            onClick={aiWrite}
            disabled={busy}
          >
            AI로 매장마다 새로 쓰기
          </button>
          <button
            type="button"
            className="tb-btn is-s tb-btn-dark"
            onClick={make}
          >
            매장별 글 만들기
          </button>
        </>,
        !!selN && (!needCap || capN === selN),
      )}
      {selT.length ? (
        <ul className="tb-pst-pv">
          {selT.map((t) => {
            const c = caps[t.key] ?? '';
            return (
              <li key={t.key} className="tb-pst-card">
                <header>
                  <span className="tb-pst-av" aria-hidden="true">
                    {t.handle.slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <b>@{t.handle}</b>
                    <span>{t.name}</span>
                  </span>
                </header>
                <div className="tb-pst-img">
                  {firstImg ? (
                    firstImg.type === 'video' ? (
                      <video src={firstImg.url} muted playsInline />
                    ) : (
                      <img src={firstImg.url} alt="" />
                    )
                  ) : (
                    <span>
                      <Icon name="image" size={24} />
                      사진을 넣으면 보여요
                    </span>
                  )}
                  {chs.ig && nFeed > 1 ? (
                    <span className="tb-pst-kind">1/{nFeed}</span>
                  ) : null}
                </div>
                <textarea
                  className="tb-in tb-pst-ta"
                  rows={7}
                  placeholder="'매장별 글 만들기'를 누르면 채워져요"
                  value={c}
                  onChange={(e) =>
                    setCaps({ ...caps, [t.key]: e.target.value })
                  }
                  aria-label={`@${t.handle} 글`}
                />
                {(chs.ig || chs.reel) && tags.length ? (
                  <p className="tb-pst-tagline">
                    {pstTagLine(tags, pstVars(t))}
                  </p>
                ) : null}
                <p className="tb-pst-meta">
                  {c.length}자 · 인스타{' '}
                  {['게시물', '릴스']
                    .filter((_, x) => [chs.ig, chs.reel][x])
                    .join(' · ') || '글 안 씀'}
                </p>
                {chs.th ? (
                  <label className="tb-pst-f">
                    <span>
                      스레드 글 · {(thCaps[t.key] || '').length}/500자
                    </span>
                    <textarea
                      className="tb-in tb-pst-ta"
                      rows={4}
                      value={thCaps[t.key] || ''}
                      onChange={(e) =>
                        setThCaps({ ...thCaps, [t.key]: e.target.value })
                      }
                    />
                  </label>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <MktEmpty head="매장을 고르면 매장마다 글이 여기 나와요">
          위 2번에서 매장 계정을 골라 주세요.
        </MktEmpty>
      )}
    </section>
  );
  const tray = (
    <div className="tb-pst-tray">
      <ul className="tb-pst-checks" aria-label="준비 상태">
        {checks.map(([tone, t]) => (
          <li key={t}>
            <Dot tone={tone} />
            {t}
          </li>
        ))}
        {up > 0 ? (
          <li>
            <Dot tone="warn" />
            {up}개 올리는 중
          </li>
        ) : null}
      </ul>
      {ask ? (
        <div className="tb-pst-go is-ask" role="alert">
          <span>
            {when === 'now'
              ? `${willN}개 계정에 지금 바로 올릴까요?`
              : `${willN}개 계정에 ${dtKo(dto().scheduledAt)}부터 올릴까요?`}
          </span>
          <button
            type="button"
            className="tb-btn"
            onClick={() => setAsk(false)}
          >
            아니요
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            disabled={busy}
            onClick={() => void save(true)}
          >
            올리기
          </button>
        </div>
      ) : (
        <div className="tb-pst-go">
          {b ? <span className="tb-pst-why">{b}</span> : null}
          <button
            type="button"
            className="tb-btn"
            onClick={() => void save(false)}
            disabled={busy}
          >
            임시 저장
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            disabled={busy}
            onClick={() => (b ? toast(b) : setAsk(true))}
          >
            {when === 'now' ? '승인하고 지금 올리기' : '승인하고 올리기'}
          </button>
        </div>
      )}
    </div>
  );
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
                <Cover p={p} size="s" />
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
                    · 사진 · 영상 {p.media.length}개 · 계정{' '}
                    {new Set(p.targets.map((t) => t.handle)).size}곳
                  </p>
                  <div className="tb-pst-row-p">
                    <Progress p={p} />
                    <button
                      type="button"
                      className="tb-btn tb-btn-text"
                      aria-expanded={on}
                      onClick={() => setOpenId(on ? null : p.id)}
                    >
                      계정별 결과 {on ? '접기' : '보기'}
                      <Icon name="chevD" size={16} />
                    </button>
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
                <Actions
                  p={p}
                  onEdit={() => edit(p)}
                  onAct={(a) => void act(p, a)}
                />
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

      {past ? (
        <PastPicker
          posts={L}
          room={room}
          onPick={addPast}
          onClose={() => setPast(false)}
        />
      ) : null}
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

  if (!phone)
    return (
      <div className="tb-pst">
        {alertPid}
        {alertStorage}
        {sec1}
        {sec3}
        {secHow}
        {sec2}
        {sec5}
        {sec4}
        {tray}
        {list}
        {rest}
      </div>
    );

  /* ----- 폰(~860px): 목록이 먼저, 올리기는 한 화면에 한 단계씩 ----- */
  const FL: [string, ReactNode][] = [
    ['사진 · 영상', sec1],
    ['어느 매장에', sec3],
    ['어떻게', secHow],
    ['글 쓰기', sec2],
    ['매장별 글', sec5],
    ['언제', sec4],
    [
      '확인하고 올리기',
      <section key="done" className="tb-pst-sec">
        {step(
          7,
          '확인하고 올리기',
          b ??
            (when === 'now'
              ? '누르면 바로 올라가요'
              : '승인하면 정한 시각에 차례로 올라가요'),
        )}
        <ul className="tb-pst-sum" aria-label="준비 상태">
          {checks.map(([tone, t], i) => (
            <li key={t}>
              <button type="button" onClick={() => goStep([0, 2, 1, 4, 5][i])}>
                <Dot tone={tone} />
                <span>{t}</span>
                <em>고치기</em>
                <Icon name="chevR" size={16} />
              </button>
            </li>
          ))}
          {up > 0 ? (
            <li>
              <span className="tb-pst-sum-up">
                <Dot tone="warn" />
                {up}개 올리는 중
              </span>
            </li>
          ) : null}
        </ul>
      </section>,
    ],
  ];
  const last = FL.length - 1;
  const dirty = !!pid || nMd > 0 || selN > 0;
  const openFlow = () => {
    setFs(0);
    setAsk(false);
    setFlow(true);
  };
  return (
    <div className="tb-pst is-ph">
      {alertStorage}
      <div className="tb-pst-ph">
        <button type="button" className="tb-btn tb-btn-pri" onClick={openFlow}>
          <Icon name="up" size={16} />
          {dirty ? '쓰던 게시물 이어서 올리기' : '게시물 올리기'}
        </button>
        {dirty ? (
          <p>
            {pid
              ? '불러온 게시물을 고치는 중이에요'
              : '쓰던 내용이 남아 있어요'}
            <button
              type="button"
              className="tb-btn tb-btn-text"
              onClick={() =>
                window.confirm(
                  '쓰던 내용을 지울까요? 지우면 되돌릴 수 없어요.',
                ) && reset()
              }
            >
              지우고 새로 쓰기
            </button>
          </p>
        ) : (
          <p>사진 · 글 · 매장 · 시간을 한 단계씩 정해요</p>
        )}
      </div>
      {list}
      {rest}
      {flow
        ? createPortal(
            <div className="tb tb-pst-flow-bg">
              <div
                className="tb-pst tb-pst-flow"
                role="dialog"
                aria-label={pid ? '게시물 고치기' : '게시물 올리기'}
              >
                <header className="tb-pst-flow-h">
                  <button
                    type="button"
                    className="tb-pst-flow-x"
                    aria-label="닫기"
                    onClick={() => setFlow(false)}
                  >
                    <Icon name="x" size={20} />
                  </button>
                  <h2>{pid ? '게시물 고치기' : '게시물 올리기'}</h2>
                  <button
                    type="button"
                    className="tb-btn tb-btn-text"
                    disabled={busy}
                    onClick={() => void save(false)}
                  >
                    임시 저장
                  </button>
                </header>
                <div className="tb-pst-flow-st">
                  <p>
                    <b>
                      {fs + 1} / {FL.length}
                    </b>
                    {FL[fs][0]}
                  </p>
                  <ol aria-hidden="true">
                    {FL.map(([nm], i) => (
                      <li key={nm} className={i <= fs ? 'is-on' : undefined} />
                    ))}
                  </ol>
                </div>
                <div className="tb-pst-flow-b" ref={flowBody}>
                  {fs === 0 ? alertPid : null}
                  {FL[fs][1]}
                </div>
                <footer
                  className={`tb-pst-flow-f${fs === last && ask ? ' is-ask' : ''}`}
                >
                  {fs === last && ask ? (
                    <>
                      <p role="alert">
                        {when === 'now'
                          ? `${willN}개 계정에 지금 바로 올릴까요?`
                          : `${willN}개 계정에 ${dtKo(dto().scheduledAt)}부터 올릴까요?`}
                      </p>
                      <button
                        type="button"
                        className="tb-btn"
                        onClick={() => setAsk(false)}
                      >
                        아니요
                      </button>
                      <button
                        type="button"
                        className="tb-btn tb-btn-pri"
                        disabled={busy}
                        onClick={() => void save(true)}
                      >
                        올리기
                      </button>
                    </>
                  ) : (
                    <>
                      {fs > 0 ? (
                        <button
                          type="button"
                          className="tb-btn"
                          onClick={() => goStep(fs - 1)}
                        >
                          이전
                        </button>
                      ) : null}
                      {fs < last ? (
                        <button
                          type="button"
                          className="tb-btn tb-btn-pri"
                          onClick={() => goStep(fs + 1)}
                        >
                          다음
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="tb-btn tb-btn-pri"
                          disabled={busy}
                          onClick={() => (b ? toast(b) : setAsk(true))}
                        >
                          {when === 'now'
                            ? '승인하고 지금 올리기'
                            : '승인하고 올리기'}
                        </button>
                      )}
                    </>
                  )}
                </footer>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
