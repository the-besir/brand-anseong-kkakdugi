import { minutesSince, numbersOnly } from './collector-rules';

describe('numbersOnly', () => {
  it('숫자 · 쉼표 숫자만 남기고 못 읽은 칸은 버린다', () => {
    expect(
      numbersOnly({ a: 3, b: '1,234', c: null, d: 'x', e: -1 }, [
        'a',
        'b',
        'c',
        'd',
        'e',
        'f',
      ]),
    ).toEqual({ a: 3, b: 1234 });
  });
});

describe('minutesSince', () => {
  it('지난 분', () => {
    const now = Date.parse('2026-12-15T10:00:00Z');
    expect(minutesSince('2026-12-15T09:30:00Z', now)).toBe(30);
    expect(minutesSince(null, now)).toBeNull();
  });
});
