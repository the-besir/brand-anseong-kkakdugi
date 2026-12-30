import {
  cleanCode,
  igAuthUrl,
  makeState,
  oauthCallback,
  readState,
  thAuthUrl,
  type OauthState,
} from './ig-oauth';

describe('인스타 · 스레드 로그인 OAuth', () => {
  const sec = 'test-secret';
  const st: OauthState = {
    uid: 'u1',
    ukind: 'HQ',
    scope: 'store-1',
    kind: 'instagram',
    redirect: 'https://api.example.com/api/v1/meta-oauth/ig/callback',
  };
  it('state 에 담은 것을 그대로 돌려준다', () => {
    expect(readState(sec, makeState(sec, st))).toEqual(st);
    const th = { ...st, scope: 'hq', kind: 'threads' as const };
    expect(readState(sec, makeState(sec, th))).toEqual(th);
  });
  it('위조 · 만료 state 는 거절', () => {
    const s1 = makeState(sec, st);
    expect(() => readState('other', s1)).toThrow('올바르지 않아요');
    expect(() => readState(sec, 'x.y')).toThrow('올바르지 않아요');
    const old = makeState(sec, st, Date.now() - 11 * 60_000);
    expect(() => readState(sec, old)).toThrow('시간이 지났어요');
  });
  it('주소 · code 정리', () => {
    expect(oauthCallback('https://api.example.com/', 'instagram')).toBe(
      'https://api.example.com/api/v1/meta-oauth/ig/callback',
    );
    expect(oauthCallback('https://a', 'threads')).toBe(
      'https://a/api/v1/meta-oauth/th/callback',
    );
    const u = new URL(igAuthUrl('123', 'https://a/cb', 'st'));
    expect(u.searchParams.get('client_id')).toBe('123');
    expect(u.searchParams.get('scope')).toContain(
      'instagram_business_content_publish',
    );
    const t = new URL(thAuthUrl('9', 'https://a/cb', 'st'));
    expect(t.host).toBe('www.threads.com');
    expect(t.searchParams.get('scope')).toContain('threads_content_publish');
    expect(cleanCode('abc#_')).toBe('abc');
  });
});
