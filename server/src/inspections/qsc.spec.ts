import { cleanScores, parsePhoto, qscScore, QSC_ITEMS } from './qsc';

describe('QSC', () => {
  it('22개 항목', () => {
    expect(QSC_ITEMS.size).toBe(22);
  });

  it('점수 = 합계 ÷ (항목 수 × 2)', () => {
    expect(qscScore({ q1: 2, q2: 1, s1: 0 })).toBe(50);
    expect(qscScore({ q1: 2, q2: 1, s1: 0 }, 'Q')).toBe(75);
    expect(qscScore({})).toBeNull();
  });

  it('모르는 항목 · 잘못된 값은 버린다', () => {
    expect(cleanScores({ q1: 2, zz: 2, q2: 3, q3: '1', c1: 0 })).toEqual({
      q1: 2,
      c1: 0,
    });
  });

  it('사진은 이미지 data URL 만', () => {
    expect(parsePhoto('data:image/jpeg;base64,/9j/4AAQ')?.mime).toBe(
      'image/jpeg',
    );
    expect(parsePhoto('data:text/html;base64,PGI+')).toBeNull();
  });
});
