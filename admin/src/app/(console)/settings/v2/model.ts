import { HQ_MENU_GROUPS, HQ_MENUS, isOperatorMenu, type HqMenuKey } from '@the-besir/shared';
import { menuOn } from '@/lib/phase';

/* =====================================================================
 * 계정 2차: 데이터 모양 · 작은 계산. 서버 · API 는 옛 화면(page.tsx)과 같다.
 *   users?kind=OPERATOR|HQ|OWNER · users/hq · users/owner · users/:id (PATCH)
 *   users/:id/permissions (PUT) · users/:id/password · users/:id/stores (PUT)
 *   account-requests · account-requests/:id (PATCH) · account-requests/:id/issue
 * ===================================================================== */

export type Role = 'ADMIN' | 'STAFF' | 'OPERATOR';
export type Access = 'NONE' | 'READ' | 'WRITE';

export interface StoreRef {
  id: string;
  code: string;
  name: string;
}
export interface StoreRow extends StoreRef {
  status: string;
  type?: string;
  ownerName?: string;
}

export interface UserRow {
  id: string;
  kind: 'OPERATOR' | 'HQ' | 'OWNER';
  name: string;
  email: string | null;
  username: string | null;
  phone: string | null;
  hqRole: 'ADMIN' | 'STAFF' | null;
  canApprove: boolean;
  active: boolean;
  lastLoginAt: string | null;
  permissions: Record<string, Access>;
  stores: StoreRef[];
}

/** 계정 고치기(PATCH users/:id)에 보내는 값. 역할은 관리자(OPERATOR)도 보낼 수 있다 */
export type UserPatch = Omit<Partial<UserRow>, 'hqRole'> & { hqRole?: Role | null };

export interface AccountRequestRow {
  id: string;
  store: { id: string; name: string } | null;
  name: string;
  phone: string;
  status: 'open' | 'done' | 'rejected';
  createdAt: string;
}

export interface Issued {
  username: string;
  password: string;
  name: string;
  storeName: string;
  created: boolean;
}

export const TABS = [
  ['hq', '본사 계정'],
  ['owner', '점주 계정'],
  ['request', '계정 요청'],
] as const;
export type Tab = (typeof TABS)[number][0];
export const isTab = (v: string): v is Tab => TABS.some(([k]) => k === v);

export const roleOf = (u: { kind: string; hqRole: string | null }): Role =>
  u.kind === 'OPERATOR' ? 'OPERATOR' : u.hqRole === 'OPERATOR' ? 'OPERATOR' : ((u.hqRole as Role | null) ?? 'STAFF');

export const ROLE_NAME: Record<Role, string> = { OPERATOR: '관리자', ADMIN: '대표', STAFF: '직원' };
/** 역할마다 하는 일 (고르는 자리 옆에 쓴다) */
export const ROLE_DESC: Record<Role, string> = {
  STAFF: '메뉴마다 정한 만큼만 보고 고쳐요',
  ADMIN: '모든 메뉴를 보고 고치고, 승인과 계정 관리도 해요',
  OPERATOR: '더비서 운영 계정. 대표와 같은 권한이에요',
};

export const ACCESS_NAME: Record<Access, string> = { WRITE: '수정', READ: '보기', NONE: '안 보임' };
export const ACCESS_LONG: Record<Access, string> = {
  WRITE: '수정할 수 있어요',
  READ: '볼 수만 있어요',
  NONE: '안 보여요',
};
export const ACCESS_DESC: Record<Access, string> = {
  WRITE: '보고, 만들고, 고치고, 보내요',
  READ: '화면은 보지만 버튼은 못 눌러요',
  NONE: '사이드 메뉴에 나오지 않아요',
};
export const LEVELS: Access[] = ['WRITE', 'READ', 'NONE'];

/** 사이드 메뉴 묶음 (첫 묶음은 이름이 없어 '기본') */
export const MENU_GROUPS = HQ_MENU_GROUPS.map((g) => ({ label: g.label || '기본', keys: g.keys.filter((k) => menuOn(k) && !isOperatorMenu(k)) })).filter((g) => g.keys.length);
export const MENU_KEYS: HqMenuKey[] = MENU_GROUPS.flatMap((g) => g.keys);
export const menuName = (k: HqMenuKey) => HQ_MENUS[k].label;

export const accessOf = (u: UserRow, k: string): Access => {
  const r = roleOf(u);
  if (r !== 'STAFF') return 'WRITE';
  return u.permissions?.[k] ?? 'NONE';
};
export const countAccess = (u: UserRow) => {
  const c: Record<Access, number> = { WRITE: 0, READ: 0, NONE: 0 };
  for (const k of MENU_KEYS) c[accessOf(u, k)]++;
  return c;
};

/* ---------- 시간 ---------- */
const MIN = 60_000;
export const minsAgo = (iso: string | null) => (iso ? Math.max(0, (Date.now() - new Date(iso).getTime()) / MIN) : null);
/** 최근 로그인 · 요청 시각: "방금 · 12분 전 · 3시간 전 · 2일 전 · 8월 21일" */
export function ago(iso: string | null): string {
  const m = minsAgo(iso);
  if (m == null) return '–';
  if (m < 1) return '방금';
  if (m < 60) return `${Math.floor(m)}분 전`;
  const h = m / 60;
  if (h < 24) return `${Math.floor(h)}시간 전`;
  const d = Math.floor(h / 24);
  if (d < 60) return `${d}일 전`;
  const t = new Date(iso!);
  return `${t.getMonth() + 1}월 ${t.getDate()}일`;
}
export const fullTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
export const daysAgo = (iso: string | null) => {
  const m = minsAgo(iso);
  return m == null ? null : m / 60 / 24;
};

/** 점주 로그인 상태 (판 · 목록 · 구간에서 같이 쓴다) */
export type Login = 'today' | 'd3' | 'd7' | 'old' | 'never' | 'off';
export const LOGIN_NAME: Record<Login, string> = {
  today: '오늘',
  d3: '1~3일 전',
  d7: '4~7일 전',
  old: '7일 넘게',
  never: '로그인 전',
  off: '중지',
};
export function loginOf(u: UserRow): Login {
  if (!u.active) return 'off';
  const d = daysAgo(u.lastLoginAt);
  if (d == null) return 'never';
  if (d < 1) return 'today';
  if (d < 4) return 'd3';
  if (d < 8) return 'd7';
  return 'old';
}

/** 아이디 입력: 소문자로 맞추고 쓸 수 없는 글자는 뺀다 (서버 규칙: 영문 소문자로 시작, 4~20자) — 옛 화면과 같음 */
export const toUsername = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 20);

/** 전화번호 비교용 (숫자만) */
export const digits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');

export const errMsg = (e: unknown) => {
  const m = (e as Error)?.message ?? '';
  // 브라우저가 주는 영어 연결 오류는 그대로 보이지 않는다
  if (!m || /failed to fetch|network|load failed/i.test(m)) return '서버에 닿지 못했어요. 잠시 뒤 다시 해 주세요.';
  return m;
};
