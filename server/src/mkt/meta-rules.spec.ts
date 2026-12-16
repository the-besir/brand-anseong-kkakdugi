import {
  hasPlace,
  igTokenKind,
  pageRef,
  placeFor,
  refreshUrl,
  scopeOrder,
  shouldRefresh,
  tokenKindOf,
} from './meta-rules';

describe('토큰 종류', () => {
  it('IGAA 는 인스타 로그인 토큰, EAA 는 페이스북 토큰', () => {
    expect(igTokenKind('IGAAabc')).toBe('ig_login');
    expect(igTokenKind(' EAAGabc')).toBe('facebook');
    expect(tokenKindOf('threads', 'THAAxx')).toBe('threads');
  });
  it('페이스북 토큰은 연장 주소가 없다', () => {
    expect(refreshUrl('facebook', 'EAA')).toBeNull();
    expect(refreshUrl('ig_login', 'IG a')).toContain(
      'ig_refresh_token&access_token=IG%20a',
    );
    expect(refreshUrl('threads', 'TH')).toContain(
      'graph.threads.net/refresh_access_token?grant_type=th_refresh_token',
    );
  });
});

describe('shouldRefresh', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');
  const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
  it('하루 안 된 토큰은 연장하지 않는다', () => {
    expect(shouldRefresh({ savedAt: ago(0.5) }, now)).toBe(false);
  });
  it('7일 지나면 연장', () => {
    expect(shouldRefresh({ savedAt: ago(8) }, now)).toBe(true);
    expect(shouldRefresh({ savedAt: ago(20), refreshedAt: ago(3) }, now)).toBe(
      false,
    );
  });
  it('만료가 14일 안이면 7일이 안 됐어도 연장', () => {
    expect(
      shouldRefresh(
        {
          refreshedAt: ago(2),
          expiresAt: new Date(now + 10 * 86_400_000).toISOString(),
        },
        now,
      ),
    ).toBe(true);
  });
  it('저장 시각을 모르면 연장', () => {
    expect(shouldRefresh({}, now)).toBe(true);
  });
});

describe('scopeOrder', () => {
  it('매장 토큰이 본사보다 먼저', () => {
    expect(['hq', 's2', 's1'].sort(scopeOrder)).toEqual(['s1', 's2', 'hq']);
  });
});

describe('pageRef', () => {
  it('숫자 ID', () =>
    expect(pageRef(' 1234567890 ')).toEqual({ id: '1234567890' }));
  it('profile.php?id=', () =>
    expect(
      pageRef('https://www.facebook.com/profile.php?id=61550000000001'),
    ).toEqual({ id: '61550000000001' }));
  it('이름 주소', () =>
    expect(pageRef('facebook.com/ggagdugi.anseong/')).toEqual({
      name: 'ggagdugi.anseong',
    }));
  it('이름-숫자', () =>
    expect(pageRef('https://m.facebook.com/안성깍두기-123456789012')).toEqual({
      id: '123456789012',
    }));
  it('pages/이름/숫자', () =>
    expect(pageRef('https://facebook.com/pages/x/123456789')).toEqual({
      id: '123456789',
    }));
  it('다른 사이트 · 빈 값', () => {
    expect(pageRef('https://instagram.com/abc')).toBeNull();
    expect(pageRef('  ')).toBeNull();
    expect(pageRef('https://facebook.com/groups/1')).toBeNull();
  });
});

describe('hasPlace', () => {
  it('주소 · 좌표가 있어야', () => {
    expect(hasPlace({ street: '서울' })).toBe(true);
    expect(hasPlace({ latitude: 0 })).toBe(true);
    expect(hasPlace({})).toBe(false);
    expect(hasPlace(null)).toBe(false);
  });
});

describe('placeFor', () => {
  const a = { id: '1', name: '자동' };
  const b = { id: '2', name: '직접' };
  it('꺼 두면 없음', () =>
    expect(placeFor({ off: true, place: b }, a)).toBeNull());
  it('직접 고른 것 먼저', () => expect(placeFor({ place: b }, a)).toEqual(b));
  it('없으면 자동', () => expect(placeFor(null, a)).toEqual(a));
  it('둘 다 없으면 없음', () => expect(placeFor({}, null)).toBeNull());
});
