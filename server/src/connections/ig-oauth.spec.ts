import {
  cleanCode,
  igAuthUrl,
  makeInvite,
  makeState,
  oauthCallback,
  readInvite,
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

describe('사장님 공유 링크', () => {
  const inv = { uid: 'u1', ukind: 'hq', scope: 's1' };
  it('만든 링크를 읽으면 매장 · 만든 사람이 나온다', () => {
    const t = makeInvite('sec', inv, 1000);
    expect(readInvite('sec', t, 2000)).toMatchObject(inv);
  });
  it('7일이 지나면 거절', () => {
    const t = makeInvite('sec', inv, 0);
    expect(() => readInvite('sec', t, 8 * 86_400_000)).toThrow('기간');
  });
  it('서명이 틀리면 거절 (로그인 state 로는 못 연다)', () => {
    const t = makeInvite('sec', inv);
    expect(() => readInvite('other', t)).toThrow('올바르지');
    const st = makeState('sec', { ...inv, kind: 'instagram', redirect: 'x' });
    expect(() => readInvite('sec', st)).toThrow('올바르지');
  });
  it('로그인 state 에 링크 토큰이 실려 돌아온다', () => {
    const st = makeState('sec', {
      ...inv,
      kind: 'threads',
      redirect: 'https://api.x/cb',
      invite: 'tok',
    });
    expect(readState('sec', st).invite).toBe('tok');
  });
});
