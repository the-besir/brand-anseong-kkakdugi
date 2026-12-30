import { CONN_KINDS, CONN_STATUS_LABEL, type ConnKind, type ConnStatus } from '@the-besir/shared';
import { storeShort } from '@/design/brand';

/* =====================================================================
 * 연동 2차에서 같이 쓰는 값 · 계산.
 * 데이터는 옛 화면과 같은 api/v1/connections · stores 를 그대로 쓴다.
 * 비밀번호 · 토큰 값은 서버가 돌려주지 않는다 (저장 여부 hasPassword · hasToken 만).
 * ===================================================================== */

export interface Conn {
  id: string;
  /** 시트에서 옮긴 계정 중에는 아직 CONN_KINDS 에 없는 종류도 있다 */
  kind: string;
  scope: string;
  storeName: string | null;
  username: string | null;
  hasPassword: boolean;
  /** 공식 API 토큰 저장 여부 (인스타 · 스레드). 마케팅 › 계정 · 로그인에서 넣는다 */
  hasToken?: boolean;
  config: Record<string, string>;
  status: ConnStatus;
  message: string | null;
  checkedAt: string | null;
  updatedAt: string;
}

export interface Store {
  id: string;
  name: string;
  type: string;
  status: string;
}

export type Form = { kind: ConnKind; scope: string; username: string; password: string; config: Record<string, string>; isNew: boolean; prev?: Conn };

export const known = (k: string): k is ConnKind => k in CONN_KINDS;
export const kindLabel = (k: string) => (known(k) ? CONN_KINDS[k].label : k);
export const statusLabel = (s: string) => CONN_STATUS_LABEL[s as ConnStatus] ?? s;
export const whereOf = (c: Conn) => (c.scope === 'hq' ? '본사' : c.storeName ? storeShort(c.storeName) : c.scope);

/** 상태 세 갈래: 끊김(로그인 실패 · 만료 · 해제됨) · 확인 전(저장만 함 · 미설정) · 연결됨 */
export type Lv = 'bad' | 'wait' | 'ok';
export const LV_TONE: Record<Lv, 'risk' | 'warn' | 'ok'> = { bad: 'risk', wait: 'warn', ok: 'ok' };
export const LV_NAME: Record<Lv, string> = { bad: '끊김', wait: '확인 전', ok: '연결됨' };
export const lvOf = (c: Conn): Lv =>
  c.status === 'login_failed' || c.status === 'expired' || c.status === 'revoked' ? 'bad' : c.status === 'connected' ? 'ok' : 'wait';
const LV_ORDER: Record<Lv, number> = { bad: 0, wait: 1, ok: 2 };

/** 토큰으로 붙는 계정 (비밀번호 없이 토큰만): 토큰은 마케팅 › 계정 · 로그인에서 바꾼다 */
export const tokenOnly = (c: Conn) => !!c.hasToken && !c.hasPassword;
export const TOKEN_HREF = '/mkt/set?tab=acct';

/** 비밀번호 칸에 보일 말: 값은 보이지 않고 저장 여부만 */
export function secretOf(c: Conn): { t: string; off?: boolean } {
  if (c.kind === 'openub') return { t: '필요 없음' };
  if (c.hasPassword) return { t: c.kind === 'pos_api' ? 'API 키 저장됨' : '저장됨' };
  if (c.hasToken) return { t: '토큰 저장됨' };
  return { t: '없음', off: true };
}

/** 서비스 묶음 (메뉴 설명의 순서: POS · 물류 · 네이버 · 인스타 · 카카오 · 구글) */
export const GROUPS: readonly (readonly [string, string, readonly string[]])[] = [
  ['pos', 'POS', ['kiwoom_pos', 'okpos', 'pos_api']],
  ['logi', '물류', ['jette']],
  ['naver', '네이버', ['naver_place', 'naver_place_admin', 'naver', 'naver_blog']],
  ['sns', '인스타 · 스레드', ['instagram', 'threads']],
  ['kakao', '카카오', ['kakao_channel']],
  ['etc', '구글 · 기타', ['google', 'littly', 'openub']],
];
export const groupOf = (kind: string) => GROUPS.find((g) => g[2].includes(kind))?.[0] ?? 'etc';
const KIND_ORDER = GROUPS.flatMap((g) => g[2]);
export const kindOrder = (k: string) => {
  const i = KIND_ORDER.indexOf(k);
  return i < 0 ? 99 : i;
};

/** 서비스마다 무엇에 쓰는지 한 줄 (목록 · 팝업에 쓴다) */
export const KIND_USE: Record<string, string> = {
  kiwoom_pos: '매출 가져오기 · 본사 계정 하나로 여러 매장, 또는 매장 계정',
  okpos: '매출 가져오기 · 매장마다 계정과 접속 사이트가 달라요',
  pos_api: '키움 · 오케이포스가 아닌 매장의 POS API',
  jette: '본사 발주 · 매장 계정은 점주 앱 발주 자동 입력',
  naver_place: '리뷰 답글 · 통계',
  naver_place_admin: '스마트플레이스 관리자',
  naver: '네이버 계정',
  naver_blog: '블로그 게시',
  instagram: '게시 · 댓글 · 올리기는 본사 페이스북 토큰',
  threads: '게시 · 댓글 · 계정마다 토큰',
  kakao_channel: '채널 친구 수 · 관리자센터',
  google: '캘린더 · 시트',
  littly: '링크 페이지',
  openub: '상권 분석 매출 · 주변 경쟁점',
};

/** 팝업 안내 (해요체로 풀어 씀) */
export const KIND_HINT: Record<string, string> = {
  kiwoom_pos:
    '본사 회사 계정 하나로 여러 매장을 볼 수 있어요 (매장 정보의 POS 매장 ID에 키움 매장코드). 매장 계정을 넣으면 그 매장은 매장 계정으로 매출을 받아요.',
  okpos: '매장마다 계정이 따로예요. 접속 사이트도 매장마다 달라요.',
  jette: '본사 계정은 발주를 맞추는 데, 매장 계정은 점주 앱 발주 자동 입력에 써요.',
  naver_place: '스마트플레이스 리뷰 답글과 통계에 써요.',
  naver_place_admin: '스마트플레이스 관리자 계정이에요.',
  naver: '본사 네이버 계정이에요.',
  naver_blog: '블로그 글을 올릴 때 써요.',
  instagram: '게시 · 댓글에 써요. 올리기는 본사 페이스북 토큰으로 해요 (토큰은 마케팅 › 계정 · 로그인에서).',
  threads: '게시 · 댓글에 써요. 계정마다 토큰이 있어요 (토큰은 마케팅 › 계정 · 로그인에서).',
  kakao_channel: '채널 친구 수와 관리자센터에 써요.',
  google: '캘린더 · 시트에 써요.',
  littly: '링크 페이지 계정이에요.',
  openub: '오픈업에 등록된 이름 · 휴대폰 번호로 로그인하고, 인증번호는 휴대폰으로 받아 넣어요. 비밀번호는 없어요.',
  pos_api: '키움 · 오케이포스가 아닌 매장이에요. POS 업체에서 받은 API 주소와 키를 넣어요 (매출 › POS 연동에서도 넣을 수 있어요).',
};

/** 추가 정보 칸 이름 · 예시 (CONN_KINDS 의 긴 이름을 짧게) */
export const FIELD_UI: Record<string, { label: string; ph?: string; short?: string }> = {
  companyCode: { label: '회사코드' },
  storeCode: { label: '키움 매장코드', ph: '예: 0002 · 모르면 비워 두기' },
  site: { label: '접속 사이트' },
  name: { label: '오픈업에 등록된 이름', short: '이름' },
  url: { label: 'API 주소', ph: 'https://' },
};

/** 추가 정보 한 줄: "회사코드 AK2019 · 매장코드 0003" */
export function configText(c: Conn) {
  const f = known(c.kind) ? (CONN_KINDS[c.kind].fields as readonly { key: string; label: string; options?: readonly { value: string; label: string }[] }[]) : [];
  return Object.entries(c.config ?? {})
    .map(([k, v]) => {
      // 본사 페이스북 토큰에 묶인 인스타 계정들 (쉼표로 이은 값)
      if (k === 'handles') return `연결된 인스타 계정 ${v.split(',').filter(Boolean).length}개`;
      const fd = f.find((x) => x.key === k);
      const opt = fd?.options?.find((o) => o.value === v);
      // 긴 API 주소는 사이트 이름만 (전체는 수정 팝업에서)
      if (k === 'url') return `${FIELD_UI.url.label} ${hostOf(v)}`;
      return `${FIELD_UI[k]?.short ?? FIELD_UI[k]?.label ?? fd?.label ?? k} ${opt?.label ?? v}`;
    })
    .join(' · ');
}

/** 몇 분 전 · 몇 시간 전 · 며칠 전 */
export function agoText(iso: string | null) {
  if (!iso) return '—';
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

/** 끊긴 것 → 확인 전 → 연결됨. 같은 단계에서는 매출 · 발주에 걸린 것(POS → 물류 → 네이버 → SNS …)부터, 그다음 오래 확인 안 된 것부터 */
export const bySeverity = (a: Conn, b: Conn) =>
  LV_ORDER[lvOf(a)] - LV_ORDER[lvOf(b)] || kindOrder(a.kind) - kindOrder(b.kind) || (a.checkedAt ?? '').localeCompare(b.checkedAt ?? '');

export function model(rows: Conn[]) {
  const cnt: Record<Lv, number> = { bad: 0, wait: 0, ok: 0 };
  rows.forEach((c) => cnt[lvOf(c)]++);
  const need = [...rows].filter((c) => lvOf(c) !== 'ok').sort(bySeverity);
  const hq = rows.filter((c) => c.scope === 'hq').length;
  const last = rows.reduce<Conn | null>((a, c) => (c.checkedAt && (!a || c.checkedAt > (a.checkedAt ?? '')) ? c : a), null);
  const oldestBad = need.filter((c) => lvOf(c) === 'bad').sort((a, b) => (a.checkedAt ?? '').localeCompare(b.checkedAt ?? ''))[0] ?? null;
  return { rows, cnt, need, hq, store: rows.length - hq, last, oldestBad };
}
export type M = ReturnType<typeof model>;

/** 바로가기: 자주 여는 외부 관리 사이트 (옛 화면의 바로가기. 실제 매장 이름 대신 접속 사이트 이름) */
export const SHORTCUTS: { group: string; links: [string, string][] }[] = [
  {
    group: 'POS · 물류',
    links: [
      ['키움포스 관리자', 'https://m.kiwoompaypos.co.kr/login?ReturnUrl=%2fmain'],
      ['오케이포스 (kis 사이트)', 'https://kis.okpos.co.kr'],
      ['오케이포스 (nice 사이트)', 'https://nice.okpos.co.kr'],
      ['제때 물류', 'https://ebiz.jette.co.kr'],
    ],
  },
  {
    group: '리뷰 · SNS',
    links: [
      ['네이버 스마트플레이스', 'https://new.smartplace.naver.com'],
      ['카카오톡 채널 관리자센터', 'https://center-pf.kakao.com'],
      ['인스타그램', 'https://www.instagram.com/ggagdugi.official'],
      ['스레드', 'https://www.threads.com/@ggagdugi.official'],
      ['메타 비즈니스 스위트', 'https://business.facebook.com'],
    ],
  },
  {
    group: '구글 · 우리 사이트',
    links: [
      ['구글 캘린더', 'https://calendar.google.com'],
      ['구글 드라이브', 'https://drive.google.com'],
      ['브랜드 홈페이지', 'https://landing.anseongkkakdugi.com'],
      ['점주 앱 (웹)', 'https://ow.anseongkkakdugi.com'],
    ],
  },
];
export const hostOf = (href: string) => {
  try {
    return new URL(href).host.replace(/^www\./, '');
  } catch {
    return href;
  }
};
