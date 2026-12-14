import { consentStat, validBirth, validSignature } from './notice-rules';

describe('notice rules', () => {
  it('판촉 70% · 광고 50% 기준', () => {
    expect(consentStat('PROMO', 7, 5)).toMatchObject({ ok: true, short: 0 });
    expect(consentStat('PROMO', 7, 4)).toMatchObject({ ok: false, short: 1 });
    expect(consentStat('AD', 7, 4)).toMatchObject({ ok: true });
    expect(consentStat('AD', 7, 3)).toMatchObject({ ok: false, short: 1 });
    expect(consentStat('ACCOUNT', 7, 0).need).toBeNull();
  });

  it('생년월일', () => {
    expect(validBirth('1980-05-17')).toBe(true);
    expect(validBirth('1980-02-30')).toBe(false);
    expect(validBirth('80-05-17')).toBe(false);
  });

  it('서명 이미지', () => {
    expect(validSignature('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(validSignature('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(validSignature('javascript:alert(1)')).toBe(false);
  });
});
