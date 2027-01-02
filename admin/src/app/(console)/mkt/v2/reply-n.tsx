'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  Icon,
  Sk,
  SkWrap,
  TbPanel,
  TbSelect,
  toast,
  type TbOption,
} from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { ChannelMark } from '@/components/channel-mark';
import { storeShort } from '@/design/brand';
import { ExportModal } from '../../sales/export';
import {
  MKT_PAGES,
  openStores,
  placeUrl,
  useMktStores,
  useMktSummary,
  type InboxItem,
  type MktSummary,
  type Store,
} from '../common';
import {
  ExtIcon,
  MktAlert,
  MktBars,
  MktDialog,
  MktEmpty,
  MktMore,
  MktSeg,
  MktSkN,
  MktSync,
  agoText,
  usePhone,
  n0,
  pctOf,
} from './mkt-ui';
import './reply-n.css';
import './set-n.css';

/**
 * 마케팅 > 댓글 관리 (/mkt/reply) 2차.
 * 먼저 답하는 것: 답글을 기다리는 리뷰 · 댓글이 몇 건이고, 어디서 막혔나 → 급한 것부터 바로 답글을 단다.
 * 순서: 조절 줄(수집 상태 · 새로고침) → 대표 숫자(답글 필요) | 처리 단계 · 매장별 밀림 · 먼저 볼 답글(시안)
 *       → 답글 달 것(목록 + 답글 칸, 시안) → 매장별 답글 현황 → 설명
 * 데이터 · 처리는 옛 화면(reply.tsx)과 같다: mkt/summary · mkt/inbox · mkt/inbox/:id/(reply|approve|posted|draft) · mkt/settings · mkt/sns/sync
 */

type Ch = 'all' | 'nv' | 'ig' | 'th';
type F = 'todo' | 'ok' | 'done' | 'all';
type Sort = 'hot' | 'old' | 'new';
type Lv = '' | 'ok' | 'warn' | 'risk';

const CHS: readonly (readonly [Ch, string])[] = [
  ['all', '전체'],
  ['nv', '네이버 리뷰'],
  ['ig', '인스타 댓글'],
  ['th', '스레드 댓글'],
];
const SORTS: readonly (readonly [Sort, string])[] = [
  ['hot', '급한 순'],
  ['old', '오래된 순'],
  ['new', '최근 순'],
];
const CH_NAME: Record<InboxItem['ch'], string> = {
  nv: '네이버 리뷰',
  ig: '인스타 댓글',
  th: '스레드 댓글',
};
const ST: Record<string, [string, Lv]> = {
  none: ['답글 필요', ''],
  drafting: ['초안', ''],
  failed: ['등록 실패', 'risk'],
  pending: ['승인 대기', ''],
  approved: ['올리는 중', ''],
  posted: ['게시됨', 'ok'],
};
const F_HEAD: Record<F, string> = {
  todo: '답글 달 것',
  ok: '올리는 중인 답글',
  done: '게시된 답글',
  all: '모든 리뷰 · 댓글',
};

const pad2 = (n: number) => String(n).padStart(2, '0');
/** 12/19 06:57 */
const dtShort = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const waitDays = (x: InboxItem) =>
  x.at ? Math.max(0, Math.floor((Date.now() - Date.parse(x.at)) / 864e5)) : 0;
const isNeg = (x: InboxItem) => x.sent === 'neg' || x.ai === 'neg';
/** 먼저 볼 까닭: 등록 실패 → 본사 확인 → 부정 → 아쉬움 */
function why(x: InboxItem): [string, Lv] | null {
  if (x.replyStatus === 'failed') return ['등록 실패', 'risk'];
  if (x.needsHq) return ['본사 확인', 'warn'];
  if (isNeg(x)) return ['부정', 'risk'];
  if (x.ai === 'mix') return ['아쉬움', 'warn'];
  return null;
}
const rank = (x: InboxItem) =>
  x.replyStatus === 'failed'
    ? 0
    : x.needsHq
      ? 1
      : isNeg(x)
        ? 2
        : x.ai === 'mix'
          ? 3
          : 4;
/** 게시됨에 답글 단 시각 (네이버에서 사장님이 직접 단 답글은 시각을 몰라 없음) */
const repliedOf = (x: InboxItem) => (x.replyStatus === 'posted' ? x.repliedAt : null);
/** 연도까지: 2026. 8. 15. 09:00 (몇 해 지난 리뷰도 있어서 상세에는 늘 연도를 붙인다). 0시 정각이면 날짜만 */
const dtYear = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  const day = `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) return day;
  return `${day} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** 답글 단 때: 네이버에서 읽은 사장님 답글은 날짜만 알아(그날 0시로 저장) 날짜만 */
const replyWhen = (iso: string | null) => dtYear(iso);
/** byReply: '게시됨'에서는 답글 단 순서로 (방금 올린 답글이 옛 리뷰 사이에 묻히지 않게) */
function sorted(L: InboxItem[], s: Sort, byReply = false) {
  // 게시됨: 답글 단 때 순 (오래된 순만 거꾸로). 답글 단 때를 모르는 것(네이버에서 직접 단 옛 답글)은 늘 맨 뒤
  if (byReply) {
    const r = (x: InboxItem) => repliedOf(x) ?? '';
    return [...L].sort((a, b) =>
      !r(a) !== !r(b) ? (r(a) ? -1 : 1) : s === 'old' ? r(a).localeCompare(r(b)) : r(b).localeCompare(r(a)),
    );
  }
  const at = (x: InboxItem) => x.at ?? '';
  return [...L].sort((a, b) =>
    s === 'new'
      ? at(b).localeCompare(at(a))
      : s === 'old'
        ? at(a).localeCompare(at(b))
        : rank(a) - rank(b) || at(a).localeCompare(at(b)),
  );
}
const nameOf = (x: InboxItem, S: Store[]) => {
  const s = S.find((v) => v.id === x.storeId);
  return s ? storeShort(s.name) : '본사 공식';
};

function Lvl({ t }: { t: [string, Lv] }) {
  return <span className={`tb-lv ${t[1] ? `is-${t[1]}` : ''}`}>{t[0]}</span>;
}
/** 상태 · 까닭 이름표 (부정은 AI 가 뽑은 불만 요지를 같이) */
function Tags({ x, status = true }: { x: InboxItem; status?: boolean }) {
  return (
    <span className="tb-mkt-rp-tags">
      {status ? <Lvl t={ST[x.replyStatus] ?? [x.replyStatus, '']} /> : null}
      {x.replyStatus !== 'failed' && isNeg(x) ? (
        <Lvl t={[`부정${x.aiNote ? ` · ${x.aiNote}` : ''}`, 'risk']} />
      ) : null}
      {x.ai === 'mix' ? (
        <Lvl t={[`아쉬움${x.aiNote ? ` · ${x.aiNote}` : ''}`, 'warn']} />
      ) : null}
      {x.needsHq ? <Lvl t={['본사 확인 필요', 'warn']} /> : null}
      {x.autoAt ? (
        <span title="AI 가 말투 설정대로 답글을 써서 이 시각에 바로 달아요 (그 전에 바로 올리기를 누르면 그쪽이 우선)">
          <Lvl
            t={[
              Date.parse(x.autoAt) <= Date.now()
                ? '자동 답글 다는 중'
                : `자동 답글 ${dtShort(x.autoAt).split(' ')[1]}`,
              'ok',
            ]}
          />
        </span>
      ) : null}
    </span>
  );
}

/* =====================================================================
 * 답글 한 건 처리 (옛 Item 의 상태 · 처리 함수 그대로)
 * ===================================================================== */
function useReply(x: InboxItem, onChanged: () => void) {
  const [v, setV] = useState(x.replyBody ?? '');
  const [busy, setBusy] = useState(false);
  const [drafting, setDrafting] = useState(false);
  // 게시됨 · 올리는 중 · (예전) 승인 대기는 고칠 수 없다. 직접 등록함으로 게시됨이 된 것은 '직접 등록 취소'로 되돌린다
  const locked =
    x.replyStatus === 'pending' ||
    x.replyStatus === 'posted' ||
    x.replyStatus === 'approved';
  const call = async (path: string, body?: unknown, msg?: string) => {
    setBusy(true);
    try {
      await api(`mkt/inbox/${encodeURIComponent(x.id)}/${path}`, {
        method: path === 'reply' ? 'PUT' : 'POST',
        body,
      });
      if (msg) toast(msg);
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // AI 초안: 서버가 매장 말투대로 쓰고 초안으로 저장한다 (올리지는 않음)
  const aiDraft = async () => {
    if (v.trim() && !confirm('쓰던 답글을 AI 초안으로 바꿀까요?')) return;
    setDrafting(true);
    try {
      const r = await api<{ body: string }>(
        `mkt/inbox/${encodeURIComponent(x.id)}/draft`,
        { method: 'POST', body: {} },
      );
      setV(r.body);
      toast('AI 초안을 넣었어요. 고친 뒤 바로 올리기를 누르세요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setDrafting(false);
    }
  };
  return { v, setV, busy, drafting, locked, call, aiDraft };
}

interface Attempt {
  at: string;
  what: string;
  state: string;
  reason: string | null;
}
/** 올리기 기록 · 실패 사유 (맥미니 등록 · 바로 올리기 · 자동 답글 · 직접 등록함) */
function useAttempts(x: InboxItem) {
  const [L, setL] = useState<Attempt[] | null>(null);
  useEffect(() => {
    let off = false;
    setL(null);
    api<Attempt[]>(`mkt/inbox/${encodeURIComponent(x.id)}/attempts`)
      .then((r) => !off && setL(r))
      .catch(() => !off && setL([]));
    return () => {
      off = true;
    };
  }, [x.id, x.replyStatus]);
  return L;
}
function Attempts({ L }: { L: Attempt[] }) {
  if (!L.length) return null;
  return (
    <details className="tb-mkt-rp-try" open={L[0]?.state === '실패'}>
      <summary>올리기 기록 {L.length}</summary>
      <ul>
        {L.map((a, i) => (
          <li key={i}>
            <span className="t">{dtShort(a.at)}</span>
            <span>{a.what}</span>
            <b className={a.state === '실패' ? 'is-bad' : a.state === '성공' ? 'is-ok' : ''}>{a.state}</b>
            {a.reason ? <em>{a.reason}</em> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Editor({
  x,
  store,
  onChanged,
  rows = 4,
}: {
  x: InboxItem;
  store?: Store;
  onChanged: () => void;
  rows?: number;
}) {
  const id = useId();
  const r = useReply(x, onChanged);
  // 네이버 리뷰인데 플레이스가 연동되지 않은 매장: 올리기를 막고 알려 준다 (리뷰는 공개 화면에서 그대로 가져온다)
  const noLink = x.ch === 'nv' && x.nvLinked === false;
  const { v, busy, drafting } = r;
  const tries = useAttempts(x);
  const lastFail = tries?.find((a) => a.state === '실패' || a.state === '성공' || a.state === '이미 답글 있음');
  const place = x.ch === 'nv' && store ? placeUrl(store) : '';
  const hint = r.locked
    ? x.replyStatus === 'pending'
      ? '승인함에서 기다리는 중이라 고칠 수 없어요'
      : x.replyStatus === 'approved'
        ? '올리는 중이에요. 몇 분 뒤 게시됨으로 바뀌어요'
        : x.manual
          ? '직접 등록함으로 표시한 답글이에요'
          : repliedOf(x)
            ? `${replyWhen(repliedOf(x))}에 게시된 답글이에요`
            : '게시된 답글이에요'
    : x.replyStatus === 'failed'
      ? lastFail?.state === '실패' && lastFail.reason
        ? `올리지 못했어요: ${lastFail.reason}`
        : '올리지 못했어요. 고쳐서 다시 올릴 수 있어요'
      : '말투대로 AI 초안을 넣고 고쳐도 돼요';
  return (
    <div className="tb-mkt-rp-ed">
      <label className="tb-mkt-fl" htmlFor={id}>
        답글 <small>{hint}</small>
      </label>
      <textarea
        id={id}
        className="tb-mkt-ta tb-mkt-rp-ta"
        rows={rows}
        value={v}
        disabled={r.locked || busy || drafting}
        placeholder={
          drafting
            ? 'AI 가 초안을 쓰는 중…'
            : '답글을 써 주세요 · AI 초안을 눌러도 돼요'
        }
        onChange={(e) => r.setV(e.target.value)}
      />
      <div className="tb-mkt-rp-act">
        {!r.locked ? (
          <>
            <button
              type="button"
              className="tb-btn"
              disabled={busy || drafting}
              onClick={() => void r.aiDraft()}
            >
              {drafting ? 'AI 쓰는 중…' : v.trim() ? 'AI 다시 쓰기' : 'AI 초안'}
            </button>
            <button
              type="button"
              className="tb-btn"
              disabled={busy || drafting || v === (x.replyBody ?? '')}
              onClick={() =>
                void r.call('reply', { body: v }, '초안을 저장했어요')
              }
            >
              초안 저장
            </button>
          </>
        ) : null}
        <span className="tb-grow" />
        {v.trim() ? (
          <button
            type="button"
            className="tb-btn tb-btn-text"
            onClick={() =>
              void navigator.clipboard
                .writeText(v)
                .then(() => toast('답글을 복사했어요'))
            }
          >
            <Icon name="copy" size={16} />
            복사
          </button>
        ) : null}
        {place ? (
          <a
            className="tb-btn tb-btn-text"
            href={place}
            target="_blank"
            rel="noreferrer"
          >
            플레이스
            <ExtIcon size={14} />
          </a>
        ) : null}
        {x.url ? (
          <a
            className="tb-btn tb-btn-text"
            href={x.url}
            target="_blank"
            rel="noreferrer"
          >
            원문
            <ExtIcon size={14} />
          </a>
        ) : null}
        {x.manual ? (
          <button
            type="button"
            className="tb-btn"
            disabled={busy}
            onClick={() =>
              confirm('직접 등록함을 취소할까요? 답글 필요로 돌아가요.') &&
              void r.call('unposted', undefined, '직접 등록함을 취소했어요')
            }
          >
            직접 등록 취소
          </button>
        ) : null}
        {!r.locked ? (
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            disabled={busy || drafting || !v.trim() || noLink}
            title={noLink ? '플레이스가 연동되지 않아 올릴 수 없어요' : undefined}
            onClick={() =>
              void r.call(
                'post',
                { body: v },
                x.ch === 'nv'
                  ? '올리기 시작했어요. 몇 분 뒤 게시됨으로 바뀌어요'
                  : '답글을 올렸어요',
              )
            }
          >
            {x.replyStatus === 'failed' ? '다시 올리기' : '바로 올리기'}
          </button>
        ) : null}
      </div>
      {noLink ? (
        <p className="tb-mkt-rp-note">
          이 매장은 네이버 플레이스가 연동되지 않아 답글을 올릴 수 없어요. 초안을 쓰고 복사는 할 수 있어요.
          사장님이 스마트플레이스에서 개발사 계정을 초대하면 계정 연결에서 플레이스 연동 확인을 눌러 주세요.
        </p>
      ) : null}
      {tries ? <Attempts L={tries} /> : null}
    </div>
  );
}

/* =====================================================================
 * 화면
 * ===================================================================== */
export function ReplyN() {
  const router = useRouter();
  const rows = useMktStores();
  const top = useOption('mkt_rp_top');
  const view = useOption('mkt_rp_list');
  const { d, ready, reload } = useMktSummary();
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);
  const [xls, setXls] = useState(false);

  const [ch, setCh] = useState<Ch>('all');
  const [f, setF] = useState<F>('todo');
  const [sel, setSel] = useState('');
  const [sort, setSort] = useState<Sort>('hot');
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [todoAll, setTodoAll] = useState<InboxItem[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const idx = useRef(0);
  const [toneEdit, setToneEdit] = useState(false);
  const [nvEdit, setNvEdit] = useState(false);
  const [autoEdit, setAutoEdit] = useState(false);
  const phone = usePhone();
  /** 폰: 조절 줄 '⋯' 메뉴 · 답글 달 것 '거르기' 펼침 */
  const [menu, setMenu] = useState(false);
  const [flt, setFlt] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const out = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
    };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', out);
      document.removeEventListener('keydown', key);
    };
  }, [menu]);
  const [jump, setJump] = useState<string | null>(null);

  // 목록: soft 이면 지금 목록을 둔 채 새로 받는다 (처리할 때마다 깜빡이지 않게)
  const loadQ = useCallback(
    (soft?: boolean) => {
      if (!soft) setItems(null);
      api<InboxItem[]>(
        `mkt/inbox?ch=${ch}&f=${f}&limit=200${sel ? `&storeId=${sel}` : ''}`,
      )
        .then(setItems)
        .catch((e: Error) => {
          setItems([]);
          toast(e.message);
        });
    },
    [ch, f, sel],
  );
  useEffect(() => loadQ(), [loadQ]);
  // 답글 필요 전체 (채널별 · 오래 기다림 · 먼저 볼 답글)
  const loadTodo = useCallback(() => {
    api<InboxItem[]>('mkt/inbox?ch=all&f=todo&limit=500')
      .then(setTodoAll)
      .catch(() => setTodoAll([]));
  }, []);
  useEffect(() => loadTodo(), [loadTodo]);
  const changed = useCallback(() => {
    loadQ(true);
    loadTodo();
    reload();
  }, [loadQ, loadTodo, reload]);

  // 새로고침: 서버가 인스타 · 스레드 댓글을 지금 가져온 뒤 목록을 다시 읽는다 (네이버 리뷰는 수집기 주기대로)
  const [syncing, setSyncing] = useState(false);
  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await api<{ newComments?: number }>('mkt/sns/sync', {
        method: 'POST',
        body: {},
      });
      toast(
        r.newComments
          ? `새 댓글 ${r.newComments}건을 가져왔어요`
          : '새 댓글이 없어요',
      );
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSyncing(false);
      changed();
    }
  };
  const saveSettings = async (b: {
    tone?: string;
    autoPost?: boolean;
    autoReply?: boolean;
    nvStoreId?: string;
    nvAuto?: boolean;
    snsCh?: 'ig' | 'th';
    snsAuto?: boolean;
    reviewTarget?: 5 | 4 | 1;
    commentTarget?: 'all' | 'pos';
  }) => {
    try {
      await api('mkt/settings', { method: 'PUT', body: b });
      reload();
      changed();
      if (b.nvStoreId && b.nvAuto != null) {
        const nm = storeShort(
          (rows ?? []).find((s) => s.id === b.nvStoreId)?.name ?? '',
        );
        toast(
          b.nvAuto
            ? `${nm} 네이버 리뷰: 이제부터 들어온 리뷰를 가져오고 10분 뒤에 AI 답글을 자동으로 달아요`
            : `${nm} 네이버 리뷰 자동 답글을 껐어요`,
        );
      }
      if (b.snsCh && b.snsAuto != null) {
        const nm = b.snsCh === 'ig' ? '인스타' : '스레드';
        toast(
          b.snsAuto
            ? `${nm}: 이제부터 달린 댓글을 가져오고 10분 뒤에 AI 답글을 자동으로 달아요`
            : `${nm} 댓글 자동 답글을 껐어요`,
        );
      }
      if (b.reviewTarget != null || b.commentTarget != null)
        toast('자동 답글 대상을 바꿨어요');
      if (b.autoPost != null)
        toast(
          b.autoPost
            ? '승인한 답글을 자동으로 등록해요'
            : '자동 등록을 껐어요. 승인한 답글은 직접 등록해 주세요',
        );
    } catch (e) {
      toast((e as Error).message);
    }
  };

  // 화면의 '답글 필요' 중 초안이 없는 것을 차례로 AI 초안 (한 번에 10건까지, 하나씩 순서대로)
  const L = useMemo(() => (items ? sorted(items, sort, f === 'done') : null), [items, sort, f]);
  const [bulk, setBulk] = useState<{ n: number; done: number } | null>(null);
  const draftAll = async () => {
    const T = (L ?? []).filter((x) => x.replyStatus === 'none').slice(0, 10);
    if (
      !T.length ||
      !confirm(
        `초안이 없는 ${T.length}건에 AI 초안을 넣을까요? (올리지는 않아요)`,
      )
    )
      return;
    let ok = 0;
    setBulk({ n: T.length, done: 0 });
    for (const [i, x] of T.entries()) {
      try {
        await api(`mkt/inbox/${encodeURIComponent(x.id)}/draft`, {
          method: 'POST',
          body: {},
        });
        ok++;
      } catch {
        // 실패한 건 건너뛰고 계속
      }
      setBulk({ n: T.length, done: i + 1 });
    }
    setBulk(null);
    toast(
      ok === T.length
        ? `AI 초안 ${ok}건을 넣었어요`
        : `AI 초안 ${ok}건 · 실패 ${T.length - ok}건`,
    );
    changed();
  };

  // 조건이 바뀌면 첫 건부터
  const setFilter =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      idx.current = 0;
      setPick(null);
      fn(v);
    };
  const scrollQ = () =>
    requestAnimationFrame(() =>
      document
        .querySelector('.tb-mkt-rp-q')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  const toStage = (s: F) => {
    setFilter(setF)(s);
    if (s !== 'todo') setSort('new');
    scrollQ();
  };
  const toStore = (id: string) => {
    setFilter(setSel)(id);
    scrollQ();
  };
  /** 먼저 볼 답글에서 '답글 쓰기': 답글 필요 · 전체 채널 · 전체 매장 · 급한 순에서 그 건을 연다 */
  const openItem = (id: string) => {
    setF('todo');
    setCh('all');
    setSel('');
    setSort('hot');
    setPick(id);
    setJump(id);
    scrollQ();
  };
  useEffect(() => {
    if (!jump || !L) return;
    const i = L.findIndex((x) => x.id === jump);
    if (i < 0) return;
    idx.current = i;
    setJump(null);
    if (view === 'b')
      requestAnimationFrame(() =>
        document
          .getElementById(`rp-${jump}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      );
  }, [jump, L, view]);

  if (rows === null || !ready)
    return <MktSkN label="리뷰 · 댓글을 불러오는 중" />;
  const S = openStores(rows);
  const k = d?.kpi;
  const st = d?.settings;
  const auto = st?.autoPost ?? true;
  const snsAuto = st?.snsAuto ?? {};
  const nvAuto = st?.nvAuto ?? {};
  const nvOn = S.filter((s) => nvAuto[s.id]).length;
  const selStore = sel ? S.find((s) => s.id === sel) : undefined;
  const sync = d?.lastSync;
  const oldest = todoAll?.length ? Math.max(...todoAll.map(waitDays)) : null;
  const failed = k ? Math.max(0, k.todo - k.noDraft - k.drafts) : 0;
  const options: TbOption[] = [
    { value: '', label: '전체 매장' },
    ...S.map((s) => ({
      value: s.id,
      label: storeShort(s.name),
      hint: s.type === 'DIRECT' ? '직영' : undefined,
    })),
  ];
  const todoHere = (todoAll ?? []).filter(
    (x) => (ch === 'all' || x.ch === ch) && (!sel || x.storeId === sel),
  ).length;

  // 지금 고른 건 (목록 + 답글 칸 시안). 처리해서 목록에서 빠지면 같은 자리의 다음 건
  let ci = L ? L.findIndex((x) => x.id === pick) : -1;
  if (L && ci < 0 && L.length) ci = Math.min(idx.current, L.length - 1);
  const cur = L && ci >= 0 ? L[ci] : null;
  const choose = (i: number) => {
    if (!L || !L[i]) return;
    idx.current = i;
    setPick(L[i].id);
  };

  return (
    <div className="tb-stack tb-mkt-rp">
      {acts
        ? createPortal(
            <button
              type="button"
              className="tb-btn tb-mkt-rp-xls"
              title="리뷰 · 댓글을 엑셀(.xlsx)로 받기"
              onClick={() => setXls(true)}
            >
              <Icon name="download" size={16} />
              엑셀 다운로드
            </button>,
            acts,
          )
        : null}

      <div className="tb-ctl">
        {sync ? (
          <MktSync
            tone={sync.status === 'FAILED' ? 'risk' : 'ok'}
            label={sync.status === 'FAILED' ? '수집 실패' : '수집됨'}
            sub={`마지막 ${agoText(sync.at)}`}
            title="인스타 · 스레드 댓글은 1시간마다 자동으로 가져오고, 새로고침을 누르면 지금 가져와요. 네이버 리뷰는 수집기 주기대로 들어와요."
          />
        ) : (
          <MktSync tone="off" label="수집 전" />
        )}
        <div className="tb-mkt-ctl-r">
          <button
            type="button"
            className="tb-btn tb-mkt-rp-sync"
            disabled={syncing}
            aria-label={
              phone ? (syncing ? '가져오는 중' : '새로고침') : undefined
            }
            onClick={() => void syncNow()}
          >
            <Icon name="refresh" size={16} />
            {phone ? null : syncing ? '가져오는 중…' : '새로고침'}
          </button>
          {phone ? (
            <div className="tb-sel tb-mkt-rp-more" ref={menuRef}>
              <button
                type="button"
                className="tb-btn"
                aria-label="더 보기"
                aria-haspopup="menu"
                aria-expanded={menu}
                onClick={() => setMenu((v) => !v)}
              >
                <Icon name="more" size={16} />
              </button>
              {menu ? (
                <div className="tb-pop" role="menu">
                  <ul className="tb-pop-list">
                    {(
                      [
                        ['reply', '답글 설정', () => router.push('/mkt/set?tab=reply')],
                        [
                          'lock',
                          '계정 · 로그인',
                          () => router.push('/mkt/set?tab=acct'),
                        ],
                        ['download', '엑셀 다운로드', () => setXls(true)],
                      ] as const
                    ).map(([ic, t, fn]) => (
                      <li key={t}>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenu(false);
                            fn();
                          }}
                        >
                          <Icon name={ic} size={16} />
                          <span className="tb-pop-n">{t}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="tb-mset-line">
        <span>
          <em>자동 답글</em>
          <ChannelMark ch="nv" size={18} label="네이버" />{' '}
          {selStore ? (
            <>
              <b>{storeShort(selStore.name)}</b>{' '}
              <NvSwitch
                on={!!nvAuto[selStore.id]}
                name={storeShort(selStore.name)}
                onChange={(on) => void saveSettings({ nvStoreId: selStore.id, nvAuto: on })}
              />
            </>
          ) : (
            <b>{n0(nvOn)}곳</b>
          )}
          <i />
          <ChannelMark ch="ig" size={18} label="인스타그램" />{' '}
          <b>{snsAuto.ig ? '켜짐' : '꺼짐'}</b>
          <i />
          <ChannelMark ch="th" size={18} label="스레드" />{' '}
          <b>{snsAuto.th ? '켜짐' : '꺼짐'}</b>
        </span>
        <button
          type="button"
          className="tb-btn"
          onClick={() => router.push('/mkt/set?tab=reply')}
        >
          <Icon name="settings" size={16} />
          <span>
            <span className="tb-mset-pc">답글 </span>설정
          </span>
        </button>
      </div>

      {sync?.status === 'FAILED' && sync.error ? (
        <MktAlert tone="risk" head="수집 실패">
          {sync.error}
        </MktAlert>
      ) : null}

      <TbPanel className="tb-hero tb-mkt-hero tb-mkt-rp-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">답글 필요 · 전체 매장</p>
          <p className="tb-hero-v">
            {n0(k?.todo)}
            <span className="tb-u">건</span>
          </p>
          <p className="tb-hero-d tb-mkt-hl">
            {k?.noDraft ? (
              <span className="tb-lv is-warn">초안 없음 {n0(k.noDraft)}건</span>
            ) : (
              <span className="tb-lv is-ok">모두 초안 있음</span>
            )}
            {oldest != null ? (
              <span>가장 오래 기다린 답글 {oldest}일</span>
            ) : null}
          </p>
          <dl className="tb-kv">
            <div>
              <dt>새 리뷰 · 댓글 (7일)</dt>
              <dd>{k ? n0(k.new7.nv + k.new7.ig + k.new7.th) : '—'}건</dd>
            </div>
            <div>
              <dt>올리는 중</dt>
              <dd>{n0(k?.queued)}건</dd>
            </div>
            <div>
              <dt>응답률 (30일)</dt>
              <dd>
                <span>
                  {n0(k?.posted30)} / {n0(k?.total30)}
                </span>
                {k?.total30 ? `${pctOf(k.posted30, k.total30)}%` : '—'}
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          {!k ? (
            <MktEmpty head="숫자를 불러오지 못했어요">
              새로고침을 눌러 다시 받아 보세요.
            </MktEmpty>
          ) : top === 'b' ? (
            <StoreLag S={S} d={d} onPick={toStore} />
          ) : top === 'c' ? (
            <Urgent L={todoAll} S={S} onOpen={openItem} />
          ) : (
            <Stages
              k={k}
              failed={failed}
              todoAll={todoAll}
              auto={auto}
              onStage={toStage}
            />
          )}
        </div>
      </TbPanel>

      <TbPanel
        className="tb-mkt-rp-q"
        title={F_HEAD[f]}
        note={
          L
            ? `${n0(L.length)}건${L.length >= 200 ? ' (최근 200건까지)' : ''} · ${SORTS.find(([s]) => s === sort)?.[1]}`
            : '불러오는 중'
        }
        actions={
          <>
            {f === 'todo' && !!L?.some((x) => x.replyStatus === 'none') ? (
              <button
                type="button"
                className="tb-btn tb-mkt-rp-ai"
                disabled={bulk != null}
                onClick={() => void draftAll()}
                title="올리지는 않고 초안만 넣어요"
              >
                {phone ? <Icon name="pen" size={16} /> : null}
                {bulk
                  ? `AI 초안 ${bulk.done} / ${bulk.n}…`
                  : phone
                    ? '초안 없는 것 AI로 초안 쓰기 · 10건까지'
                    : '초안 없는 것 AI 초안 (최대 10건)'}
              </button>
            ) : null}
          </>
        }
      >
        <div className={`tb-mkt-rp-fl${flt ? ' is-open' : ''}`}>
          <MktSeg
            label="처리 상태"
            items={[
              ['todo', todoAll ? `답글 필요 ${n0(todoHere)}` : '답글 필요'],
              ['ok', '올리는 중'],
              ['done', '게시됨'],
              ['all', '전체'],
            ]}
            value={f}
            onChange={setFilter(setF)}
          />
          <MktSeg
            label="채널"
            items={CHS}
            value={ch}
            onChange={setFilter(setCh)}
          />
          <TbSelect
            label="매장"
            value={sel}
            options={options}
            onChange={setFilter(setSel)}
            searchable
          />
          {phone ? (
            <button
              type="button"
              className={`tb-btn tb-mkt-rp-flt${ch !== 'all' || sort !== 'hot' ? ' is-set' : ''}`}
              aria-expanded={flt}
              onClick={() => setFlt((v) => !v)}
            >
              채널 · 순서
              {ch !== 'all' || sort !== 'hot' ? (
                <i aria-label="바꾼 조건 있음" />
              ) : null}
              <Icon name="chevD" size={16} />
            </button>
          ) : null}
          <span className="tb-grow" />
          <MktSeg
            label="순서"
            items={SORTS}
            value={sort}
            onChange={setFilter(setSort)}
          />
        </div>

        {!L ? (
          <QueueSk />
        ) : !L.length ? (
          <MktEmpty
            head={
              f === 'todo'
                ? '답글이 필요한 리뷰 · 댓글이 없어요'
                : '해당하는 리뷰 · 댓글이 없어요'
            }
            action={
              f !== 'all' || ch !== 'all' || sel ? (
                <button
                  type="button"
                  className="tb-btn"
                  onClick={() => {
                    setFilter(setF)('all');
                    setCh('all');
                    setSel('');
                  }}
                >
                  모든 리뷰 · 댓글 보기
                </button>
              ) : null
            }
          >
            {f === 'todo'
              ? '새 리뷰 · 댓글이 들어오면 여기에 쌓여요.'
              : '채널 · 매장 조건을 바꿔 보세요.'}
          </MktEmpty>
        ) : view === 'b' ? (
          <Cards L={L} S={S} onChanged={changed} />
        ) : (
          <div className="tb-mkt-rp-md">
            <ul className="tb-mkt-rp-li" aria-label={F_HEAD[f]}>
              {L.map((x, i) => (
                <li key={x.id}>
                  <button
                    type="button"
                    aria-current={i === ci}
                    className={i === ci ? 'is-on' : ''}
                    onClick={() => choose(i)}
                  >
                    <span className="h">
                      <b>{nameOf(x, S)}</b>
                      <span>
                        {CH_NAME[x.ch].split(' ')[0]} · {x.author ?? '익명'}
                        {x.rating ? ` · ★${x.rating}` : ''}
                      </span>
                      <em>{repliedOf(x) ? `답글 ${agoText(repliedOf(x))}` : agoText(x.at)}</em>
                    </span>
                    <span className="p">{x.body}</span>
                    <Tags x={x} />
                  </button>
                </li>
              ))}
            </ul>
            {cur ? (
              <Detail
                key={`${cur.id}:${cur.replyStatus}:${cur.replyBody ?? ''}`}
                x={cur}
                S={S}
                pos={ci + 1}
                total={L.length}
                onPrev={() => choose(ci - 1)}
                onNext={() => choose(ci + 1)}
                onChanged={changed}
              />
            ) : null}
          </div>
        )}
      </TbPanel>

      <StorePanel S={S} d={d} onPick={toStore} rowsOn={top !== 'b'} />

      <p className="tb-foot">
        흐름: 새 리뷰 · 댓글이 들어오면 여기서 답글을 쓰고 바로 올리기 →
        네이버 리뷰는 맥미니가 스마트플레이스에 올리고(몇 분), 인스타 · 스레드는
        바로 올라가요. 올리지 못하면 등록 실패로 남아 고쳐서 다시 올릴 수
        있어요. AI 초안은 말투 설정대로 초안만 넣어요.
        계정 연결(스마트플레이스 · 인스타 · 카카오)은 아직 확인 전이에요 — 계정
        · 로그인에서 확인해요.
      </p>

      {toneEdit && st ? (
        <ToneDialog
          tone={st.tone}
          onClose={() => setToneEdit(false)}
          onSave={async (t) => {
            await saveSettings({ tone: t });
            setToneEdit(false);
            toast('답글 말투를 저장했어요');
          }}
        />
      ) : null}
      {autoEdit && st ? (
        <AutoReplyDialog
          st={st}
          nvOn={nvOn}
          stores={S.length}
          onClose={() => setAutoEdit(false)}
          onNv={() => (setAutoEdit(false), setNvEdit(true))}
          onChange={saveSettings}
        />
      ) : null}
      {nvEdit ? (
        <NvAutoDialog
          S={S}
          on={nvAuto}
          onClose={() => setNvEdit(false)}
          onChange={(id, on) => saveSettings({ nvStoreId: id, nvAuto: on })}
        />
      ) : null}
      {xls && (
        <ExportModal
          def="mkt"
          stores={rows ?? []}
          onClose={() => setXls(false)}
        />
      )}
    </div>
  );
}

/* ---------- 목록 불러오는 중 ---------- */
function QueueSk() {
  return (
    <SkWrap label="목록을 불러오는 중" className="tb-mkt-rp-sk">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i}>
          <Sk w={180} h={14} />
          <Sk w={['92%', '80%', '88%', '70%', '84%'][i]} h={14} />
        </div>
      ))}
    </SkWrap>
  );
}

/* ---------- 고른 건: 원문 + 답글 칸 (목록 + 답글 칸 시안) ---------- */
function Detail({
  x,
  S,
  pos,
  total,
  onPrev,
  onNext,
  onChanged,
}: {
  x: InboxItem;
  S: Store[];
  pos: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onChanged: () => void;
}) {
  const store = S.find((s) => s.id === x.storeId);
  const w =
    x.replyStatus === 'none' ||
    x.replyStatus === 'drafting' ||
    x.replyStatus === 'failed'
      ? waitDays(x)
      : null;
  return (
    <article className="tb-mkt-rp-dt" aria-label="고른 리뷰 · 댓글">
      <header>
        <div>
          <h3>
            {nameOf(x, S)} <span>{CH_NAME[x.ch]}</span>
          </h3>
          <p>
            {x.author ?? '익명'}
            {x.rating ? ` · ★${x.rating}` : ''} · {dtYear(x.at)}
            {repliedOf(x) ? ` · 답글 ${replyWhen(repliedOf(x))}` : ''}
            {w != null ? ` · ${w ? `${w}일째 기다림` : '오늘 들어옴'}` : ''}
          </p>
        </div>
        <span className="tb-mkt-rp-nav">
          <span>
            {pos} / {total}
          </span>
          <button
            type="button"
            aria-label="앞 건"
            disabled={pos <= 1}
            onClick={onPrev}
          >
            <Icon name="chevL" size={16} />
          </button>
          <button
            type="button"
            aria-label="다음 건"
            disabled={pos >= total}
            onClick={onNext}
          >
            <Icon name="chevR" size={16} />
          </button>
        </span>
      </header>
      <Tags x={x} />
      <p className="tb-mkt-rp-body">{x.body}</p>
      {x.note ? <p className="tb-mkt-rp-note">{x.note}</p> : null}
      <Editor x={x} store={store} onChanged={onChanged} rows={5} />
    </article>
  );
}

/* ---------- 펼친 카드 (건마다 답글 칸 시안) ---------- */
function Cards({
  L,
  S,
  onChanged,
}: {
  L: InboxItem[];
  S: Store[];
  onChanged: () => void;
}) {
  const [n, setN] = useState(10);
  return (
    <>
      <ul className="tb-mkt-rp-cards">
        {L.slice(0, n).map((x) => {
          const store = S.find((s) => s.id === x.storeId);
          return (
            <li
              key={`${x.id}:${x.replyStatus}:${x.replyBody ?? ''}`}
              id={`rp-${x.id}`}
            >
              <div className="q">
                <p className="h">
                  <b>{nameOf(x, S)}</b>
                  <span>
                    {CH_NAME[x.ch]} · {x.author ?? '익명'}
                    {x.rating ? ` · ★${x.rating}` : ''} · {dtYear(x.at)}
                    {repliedOf(x) ? ` · 답글 ${replyWhen(repliedOf(x))}` : ''}
                  </span>
                </p>
                <Tags x={x} />
                <p className="tb-mkt-rp-body">{x.body}</p>
                {x.note ? <p className="tb-mkt-rp-note">{x.note}</p> : null}
              </div>
              <Editor x={x} store={store} onChanged={onChanged} rows={3} />
            </li>
          );
        })}
      </ul>
      {L.length > n ? (
        <MktMore open={false} onToggle={() => setN((v) => v + 20)}>
          {n0(Math.min(20, L.length - n))}건 더 보기 · 남은 {n0(L.length - n)}건
        </MktMore>
      ) : null}
    </>
  );
}

/* ---------- 윗부분 A: 처리 단계 ---------- */
function Stages({
  k,
  failed,
  todoAll,
  auto,
  onStage,
}: {
  k: MktSummary['kpi'];
  failed: number;
  todoAll: InboxItem[] | null;
  auto: boolean;
  onStage: (f: F) => void;
}) {
  const by = { nv: 0, ig: 0, th: 0 };
  for (const x of todoAll ?? []) by[x.ch]++;
  const parts = [
    { k: 'none', n: '초안 없음', v: k.noDraft, c: 'a' },
    { k: 'draft', n: '초안 있음', v: k.drafts, c: 'b' },
    { k: 'fail', n: '등록 실패', v: failed, c: 'n' },
  ];
  const tot = Math.max(1, k.todo);
  const steps: { f: F; n: string; v: number; s: string; hot?: boolean }[] = [
    {
      f: 'todo',
      n: '답글 필요',
      v: k.todo,
      s: '여기서 답글을 써요',
      hot: true,
    },
    {
      f: 'ok',
      n: '올리는 중',
      v: k.queued,
      s: '맥미니가 네이버에 올리는 중',
    },
    {
      f: 'done',
      n: '게시됨 · 30일',
      v: k.posted30,
      s: `네이버 응답률 ${k.total30 ? pctOf(k.posted30, k.total30) : 0}%`,
    },
  ];
  return (
    <>
      <header className="tb-sec-h">
        <h2>답글 처리 단계</h2>
        <p>누르면 아래 목록이 그 단계로 바뀌어요</p>
      </header>
      <ol className="tb-mkt-rp-flow">
        {steps.map((s, i) => (
          <li key={s.n}>
            {i ? <Icon name="chevR" size={16} /> : null}
            <button
              type="button"
              className={s.hot ? 'is-hot' : ''}
              onClick={() => onStage(s.f)}
            >
              <span className="n">{s.n}</span>
              <b>
                {n0(s.v)}
                <small>건</small>
              </b>
              <span className="s">{s.s}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="tb-mkt-rp-split">
        <p className="tb-mkt-h3">답글 필요 {n0(k.todo)}건 나눔</p>
        <span
          className="tb-mkt-rp-bar"
          role="img"
          aria-label={parts.map((p) => `${p.n} ${p.v}건`).join(', ')}
        >
          {parts
            .filter((p) => p.v > 0)
            .map((p) => (
              <i
                key={p.k}
                className={`is-${p.c}`}
                style={{ width: `${((p.v / tot) * 100).toFixed(1)}%` }}
              />
            ))}
        </span>
        <p className="tb-legend">
          {parts.map((p) => (
            <span key={p.k}>
              <i className={`tb-sw tb-mkt-rp-sw-${p.c}`} />
              {p.n} {n0(p.v)}
            </span>
          ))}
        </p>
      </div>
      <div className="tb-mkt-rp-chs">
        <p className="tb-mkt-h3">채널별 답글 필요</p>
        {todoAll ? (
          <MktBars
            label="채널별 답글 필요"
            rows={[
              {
                k: 'nv',
                name: '네이버 리뷰',
                v: by.nv,
                sub: `7일 새 리뷰 ${n0(k.new7.nv)}`,
              },
              {
                k: 'ig',
                name: '인스타 댓글',
                v: by.ig,
                sub: `7일 새 댓글 ${n0(k.new7.ig)}`,
              },
              {
                k: 'th',
                name: '스레드 댓글',
                v: by.th,
                sub: `7일 새 댓글 ${n0(k.new7.th)}`,
              },
            ]}
            unit="건"
          />
        ) : (
          <Sk w="100%" h={88} />
        )}
      </div>
    </>
  );
}

/* ---------- 윗부분 B: 매장별 밀린 답글 ---------- */
function StoreLag({
  S,
  d,
  onPick,
}: {
  S: Store[];
  d: MktSummary | null;
  onPick: (id: string) => void;
}) {
  const R = S.map((s) => {
    const p = d?.stores.find((x) => x.storeId === s.id);
    return {
      s,
      nv: p?.todo ?? 0,
      sns: p?.igUnanswered ?? 0,
      rate: p?.replyRate ?? null,
    };
  }).sort((a, b) => b.nv + b.sns - (a.nv + a.sns));
  const shown = R.slice(0, 8);
  const hq = d?.kpi.hqUnanswered ?? 0;
  const mx = Math.max(1, ...shown.map((r) => r.nv + r.sns), hq);
  const w = (v: number) => `${((v / mx) * 100).toFixed(1)}%`;
  return (
    <>
      <header className="tb-sec-h">
        <h2>매장별 밀린 답글</h2>
        <p>많은 순 · 누르면 아래 목록이 그 매장만</p>
        <p className="tb-legend tb-mkt-rp-lg">
          <span>
            <i className="tb-sw tb-mkt-rp-sw-a" />
            네이버 답글 필요
          </span>
          <span>
            <i className="tb-sw tb-mkt-rp-sw-b" />
            인스타 · 스레드 미답변
          </span>
        </p>
      </header>
      <ul className="tb-mkt-rp-lag">
        {shown.map((r) => (
          <li key={r.s.id}>
            <button
              type="button"
              onClick={() => onPick(r.s.id)}
              title={`${storeShort(r.s.name)}: 네이버 ${r.nv}건 · 인스타 · 스레드 ${r.sns}건`}
            >
              <span className="n">{storeShort(r.s.name)}</span>
              <span className="b">
                <i className="is-a" style={{ width: w(r.nv) }} />
                {r.sns ? (
                  <i className="is-b" style={{ width: w(r.sns) }} />
                ) : null}
              </span>
              <span className="v">{n0(r.nv + r.sns)}건</span>
              <span className="s">
                {r.rate == null ? '응답률 —' : `응답률 ${r.rate}%`}
              </span>
            </button>
          </li>
        ))}
        <li>
          <span className="is-hq">
            <span className="n">본사 공식 인스타 · 스레드</span>
            <span className="b">
              {hq ? <i className="is-b" style={{ width: w(hq) }} /> : null}
            </span>
            <span className="v">{n0(hq)}건</span>
            <span className="s">미답변</span>
          </span>
        </li>
      </ul>
      {R.length > shown.length ? (
        <p className="tb-mkt-note">
          그 밖에 {R.length - shown.length}곳은 아래 매장별 답글 현황에 있어요.
        </p>
      ) : null}
    </>
  );
}

/* ---------- 윗부분 C: 먼저 볼 답글 ---------- */
function Urgent({
  L,
  S,
  onOpen,
}: {
  L: InboxItem[] | null;
  S: Store[];
  onOpen: (id: string) => void;
}) {
  if (!L) return <Sk w="100%" h={320} />;
  const T = sorted(L, 'hot').slice(0, 5);
  const hot = L.filter((x) => rank(x) < 4).length;
  return (
    <>
      <header className="tb-sec-h">
        <h2>먼저 볼 답글</h2>
        <p>
          {hot
            ? `등록 실패 · 본사 확인 · 부정 · 아쉬움 ${n0(hot)}건 중 오래된 것부터`
            : '급한 건 없어요 · 오래 기다린 것부터'}
        </p>
      </header>
      {T.length ? (
        <ul className="tb-ptodo tb-mkt-rp-urg">
          {T.map((x) => {
            const wd = waitDays(x);
            return (
              <li key={x.id}>
                <div>
                  <Lvl t={why(x) ?? [wd ? `${wd}일째` : '오늘', '']} />
                  <p className="t">
                    {nameOf(x, S)} · {CH_NAME[x.ch]} · {x.author ?? '익명'}
                    {x.rating ? ` ★${x.rating}` : ''}
                  </p>
                  <p className="d">{x.body}</p>
                </div>
                <button
                  type="button"
                  className="tb-btn"
                  onClick={() => onOpen(x.id)}
                >
                  답글 쓰기
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tb-empty">답글이 필요한 리뷰 · 댓글이 없어요</p>
      )}
    </>
  );
}

/* ---------- 매장별 답글 현황 ---------- */
function StorePanel({
  S,
  d,
  onPick,
  rowsOn,
}: {
  S: Store[];
  d: MktSummary | null;
  onPick: (id: string) => void;
  rowsOn: boolean;
}) {
  const [tbl, setTbl] = useState(false);
  const per = (id: string) => d?.stores.find((x) => x.storeId === id);
  const mx = Math.max(1, ...S.map((s) => per(s.id)?.todo ?? 0));
  return (
    <TbPanel
      title="매장별 답글 현황"
      note="네이버는 최근 30일 리뷰 기준 · 이름을 누르면 위 목록이 그 매장만"
    >
      {rowsOn ? (
        <div
          className="tb-mkt-rp-st"
          role="table"
          aria-label="매장별 답글 현황"
        >
          <div className="tb-mkt-rp-st-h" role="row">
            <span role="columnheader">매장</span>
            <span role="columnheader">네이버 답글 필요</span>
            <span role="columnheader">응답률 (30일)</span>
            <span role="columnheader">초안 · 승인 · 게시</span>
            <span role="columnheader" className="r">
              인스타 · 스레드 미답변
            </span>
          </div>
          {S.map((s) => {
            const p = per(s.id);
            const todo = p?.todo ?? 0;
            return (
              <div key={s.id} className="tb-mkt-rp-st-r" role="row">
                <span role="cell">
                  <button
                    type="button"
                    className="tb-mkt-nm"
                    onClick={() => onPick(s.id)}
                  >
                    <b>{storeShort(s.name)}</b>
                    <span>30일 리뷰 {n0(p?.new30 ?? 0)}건</span>
                  </button>
                </span>
                <span role="cell" className="tb-mkt-rp-tb">
                  <span className="tb-mkt-bar">
                    <i
                      className={todo >= 10 ? 'is-down' : undefined}
                      style={{
                        width: `${Math.max(todo ? 2 : 0, (todo / mx) * 100).toFixed(1)}%`,
                      }}
                    />
                  </span>
                  <b className={todo >= 10 ? 'tb-mkt-bad' : undefined}>
                    {n0(todo)}
                  </b>
                </span>
                <span role="cell" className="tb-mkt-rp-tb">
                  <span className="tb-mkt-bar">
                    <i
                      className="is-mute"
                      style={{ width: `${p?.replyRate ?? 0}%` }}
                    />
                  </span>
                  <b>{p?.replyRate == null ? '—' : `${p.replyRate}%`}</b>
                </span>
                <span role="cell" className="tb-mkt-rp-cnt">
                  초안 {n0(p?.drafts ?? 0)} · 승인 {n0(p?.approved ?? 0)} · 게시{' '}
                  {n0(p?.posted ?? 0)}
                </span>
                <span role="cell" className="r">
                  {n0(p?.igUnanswered ?? 0)}
                </span>
              </div>
            );
          })}
          <div className="tb-mkt-rp-st-r is-hq" role="row">
            <span role="cell">
              <span className="tb-mkt-rp-hqn">본사 공식 인스타 · 스레드</span>
            </span>
            <span role="cell" />
            <span role="cell" />
            <span role="cell" />
            <span role="cell" className="r">
              {n0(d?.kpi.hqUnanswered ?? 0)}
            </span>
          </div>
        </div>
      ) : (
        <p className="tb-mkt-note">
          매장별 밀린 답글은 위에서 보고 있어요. 매장마다 모든 숫자는 표로 볼 수
          있어요.
        </p>
      )}
      <MktMore open={tbl} onToggle={() => setTbl((v) => !v)}>
        {tbl ? '표 접기' : '매장별 숫자 표 펼쳐 보기'}
      </MktMore>
      {tbl ? (
        <div className="tb-mkt-tw">
          <table className="tb-table">
            <thead>
              <tr>
                <th className="l">매장</th>
                <th>네이버 리뷰</th>
                <th>답글 필요</th>
                <th>초안</th>
                <th>승인</th>
                <th>게시됨</th>
                <th>응답률</th>
                <th>인스타 · 스레드 미답변</th>
              </tr>
            </thead>
            <tbody>
              {S.map((s) => {
                const p = per(s.id);
                return (
                  <tr key={s.id}>
                    <td className="l">{storeShort(s.name)}</td>
                    <td>{n0(p?.new30 ?? 0)}</td>
                    <td className={p?.todo ? 'tb-mkt-bad' : undefined}>
                      {n0(p?.todo ?? 0)}
                    </td>
                    <td>{n0(p?.drafts ?? 0)}</td>
                    <td>{n0(p?.approved ?? 0)}</td>
                    <td>{n0(p?.posted ?? 0)}</td>
                    <td>{p?.replyRate == null ? '—' : `${p.replyRate}%`}</td>
                    <td>{n0(p?.igUnanswered ?? 0)}</td>
                  </tr>
                );
              })}
              <tr>
                <td className="l">본사 공식 인스타 · 스레드</td>
                <td colSpan={6} />
                <td>{n0(d?.kpi.hqUnanswered ?? 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
    </TbPanel>
  );
}

/* ---------- 자동 답글 설정: 주기 · 채널마다 켜기 · 대상 (더비서 라이트와 같은 규칙) ---------- */
/** 서버 sns-rules.ts AUTO_REPLY_TIMING 과 같은 값 */
export const AUTO_TIMING = {
  collectMin: 60,
  replyAfterMin: 10,
  checkEveryMin: 10,
  maxDays: 30,
};
export const REVIEW_TARGETS: TbOption[] = [
  { value: '5', label: '5점 리뷰만' },
  { value: '4', label: '4점 이상 리뷰' },
  { value: '1', label: '모든 리뷰 (별점 상관없이)' },
];
export const COMMENT_TARGETS: TbOption[] = [
  { value: 'all', label: '질문 빼고 모든 댓글' },
  { value: 'pos', label: '좋은 댓글만' },
];

function AutoReplyDialog({
  st,
  nvOn,
  stores,
  onClose,
  onNv,
  onChange,
}: {
  st: MktSummary['settings'];
  nvOn: number;
  stores: number;
  onClose: () => void;
  onNv: () => void;
  onChange: (b: {
    snsCh?: 'ig' | 'th';
    snsAuto?: boolean;
    reviewTarget?: 5 | 4 | 1;
    commentTarget?: 'all' | 'pos';
  }) => Promise<void>;
}) {
  const [busy, setBusy] = useState('');
  const sns = st.snsAuto ?? {};
  const flip = (ch: 'ig' | 'th') => {
    setBusy(ch);
    void onChange({ snsCh: ch, snsAuto: !sns[ch] }).finally(() => setBusy(''));
  };
  const h = AUTO_TIMING.collectMin / 60;
  return (
    <MktDialog
      title="자동 답글 설정"
      onClose={onClose}
      foot={
        <button type="button" className="tb-btn" onClick={onClose} data-first>
          닫기
        </button>
      }
    >
      <p className="tb-mkt-rp-nv-help">
        채널마다 켜고 꺼요. 2027년 1월 1일 이후에 쓰인 리뷰 · 댓글에만 말투
        설정대로 승인 없이 달아요. 부정 · 아쉬움 리뷰에는 사과하는 친절한
        답글을 달고, 질문은 직접 답해 주세요.
      </p>
      <dl className="tb-mkt-rp-time">
        <dt>가져오기</dt>
        <dd>{h}시간마다 (네이버 · 인스타 · 스레드 모두)</dd>
        <dt>답글 달기</dt>
        <dd>
          가져오고 {AUTO_TIMING.replyAfterMin}분 뒤, {AUTO_TIMING.checkEveryMin}
          분마다 확인할 때
        </dd>
        <dt>실제로 달리는 때</dt>
        <dd>
          리뷰 · 댓글이 쓰이고 {h}시간 ~ {h}시간{' '}
          {AUTO_TIMING.replyAfterMin + AUTO_TIMING.checkEveryMin}분 뒤쯤
        </dd>
        <dt>밀린 리뷰 · 댓글</dt>
        <dd>
          늦어져도 달아요. 가져온 지 {AUTO_TIMING.maxDays}일 넘은 것만 빼요
        </dd>
      </dl>
      <ul className="tb-mkt-rp-nv">
        {(['ig', 'th'] as const).map((ch) => (
          <li key={ch}>
            <span className="tb-mkt-rp-nv-name">
              <span>{ch === 'ig' ? '인스타그램' : '스레드'}</span>
              <small className="tb-mkt-rp-nv-st">댓글에 달아요</small>
            </span>
            <span className="tb-mkt-rp-auto">
              <span>{sns[ch] ? '켜짐' : '꺼짐'}</span>
              <button
                type="button"
                role="switch"
                aria-checked={!!sns[ch]}
                aria-label={`${ch === 'ig' ? '인스타' : '스레드'} 댓글 자동 답글`}
                disabled={!!busy}
                className={`tb-mkt-rp-sw ${sns[ch] ? 'is-on' : ''}`}
                onClick={() => flip(ch)}
              >
                <i />
              </button>
            </span>
          </li>
        ))}
        <li>
          <span className="tb-mkt-rp-nv-name">
            <span>네이버 플레이스</span>
            <small className="tb-mkt-rp-nv-st">
              리뷰에 달아요 · 매장마다 켜요
            </small>
          </span>
          <span className="tb-mkt-rp-auto">
            <span>
              {n0(nvOn)} / {n0(stores)}곳 켜짐
            </span>
            <button type="button" className="tb-link" onClick={onNv}>
              매장별 설정
            </button>
          </span>
        </li>
      </ul>
      <div className="tb-mkt-rp-tgt">
        <TbSelect
          label="리뷰는 어디에 달까요"
          value={String(st.reviewTarget ?? 4)}
          options={REVIEW_TARGETS}
          onChange={(v) =>
            void onChange({ reviewTarget: Number(v) as 5 | 4 | 1 })
          }
        />
        <TbSelect
          label="댓글은 어디에 달까요"
          value={st.commentTarget ?? 'all'}
          options={COMMENT_TARGETS}
          onChange={(v) =>
            void onChange({ commentTarget: v === 'pos' ? 'pos' : 'all' })
          }
        />
      </div>
    </MktDialog>
  );
}

/* ---------- 네이버 리뷰 자동 답글: 매장별 스위치 ---------- */
export const NV_AUTO_HELP =
  '켜 둔 매장의 네이버 리뷰에 말투 설정대로 AI 답글을 써서 승인 없이 스마트플레이스에 달아요. 리뷰는 1시간마다 가져오고, 가져온 뒤 10분이 지나 10분마다 확인할 때 달아요(2027년 1월 1일 이후에 쓰인 30일 안 리뷰만). 부정 · 아쉬움 리뷰에는 사과하는 친절한 답글을 달고, 질문은 빼요(직접 답해 주세요). 별점 기준은 자동 답글 설정의 대상을 따라요';

export function NvSwitch({
  on,
  name,
  disabled,
  onChange,
}: {
  on: boolean;
  name: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      aria-label={`${name} 네이버 리뷰 자동 답글`}
      title={NV_AUTO_HELP}
      className={`tb-mkt-rp-sw ${on ? 'is-on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

export interface NvLink {
  storeId: string;
  place: boolean;
  account: 'store' | 'hq' | null;
  login: boolean;
  ok: boolean;
  why: string | null;
}

/** 네이버 플레이스 연동 상태: 연동됨(어느 계정으로) · 안 됨(까닭과 고치러 가는 곳) */
export function NvLinkTag({
  x,
  loading,
  storeId,
}: {
  x?: NvLink;
  loading: boolean;
  storeId: string;
}) {
  if (loading) return <small className="tb-mkt-rp-nv-st">연동 확인 중</small>;
  if (!x) return <small className="tb-mkt-rp-nv-st">연동 정보 없음</small>;
  if (x.ok)
    return (
      <small className="tb-mkt-rp-nv-st">
        <Lvl t={['네이버 연동됨', 'ok']} />{' '}
        {x.account === 'store' ? '매장 계정' : '본사 계정'}
      </small>
    );
  return (
    <small className="tb-mkt-rp-nv-st">
      <Lvl t={['연동 안 됨', 'warn']} /> {x.why}{' '}
      <a
        className="tb-link"
        href={x.place ? '/mkt/set?tab=acct' : `/stores?store=${storeId}`}
      >
        {x.place ? '계정 · 로그인' : '매장 정보'}
      </a>
    </small>
  );
}

function NvAutoDialog({
  S,
  on,
  onClose,
  onChange,
}: {
  S: Store[];
  on: Record<string, string>;
  onClose: () => void;
  onChange: (id: string, on: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState('');
  // 매장마다 답글을 달 수 있는지 (플레이스 주소 · 맥미니 스마트플레이스 로그인)
  const [link, setLink] = useState<Record<string, NvLink> | null>(null);
  useEffect(() => {
    api<NvLink[]>('mkt/nv-auto/stores')
      .then((L) => setLink(Object.fromEntries(L.map((x) => [x.storeId, x]))))
      .catch(() => setLink({}));
  }, []);
  const flip = (id: string, v: boolean) => {
    setBusy(id);
    void onChange(id, v).finally(() => setBusy(''));
  };
  return (
    <MktDialog
      title="네이버 리뷰 자동 답글"
      onClose={onClose}
      foot={
        <button type="button" className="tb-btn" onClick={onClose} data-first>
          닫기
        </button>
      }
    >
      <p className="tb-mkt-rp-nv-help">{NV_AUTO_HELP}</p>
      <ul className="tb-mkt-rp-nv">
        {S.map((s) => (
          <li key={s.id}>
            <span className="tb-mkt-rp-nv-name">
              <span>
                {storeShort(s.name)}
                {s.type === 'DIRECT' ? <small>직영</small> : null}
              </span>
              <NvLinkTag
                x={link ? link[s.id] : undefined}
                loading={!link}
                storeId={s.id}
              />
            </span>
            <span className="tb-mkt-rp-auto">
              <span>{on[s.id] ? '켜짐' : '꺼짐'}</span>
              <NvSwitch
                on={!!on[s.id]}
                name={storeShort(s.name)}
                // 연동이 안 된 매장은 켤 수 없다 (켜 둔 것은 끌 수 있게)
                disabled={!!busy || (!on[s.id] && !link?.[s.id]?.ok)}
                onChange={(v) => flip(s.id, v)}
              />
            </span>
          </li>
        ))}
      </ul>
    </MktDialog>
  );
}

/* ---------- 답글 말투 창 ---------- */
function ToneDialog({
  tone,
  onClose,
  onSave,
}: {
  tone: string;
  onClose: () => void;
  onSave: (t: string) => Promise<void>;
}) {
  const [v, setV] = useState(tone);
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <MktDialog
      title="답글 말투"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className="tb-btn tb-btn-pri"
            disabled={busy || !v.trim()}
            onClick={() => {
              setBusy(true);
              void onSave(v.trim()).finally(() => setBusy(false));
            }}
          >
            저장
          </button>
        </>
      }
    >
      <div className="tb-mkt-fd">
        <label className="tb-mkt-fl" htmlFor={id}>
          말투 <small>답글을 쓸 때 참고해요. AI 초안도 이 말투를 따라요</small>
        </label>
        <input
          id={id}
          className="tb-in tb-mkt-rp-in"
          value={v}
          data-first
          onChange={(e) => setV(e.target.value)}
          placeholder="예: 따뜻하고 짧게, 매장 이름을 넣어서"
        />
      </div>
    </MktDialog>
  );
}

/** 페이지에서 쓰는 이름 (옛 화면과 같은 자리) */
export { ReplyN as default };
