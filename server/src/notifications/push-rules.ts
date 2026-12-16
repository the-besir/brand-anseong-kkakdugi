/**
 * 푸시 알림 규칙 (순수 함수, push-rules.spec.ts).
 * 앱 두 개(본사 hq · 점주 owner, 2026-12-15 결정)마다 iOS 번들 ID 가 달라 APNs 주제(topic)가 다르다.
 * 알림을 누르면 앱이 link 주소를 연다.
 */
export type PushApp = 'hq' | 'owner';

export const IOS_BUNDLE: Record<PushApp, string> = {
  hq: 'kr.spectrify.anseongkkakdugi.hq',
  owner: 'kr.spectrify.anseongkkakdugi.owner',
};

export interface PushMessage {
  title: string;
  body?: string;
  link?: string;
}

/** 잠금 화면에 보일 만큼만: 제목 80자, 본문 200자 */
export function clip(n: PushMessage): Required<PushMessage> {
  const cut = (s: string, k: number) =>
    s.length > k ? `${s.slice(0, k - 1)}…` : s;
  return {
    title: cut(n.title.trim(), 80),
    body: cut((n.body ?? '').trim(), 200),
    link: (n.link ?? '').startsWith('/') ? n.link! : '',
  };
}

export function apnsPayload(n: PushMessage) {
  const c = clip(n);
  return {
    aps: {
      alert: c.body ? { title: c.title, body: c.body } : { title: c.title },
      sound: 'default',
    },
    link: c.link,
  };
}

/** 안드로이드는 데이터 메시지로 보내고 앱이 알림을 직접 그린다 (앱이 켜져 있을 때도 같은 모양으로) */
export function fcmMessage(token: string, n: PushMessage) {
  const c = clip(n);
  return {
    message: {
      token,
      data: { title: c.title, body: c.body, link: c.link },
      android: { priority: 'high' as const },
    },
  };
}

/** 더 이상 쓸 수 없는 기기 토큰인지 (지우고 다시 보내지 않는다) */
export function deadToken(
  platform: 'ios' | 'android',
  status: number,
  reason: string,
): boolean {
  if (platform === 'ios')
    return (
      status === 410 ||
      (status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(reason))
    );
  return (
    status === 404 ||
    /UNREGISTERED|registration-token-not-registered/i.test(reason) ||
    (status === 400 && /INVALID_ARGUMENT/.test(reason) && /token/i.test(reason))
  );
}

/** 환경변수의 PEM 키: 줄바꿈을 \n 으로 넣었거나 base64 로 넣었어도 읽는다 */
export function readPem(v: string | undefined): string | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  if (s.includes('BEGIN')) return s.replace(/\\n/g, '\n');
  try {
    const d = Buffer.from(s, 'base64').toString('utf8');
    return d.includes('BEGIN') ? d : null;
  } catch {
    return null;
  }
}

/** 환경변수의 JSON: 그대로 넣었거나 base64 로 넣었어도 읽는다 */
export function readJson<T>(v: string | undefined): T | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  for (const t of [s, Buffer.from(s, 'base64').toString('utf8')]) {
    try {
      return JSON.parse(t) as T;
    } catch {
      /* 다음 */
    }
  }
  return null;
}
