import { BRAND, storeShort } from '@/design/brand';

/* =====================================================================
 * 승인함 2차 — 데이터 모양 · 쉬운 말 · 계산.
 * 데이터는 옛 화면과 같은 API(approvals)를 그대로 쓴다. payload 는 종류마다 모양이 달라서
 * 여기서 "무엇을 · 어디에 · 언제" 로 풀어 화면에 쓴다. 모르는 종류는 원래 값 그대로 보여 준다.
 * ===================================================================== */

export type Status = 'PENDING' | 'APPROVED' | 'EXECUTED' | 'FAILED' | 'REJECTED' | 'EXPIRED';

export interface ApprovalRow {
  id: string;
  kind: string;
  title: string;
  payload: unknown;
  status: Status;
  requestedBy: string | null;
  reason: string | null;
  executeAt: string | null;
  error: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** 상태 거르기 (옛 화면과 같은 여섯 칸. 주소 ?st= 에 적는다) */
export const FILTERS: [Status | '', string, string][] = [
  ['PENDING', '대기', 'pending'],
  ['APPROVED', '실행 전', 'approved'],
  ['EXECUTED', '실행됨', 'executed'],
  ['FAILED', '실패', 'failed'],
  ['REJECTED', '거절', 'rejected'],
  ['', '전체', 'all'],
];
export const stOf = (q: string): Status | '' => FILTERS.find((f) => f[2] === q)?.[0] ?? 'PENDING';
export const qOf = (s: Status | '') => FILTERS.find((f) => f[0] === s)?.[2] ?? 'pending';

export const ST_LABEL: Record<Status, string> = {
  PENDING: '대기',
  APPROVED: '실행 전',
  EXECUTED: '실행됨',
  FAILED: '실패',
  REJECTED: '거절',
  EXPIRED: '기한 지남',
};
/** 색은 뜻이 있을 때만: 기다림 = 주황, 실패 = 빨강, 나머지는 회색 */
export const ST_TONE: Record<Status, '' | 'warn' | 'risk'> = {
  PENDING: 'warn',
  APPROVED: '',
  EXECUTED: '',
  FAILED: 'risk',
  REJECTED: '',
  EXPIRED: '',
};
/** 왼쪽 큰 숫자 위 이름 */
export const ST_HEAD: Record<Status | '', string> = {
  PENDING: '승인 기다리는 일',
  APPROVED: '승인했고 실행 전인 일',
  EXECUTED: '실행된 일',
  FAILED: '실행하다 실패한 일',
  REJECTED: '거절한 일',
  EXPIRED: '기한이 지난 일',
  '': '모든 일',
};

export const KIND: Record<string, { label: string; after: string }> = {
  'post.publish': { label: '게시물', after: '승인하면 예약 시각에 올라가요' },
  'review.reply': { label: '리뷰 답글', after: '승인하면 리뷰에 답글을 달아요' },
  'comment.reply': { label: '댓글 답글', after: '승인하면 댓글에 답글을 달아요' },
  'jette.order': { label: '발주 입력', after: '승인하면 제때에 발주를 넣어요' },
  'message.send': { label: '알림톡', after: '승인하면 점주에게 보내요' },
  'account.delete': { label: '계정 삭제', after: '승인하면 계정을 지워요. 되돌릴 수 없어요' },
};
export const KIND_ORDER = ['post.publish', 'review.reply', 'comment.reply', 'jette.order', 'message.send', 'account.delete'];
export const kindLabel = (k: string) => KIND[k]?.label ?? k;

const CH: Record<string, string> = { ig: '인스타', th: '스레드', nv: '네이버 플레이스' };
export const chName = (c: unknown) => CH[String(c ?? '')] ?? (c ? String(c) : '');

/* ---------- payload 모양 (종류별) ---------- */
export interface PostP {
  account?: string;
  channel?: string;
  caption?: string;
  images?: string[];
  scheduledAt?: string;
}
export interface ReplyP {
  id?: string;
  author?: string;
  original?: string;
  body?: string;
}
export interface OrderItem {
  code?: string;
  name?: string;
  qty?: number;
  unit?: string;
}
export interface OrderP {
  storeId?: string;
  storeName?: string;
  deliveryDate?: string;
  items?: OrderItem[];
  memo?: string;
}
export interface MsgP {
  channel?: string;
  template?: string;
  to?: { name?: string; phone?: string }[];
  text?: string;
}
export interface DelP {
  userId?: string;
  name?: string;
  store?: string;
  reason?: string;
}
export const P = <T,>(a: ApprovalRow) => (a.payload && typeof a.payload === 'object' ? (a.payload as T) : ({} as T));

/* ---------- 시각 ---------- */
const MIN = 60_000;
export function agoText(iso: string | null, now = Date.now()) {
  if (!iso) return '';
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / MIN));
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}
export function leftText(iso: string | null, now = Date.now()) {
  if (!iso) return '';
  const m = Math.round((new Date(iso).getTime() - now) / MIN);
  if (m <= 0) return '시각 지남';
  if (m < 60) return `${m}분 뒤`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 뒤`;
  return `${Math.floor(h / 24)}일 뒤`;
}
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
/** 한국 시간 '12/19 (목) 11:40' */
export function whenText(iso: string | null, withDow = false) {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}${withDow ? ` (${DOW[d.getUTCDay()]})` : ''} ${hm}`;
}
/** 'YYYY-MM-DD' → '12/20 (금)' */
export function dayText(ymd: string | undefined) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}/${d} (${DOW[w]})`;
}

/** 이 일이 실제로 나갈 시각 (예약 게시물은 payload 의 예약 시각) */
export function dueOf(a: ApprovalRow) {
  return a.executeAt ?? (a.kind === 'post.publish' ? (P<PostP>(a).scheduledAt ?? null) : null);
}

const noBrand = (s: string) => s.split(`${BRAND.name} `).join('');
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** 목록 한 줄: 제목 · 한 줄 요약 */
export function viewOf(a: ApprovalRow): { title: string; sub: string; where: string } {
  switch (a.kind) {
    case 'post.publish': {
      const p = P<PostP>(a);
      const first = (p.caption ?? '').split('\n')[0];
      return { title: `${chName(p.channel) || '게시물'} 게시물`, sub: cut(first, 60), where: p.account ?? '' };
    }
    case 'review.reply': {
      const p = P<ReplyP>(a);
      const store = noBrand(a.title).replace(/\s*네이버 답글$/, '');
      return { title: `${store} · 네이버 리뷰 답글`, sub: cut(p.original ?? p.body ?? '', 60), where: store };
    }
    case 'comment.reply': {
      const p = P<ReplyP>(a);
      const head = noBrand(a.title).replace(/\s*답글$/, '');
      return { title: `${head} 댓글 답글`, sub: cut(p.original ?? p.body ?? '', 60), where: head };
    }
    case 'jette.order': {
      const p = P<OrderP>(a);
      const items = p.items ?? [];
      const store = storeShort(p.storeName ?? noBrand(a.title));
      return { title: `${store} · ${dayText(p.deliveryDate)} 배송 발주`, sub: `품목 ${items.length}개 · ${items.slice(0, 3).map((x) => x.name).join(', ')}${items.length > 3 ? ' 외' : ''}`, where: store };
    }
    case 'message.send': {
      const p = P<MsgP>(a);
      const to = p.to ?? [];
      return { title: noBrand(a.title).replace(/^(알림톡|문자)\s*·\s*/, ''), sub: `점주 ${to.length}명에게 · ${cut((p.text ?? '').replace(/^\[[^\]]+\]\s*/, ''), 40)}`, where: p.channel ?? '알림톡' };
    }
    case 'account.delete': {
      const p = P<DelP>(a);
      return { title: `${p.name ?? ''} 계정 삭제`, sub: `${storeShort(p.store ?? '')}${p.reason ? ` · ${p.reason}` : ''}`, where: storeShort(p.store ?? '') };
    }
    default:
      return { title: noBrand(a.title), sub: '', where: '' };
  }
}

/** 누가 맡겼나: 사람 이름 또는 '자동 · 루틴 이름' */
export function whoOf(a: ApprovalRow, users: Record<string, string>) {
  const r = a.requestedBy;
  if (!r) return '';
  if (r.startsWith('routine:')) return `자동 · ${r.slice(8)}`;
  return users[r] ? `${users[r]} 요청` : '';
}

/** 실행 오류가 계정 문제면 연동 메뉴로 보낸다 */
export const errNeedsConn = (e: string | null) => !!e && /로그인|토큰|비밀번호|연동|세션/.test(e);

/** 대기 줄 순서: 나갈 시각이 정해진 것 먼저(가까운 순), 그다음 오래 기다린 것부터 */
export function sortRows(L: ApprovalRow[], st: Status | '') {
  const t = (s: string | null) => (s ? new Date(s).getTime() : Infinity);
  if (st === 'PENDING')
    return [...L].sort((a, b) => {
      const da = t(dueOf(a)), db = t(dueOf(b));
      if (da !== db) return da - db;
      return t(a.createdAt) - t(b.createdAt);
    });
  return [...L].sort((a, b) => t(b.decidedAt ?? b.createdAt) - t(a.decidedAt ?? a.createdAt));
}

/** 거절 이유 빠른 고르기 (종류별 + 공통) */
export function quickReasons(kind: string) {
  const own: Record<string, string[]> = {
    'post.publish': ['사진을 바꿔 주세요', '문구를 줄여 주세요'],
    'review.reply': ['사과를 먼저 넣어 주세요', '말투를 부드럽게 바꿔 주세요'],
    'comment.reply': ['말투를 부드럽게 바꿔 주세요'],
    'jette.order': ['점주가 이미 발주했어요', '수량을 다시 확인해 주세요'],
    'message.send': ['공지로 이미 보냈어요', '보낼 때가 아니에요'],
    'account.delete': ['아직 지우면 안 돼요'],
  };
  return [...(own[kind] ?? []), '이번에는 하지 않아요'];
}
