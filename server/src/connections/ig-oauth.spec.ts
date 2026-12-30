import {
  cleanCode,
  igAuthUrl,
  igRedirectUri,
  makeState,
  readState,
  thAuthUrl,
} from './ig-oauth';

describe('인스타 로그인 OAuth', () => {
  const sec = 'test-secret';
  it('state 에 담은 매장을 돌려준다', () => {
    const st = makeState(sec, 'u1', 'store-1');
    expect(readState(sec, st, 'u1')).toEqual({
      scope: 'store-1',
      kind: 'instagram',
    });
    const th = makeState(sec, 'u1', 'hq', Date.now(), 'threads');
    expect(readState(sec, th, 'u1')).toEqual({ scope: 'hq', kind: 'threads' });
  });
  it('다른 사람 · 위조 · 만료 state 는 거절', () => {
    const st = makeState(sec, 'u1', 'store-1');
    expect(() => readState(sec, st, 'u2')).toThrow('계정이 달라요');
    expect(() => readState('other', st, 'u1')).toThrow('올바르지 않아요');
    expect(() => readState(sec, 'x.y', 'u1')).toThrow('올바르지 않아요');
    const old = makeState(sec, 'u1', 's', Date.now() - 11 * 60_000);
    expect(() => readState(sec, old, 'u1')).toThrow('시간이 지났어요');
  });
  it('주소 · code 정리', () => {
    expect(igRedirectUri('https://hq.example.com/')).toBe(
      'https://hq.example.com/mkt/ig-oauth',
    );
    const u = new URL(igAuthUrl('123', 'https://a/mkt/ig-oauth', 'st'));
    expect(u.searchParams.get('client_id')).toBe('123');
    expect(u.searchParams.get('scope')).toContain(
      'instagram_business_content_publish',
    );
    expect(cleanCode('abc#_')).toBe('abc');
    expect(igRedirectUri('https://a', 'threads')).toBe(
      'https://a/mkt/th-oauth',
    );
    const t = new URL(thAuthUrl('9', 'https://a/mkt/th-oauth', 'st'));
    expect(t.host).toBe('threads.net');
    expect(t.searchParams.get('scope')).toContain('threads_content_publish');
  });
});
