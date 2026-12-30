import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * 인스타 로그인 (Instagram API with Instagram Login) OAuth.
 * 본사 화면 계정 · 로그인 › 본사 › 인스타그램 › [인스타로 로그인] → instagram.com 로그인 · 허용 → ADMIN_URL/mkt/ig-oauth 로 돌아와
 * code 를 서버에 넘기면 60일 토큰(IGAA…)으로 바꿔 ExternalAccount(instagram, 그 매장)에 저장한다. 이후 연장은 기존 루틴이 한다.
 * 필요한 환경변수: INSTAGRAM_APP_ID · INSTAGRAM_APP_SECRET (Meta 앱 › 인스타그램 › Instagram 로그인으로 API 설정의 앱 ID · 시크릿).
 * Meta 앱의 '비즈니스 로그인 설정 › OAuth 리디렉션 URI' 에 ADMIN_URL/mkt/ig-oauth 를 넣어 둬야 한다.
 *
 * 스레드 로그인도 같다: ADMIN_URL/mkt/th-oauth 로 돌아오고, THREADS_APP_ID · THREADS_APP_SECRET
 * (Meta 앱 › 스레드 API 사용 사례 › 설정의 스레드 앱 ID · 시크릿), 리디렉션 콜백 URL 에 ADMIN_URL/mkt/th-oauth.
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

export function igRedirectUri(
  adminUrl?: string,
  kind: OauthKind = 'instagram',
) {
  return `${(adminUrl ?? 'http://localhost:14001').replace(/\/$/, '')}/mkt/${kind === 'threads' ? 'th' : 'ig'}-oauth`;
}

const b64u = (s: string) => Buffer.from(s).toString('base64url');
const sign = (secret: string, body: string) =>
  createHmac('sha256', secret).update(`igoauth:${body}`).digest('base64url');

/** 가짜 요청을 막는 state: 누가(u) · 어느 매장(s) · 언제까지(e), 서버 비밀값으로 서명 */
export function makeState(
  secret: string,
  userId: string,
  scope: string,
  now = Date.now(),
  kind: OauthKind = 'instagram',
) {
  const body = b64u(
    JSON.stringify({
      u: userId,
      s: scope,
      k: kind,
      e: now + 10 * 60_000,
      n: randomBytes(8).toString('hex'),
    }),
  );
  return `${body}.${sign(secret, body)}`;
}

/** state 를 확인하고 매장(scope) · 종류를 돌려준다. 틀리면 사람이 읽을 문장으로 던진다 */
export function readState(
  secret: string,
  state: string,
  userId: string,
  now = Date.now(),
): { scope: string; kind: OauthKind } {
  const [body, sig] = String(state || '').split('.');
  const want = body ? sign(secret, body) : '';
  if (
    !body ||
    !sig ||
    sig.length !== want.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(want))
  )
    throw new Error('연결 요청이 올바르지 않아요. 다시 눌러 주세요.');
  const j = JSON.parse(Buffer.from(body, 'base64url').toString()) as {
    u: string;
    s: string;
    k?: OauthKind;
    e: number;
  };
  if (j.u !== userId)
    throw new Error('연결을 시작한 계정과 지금 로그인한 계정이 달라요.');
  if (j.e < now) throw new Error('연결 시간이 지났어요. 다시 눌러 주세요.');
  return { scope: j.s, kind: j.k === 'threads' ? 'threads' : 'instagram' };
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
  return `https://threads.net/oauth/authorize?${q}`;
}

/** 인스타가 돌려준 code 끝에 붙는 '#_' 를 뗀다 */
export const cleanCode = (code: string) =>
  String(code || '')
    .trim()
    .replace(/#_$/, '');
