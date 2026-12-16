/**
 * Meta 토큰 종류 판단 · 연장 규칙 (순수 함수, meta-rules.spec.ts).
 *
 * 인스타 토큰은 두 가지를 받는다.
 * - 인스타 로그인 토큰 (IGAA…): 인스타 계정 하나. graph.instagram.com. 60일짜리라 주기적으로 연장한다.
 * - 페이스북 토큰 (EAA…): 페이스북 페이지에 연결된 인스타 비즈니스 계정 전부. graph.facebook.com.
 *   페이지 토큰은 만료가 없어 연장하지 않는다.
 * 스레드 토큰은 계정 하나, 60일짜리라 연장한다.
 */
export const FB_API = 'https://graph.facebook.com/v21.0';
export const IG_API = 'https://graph.instagram.com/v21.0';
export const TH_API = 'https://graph.threads.net/v1.0';

export type MetaTokenKind = 'ig_login' | 'facebook' | 'threads';

export function igTokenKind(token: string): 'ig_login' | 'facebook' {
  return /^IG/i.test(token.trim()) ? 'ig_login' : 'facebook';
}

export function tokenKindOf(
  kind: 'instagram' | 'threads',
  token: string,
): MetaTokenKind {
  return kind === 'threads' ? 'threads' : igTokenKind(token);
}

/** 60일 토큰을 새 60일 토큰으로 바꾸는 주소. 페이스북 토큰은 null (연장 안 함) */
export function refreshUrl(kind: MetaTokenKind, token: string): string | null {
  const t = encodeURIComponent(token);
  if (kind === 'ig_login')
    return `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${t}`;
  if (kind === 'threads')
    return `https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${t}`;
  return null;
}

/**
 * 연장할 때가 됐는지: 받은 지(또는 마지막 연장 뒤) 하루가 지났고(Meta 가 하루 안 된 토큰은 연장을 거절한다),
 * 7일 이상 지났거나 만료가 14일 안으로 다가왔으면 연장한다.
 */
export function shouldRefresh(
  o: { savedAt?: string; refreshedAt?: string; expiresAt?: string },
  now = Date.now(),
): boolean {
  const since = Date.parse(o.refreshedAt ?? o.savedAt ?? '');
  if (Number.isFinite(since) && now - since < 86_400_000) return false;
  if (!Number.isFinite(since)) return true;
  const exp = Date.parse(o.expiresAt ?? '');
  if (Number.isFinite(exp) && exp - now < 14 * 86_400_000) return true;
  return now - since >= 7 * 86_400_000;
}

/** 같은 인스타 계정이 여러 토큰에서 보이면 매장 토큰을 본사 토큰보다 먼저 쓴다 */
export function scopeOrder(a: string, b: string): number {
  if (a === b) return 0;
  if (a === 'hq') return 1;
  if (b === 'hq') return -1;
  return a < b ? -1 : 1;
}

/** 인스타 위치 태그에 쓸 장소(주소가 있는 페이스북 페이지) */
export interface IgPlace {
  id: string;
  name: string | null;
}

/** 계정에 저장하는 위치 설정: 직접 고른 장소, 또는 안 붙임(off). 없으면 연결된 페이지 주소를 자동으로 쓴다 */
export interface IgLocationSetting {
  place?: IgPlace | null;
  off?: boolean;
}

/**
 * 페이스북 페이지 주소 · ID 를 읽는다.
 * 숫자 ID, facebook.com/<이름>, facebook.com/profile.php?id=<숫자>, facebook.com/<이름>-<숫자> 를 받는다.
 */
export function pageRef(input: string): { id?: string; name?: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (/^\d{5,}$/.test(s)) return { id: s };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!/(^|\.)(facebook|fb)\.com$/i.test(u.hostname)) return null;
  const q = u.searchParams.get('id');
  if (q && /^\d+$/.test(q)) return { id: q };
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] === 'pages') {
    const n = parts.find((p) => /^\d{5,}$/.test(p));
    if (n) return { id: n };
  }
  const p = parts[0];
  if (!p || /^(profile\.php|pages|groups|events|watch|share)$/i.test(p))
    return null;
  const tail = p.match(/-(\d{5,})$/);
  if (tail) return { id: tail[1] };
  return /^\d{5,}$/.test(p) ? { id: p } : { name: p };
}

/** 페이지 location 에 주소나 좌표가 있어야 인스타 위치로 쓸 수 있다 */
export function hasPlace(
  loc?: {
    street?: string;
    city?: string;
    latitude?: number;
  } | null,
): boolean {
  return !!loc && (!!loc.street || !!loc.city || loc.latitude != null);
}

/** 올릴 때 쓸 장소: 꺼 두었으면 없음, 직접 고른 것, 아니면 연결된 페이지 주소 */
export function placeFor(
  setting: IgLocationSetting | null | undefined,
  auto: IgPlace | null | undefined,
): IgPlace | null {
  if (setting?.off) return null;
  return setting?.place ?? auto ?? null;
}
