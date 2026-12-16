import {
  igTokenKind,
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
