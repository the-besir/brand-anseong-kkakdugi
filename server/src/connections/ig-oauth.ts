import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * 본사 공식 계정 인스타 · 스레드 로그인 (OAuth, 엘케이빌더 · 라이트와 같은 방식).
 * 계정 · 로그인 › 본사 › 인스타그램 · 스레드 › [로그인] → Meta 로그인 · 허용 → Meta 가 이 서버
 * API_URL(없으면 요청 주소)/api/v1/meta-oauth/{ig|th}/callback 으로 code 를 돌려준다 → 60일 토큰으로 바꿔 저장 →
 * ADMIN_URL/mkt/acct 로 돌아간다. Meta 앱 설정의 리디렉션 URL 에 그 callback 주소를 넣어 둬야 한다.
 * 환경변수(라이트 · 엘케이빌더와 같은 이름): META_IG_APP_ID · META_IG_APP_SECRET (· META_IG_CONFIG_ID 구성 ID 로그인), META_TH_APP_ID · META_TH_APP_SECRET.
 */
export type OauthKind = 'instagram' | 'threads';
export const IG_SCOPES = [
  'instagram_business_basic',
  'instagram_business_content_publish',
  'instagram_business_manage_comments',
];

export const TH_SCOPES = [
  'threads_basic',
  'threads_content_publish',
  'threads_read_replies',
  'threads_manage_replies',
];

/** Meta 가 돌아올 이 서버 주소 */
export function oauthCallback(serverUrl: string, kind: OauthKind) {
  return `${serverUrl.replace(/\/$/, '')}/api/v1/meta-oauth/${kind === 'threads' ? 'th' : 'ig'}/callback`;
}

const b64u = (s: string) => Buffer.from(s).toString('base64url');
const sign = (secret: string, body: string) =>
  createHmac('sha256', secret).update(`igoauth:${body}`).digest('base64url');

export interface OauthState {
  /** 시작한 사람 */
  uid: string;
  ukind: string;
  scope: string;
  kind: OauthKind;
  /** 로그인 주소에 넣은 돌아올 주소 (토큰 교환 때 똑같이 보내야 한다) */
  redirect: string;
  /** 사장님 공유 링크로 시작했으면 그 링크 토큰 (끝나면 관리자 화면 대신 그 링크 화면으로 돌아간다) */
  invite?: string;
}

/** 가짜 요청을 막는 state: 누가 · 어느 칸 · 돌아올 주소 · 언제까지, 서버 비밀값으로 서명 */
export function makeState(secret: string, st: OauthState, now = Date.now()) {
  const body = b64u(
    JSON.stringify({
      ...st,
      e: now + 10 * 60_000,
      n: randomBytes(8).toString('hex'),
    }),
  );
  return `${body}.${sign(secret, body)}`;
}

/** state 를 확인해 돌려준다. 틀리면 사람이 읽을 문장으로 던진다 */
export function readState(
  secret: string,
  state: string,
  now = Date.now(),
): OauthState {
  const [body, sig] = String(state || '').split('.');
  const want = body ? sign(secret, body) : '';
  if (
    !body ||
    !sig ||
    sig.length !== want.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(want))
  )
    throw new Error('연결 요청이 올바르지 않아요. 다시 눌러 주세요.');
  const j = JSON.parse(
    Buffer.from(body, 'base64url').toString(),
  ) as OauthState & { e: number };
  if (j.e < now) throw new Error('연결 시간이 지났어요. 다시 눌러 주세요.');
  return {
    uid: j.uid,
    ukind: j.ukind,
    scope: j.scope,
    kind: j.kind === 'threads' ? 'threads' : 'instagram',
    redirect: j.redirect,
    invite: j.invite,
  };
}

/** 사장님 공유 링크: 만든 사람 · 매장 · 언제까지. 서버 비밀값으로 서명 (7일) */
export interface InviteState {
  uid: string;
  ukind: string;
  scope: string;
  /** 만료 (ms) */
  e: number;
}
export const INVITE_DAYS = 7;
const isign = (secret: string, body: string) =>
  createHmac('sha256', secret).update(`iginvite:${body}`).digest('base64url');

export function makeInvite(
  secret: string,
  st: Omit<InviteState, 'e'>,
  now = Date.now(),
) {
  const body = b64u(
    JSON.stringify({ ...st, e: now + INVITE_DAYS * 86_400_000 }),
  );
  return `${body}.${isign(secret, body)}`;
}

/** 링크 토큰 확인. 틀리거나 지났으면 사람이 읽을 문장으로 던진다 */
export function readInvite(
  secret: string,
  token: string,
  now = Date.now(),
): InviteState {
  const [body, sig] = String(token || '').split('.');
  const want = body ? isign(secret, body) : '';
  if (
    !body ||
    !sig ||
    sig.length !== want.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(want))
  )
    throw new Error('링크가 올바르지 않아요. 본사에 새 링크를 요청해 주세요.');
  const j = JSON.parse(
    Buffer.from(body, 'base64url').toString(),
  ) as InviteState;
  if (j.e < now)
    throw new Error('링크 기간이 지났어요. 본사에 새 링크를 요청해 주세요.');
  return { uid: j.uid, ukind: j.ukind, scope: j.scope, e: j.e };
}

export function igAuthUrl(appId: string, redirectUri: string, state: string) {
  const q = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: IG_SCOPES.join(','),
    state,
    // 다른 인스타 계정으로 로그인돼 있어도 계정을 고르게 한다
    force_reauth: 'true',
  });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

export function thAuthUrl(appId: string, redirectUri: string, state: string) {
  const q = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: TH_SCOPES.join(','),
    state,
  });
  // #weblink: 휴대폰에서 스레드 앱이 이 주소를 가로채 열지 않게
  return `https://www.threads.com/oauth/authorize?${q}#weblink`;
}

/** 인스타가 돌려준 code 끝에 붙는 '#_' 를 뗀다 */
export const cleanCode = (code: string) =>
  String(code || '')
    .trim()
    .replace(/#_$/, '');
