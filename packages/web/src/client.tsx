'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * 브라우저에서 server API 를 부른다(같은 주소의 /api/* 중계를 거친다).
 * 실패하면 서버가 준 한국어 메시지로 ApiError 를 던지고, 로그인이 풀렸으면 로그인 화면으로 보낸다.
 */
export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const r = await fetch(`/api/${path.replace(/^\//, '')}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: init.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
  });
  if (r.status === 401 && !path.startsWith('session/') && typeof window !== 'undefined') {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  }
  if (!r.ok) {
    // 서버 메시지가 없으면(중계 시간 초과 · 배포 중 등) 상태 코드라도 보여 준다
    let msg = `요청을 처리하지 못했어요. (${r.status})`;
    try {
      const j = (await r.json()) as { message?: string | string[] };
      if (j.message) msg = Array.isArray(j.message) ? j.message[0] : j.message;
    } catch {}
    throw new ApiError(msg, r.status);
  }
  // 돌려줄 값이 없는 요청은 201 · 200 이어도 본문이 비어 있다(서명 · 확인 · 취소 등)
  const text = await r.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export interface Me {
  user: {
    id: string;
    kind: 'OPERATOR' | 'HQ' | 'OWNER';
    name: string;
    email: string | null;
    /** 점주 로그인 아이디 */
    username: string | null;
    hqRole: 'ADMIN' | 'STAFF' | null;
    canApprove: boolean;
    /** 대표와 같은 전체 권한 (권한을 아직 나누지 않았으면 모든 본사 계정) */
    full?: boolean;
  };
  access: Record<string, 'NONE' | 'READ' | 'WRITE'>;
  stores: { id: string; code: string; name: string }[];
}

const MeContext = createContext<{ me: Me | null; reload: () => void }>({
  me: null,
  reload: () => {},
});

/** 로그인 사용자 정보를 한 번 불러와 화면 전체에 나눠 준다 */
export function MeProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const reload = useCallback(() => {
    api<Me>('auth/me')
      .then(setMe)
      .catch(() => setMe(null));
  }, []);
  useEffect(reload, [reload]);
  usePushDevice(!!me);
  return <MeContext.Provider value={{ me, reload }}>{children}</MeContext.Provider>;
}

/** 앱(본사 · 점주)이 넘겨주는 푸시 기기 토큰. app-bridge/bridge.js 가 window.__kkPushLast 에 두고 'kk-push' 이벤트를 보낸다 */
interface PushToken {
  platform: 'ios' | 'android';
  token: string;
  app: 'hq' | 'owner';
  sandbox?: boolean;
}
const PUSH_KEY = 'kk.push.token';

/**
 * 앱 안에서 로그인돼 있으면 알림 권한을 묻고(처음 한 번, 앱이 묻는다) 받은 기기 토큰을 서버에 등록한다.
 * 브라우저에서는 아무것도 하지 않는다.
 */
function usePushDevice(loggedIn: boolean) {
  useEffect(() => {
    if (!loggedIn || typeof window === 'undefined') return;
    const w = window as unknown as { kkPush?: () => void; __kkPushLast?: PushToken };
    if (!w.kkPush) return;
    const send = (t: PushToken | undefined) => {
      if (!t?.token) return;
      api('push/devices', { method: 'PUT', body: t })
        .then(() => localStorage.setItem(PUSH_KEY, t.token))
        .catch(() => undefined);
    };
    const on = (e: Event) => send((e as CustomEvent<PushToken>).detail);
    window.addEventListener('kk-push', on);
    send(w.__kkPushLast);
    w.kkPush();
    return () => window.removeEventListener('kk-push', on);
  }, [loggedIn]);
}

export const useMe = () => useContext(MeContext);

/** 본사 · 점주 앱 안인지 (앱이 User-Agent 끝에 'AnseongKkakdugi/hq iOS/1.0.0' 처럼 붙인다) */
export const inApp = () => typeof navigator !== 'undefined' && /AnseongKkakdugi\//.test(navigator.userAgent);

/** 이 계정의 휴대폰으로 시험 알림을 보내고 결과 문장을 돌려준다 (프로필 메뉴 '알림 시험') */
export async function testPush(): Promise<string> {
  // 푸시는 iOS 빌드 7 · Android 버전 6 부터 (bridge.js 가 window.kkPush 를 넣는다)
  if (!(window as unknown as { kkPush?: unknown }).kkPush)
    return '이 앱 버전은 푸시 알림이 없어요. TestFlight · Play 테스트에서 최신 버전으로 업데이트해 주세요.';
  try {
    const r = await api<{ ios: boolean; android: boolean; devices: number }>('push/test', { method: 'POST' });
    if (!r.devices) {
      // 알림 권한이 없으면 앱이 묻거나(처음) 휴대폰 설정의 알림 화면을 연다 (설정 › 휴대폰 권한과 같은 길)
      const w = window as unknown as { kkPerm?: (a: string, n?: string) => void };
      if (w.kkPerm) {
        w.kkPerm('request', 'notify');
        return '이 휴대폰이 아직 알림에 등록되지 않았어요. 알림을 허용한 뒤 다시 시험해 주세요.';
      }
      return '이 계정에 등록된 휴대폰이 없어요. 휴대폰 설정에서 이 앱의 알림을 허용했는지 확인한 뒤 앱을 다시 열어 주세요.';
    }
    if (!r.ios && !r.android) return '서버에 푸시 키가 아직 없어요.';
    return `시험 알림을 보냈어요 (휴대폰 ${r.devices}대). 몇 초 안에 오지 않으면 알려 주세요.`;
  } catch (e) {
    return (e as Error).message;
  }
}

export async function logout() {
  // 이 기기로는 더 알림을 보내지 않게 (다음 사람이 로그인하면 그 사람에게 다시 붙는다)
  const token = typeof window === 'undefined' ? null : localStorage.getItem(PUSH_KEY);
  if (token) {
    await api('push/devices/remove', { method: 'POST', body: { token } }).catch(() => undefined);
    localStorage.removeItem(PUSH_KEY);
  }
  await api('session/logout', { method: 'POST' }).catch(() => undefined);
  window.location.href = '/login';
}
