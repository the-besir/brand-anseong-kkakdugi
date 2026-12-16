import {
  apnsPayload,
  clip,
  deadToken,
  fcmMessage,
  readJson,
  readPem,
} from './push-rules';

describe('clip', () => {
  it('긴 제목 · 본문은 줄이고, 바깥 주소 link 는 버린다', () => {
    const c = clip({
      title: 'a'.repeat(100),
      body: 'b'.repeat(300),
      link: 'https://x.com',
    });
    expect(c.title).toHaveLength(80);
    expect(c.body).toHaveLength(200);
    expect(c.link).toBe('');
    expect(clip({ title: 't', link: '/orders/1' }).link).toBe('/orders/1');
  });
});

describe('payload', () => {
  it('APNs: 본문이 없으면 제목만', () => {
    expect(apnsPayload({ title: '발주' }).aps.alert).toEqual({ title: '발주' });
    expect(
      apnsPayload({ title: '발주', body: '새 발주', link: '/o' }),
    ).toMatchObject({ aps: { sound: 'default' }, link: '/o' });
  });
  it('FCM: 데이터 메시지 · 높은 우선순위', () => {
    const m = fcmMessage('tok', { title: 'T', body: 'B' });
    expect(m.message).toEqual({
      token: 'tok',
      data: { title: 'T', body: 'B', link: '' },
      android: { priority: 'high' },
    });
  });
});

describe('deadToken', () => {
  it('iOS 410 · BadDeviceToken 은 지운다', () => {
    expect(deadToken('ios', 410, 'Unregistered')).toBe(true);
    expect(deadToken('ios', 400, 'BadDeviceToken')).toBe(true);
    expect(deadToken('ios', 429, 'TooManyRequests')).toBe(false);
  });
  it('Android UNREGISTERED 는 지운다', () => {
    expect(deadToken('android', 404, 'NOT_FOUND')).toBe(true);
    expect(deadToken('android', 400, 'UNREGISTERED')).toBe(true);
    expect(deadToken('android', 503, 'UNAVAILABLE')).toBe(false);
  });
});

describe('환경변수 읽기', () => {
  const pem = '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----';
  it('PEM: \\n 문자열 · base64 모두', () => {
    expect(readPem(pem.replace(/\n/g, '\\n'))).toBe(pem);
    expect(readPem(Buffer.from(pem).toString('base64'))).toBe(pem);
    expect(readPem('')).toBeNull();
  });
  it('JSON: 그대로 · base64 모두', () => {
    expect(readJson<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(
      readJson<{ a: number }>(Buffer.from('{"a":2}').toString('base64')),
    ).toEqual({ a: 2 });
    expect(readJson('nope')).toBeNull();
  });
});
