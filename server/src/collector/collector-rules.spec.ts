import {
  minutesSince,
  nextStreak,
  numbersOnly,
  STREAK_ALERT,
} from './collector-rules';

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

describe('nextStreak', () => {
  it('연달아 STREAK_ALERT 번 실패하면 한 번만 알리고, 다시 성공하면 회복을 한 번 알린다', () => {
    let cur: ReturnType<typeof nextStreak>['next'] | undefined;
    const alerts: (string | null)[] = [];
    for (let i = 0; i < STREAK_ALERT + 2; i++) {
      const r = nextStreak(cur ?? undefined, false, 'page.fill: Timeout');
      alerts.push(r.alert);
      cur = r.next;
    }
    expect(alerts.filter((a) => a === 'fail')).toHaveLength(1);
    expect(alerts[STREAK_ALERT - 1]).toBe('fail');
    expect(nextStreak(cur ?? undefined, true)).toEqual({
      next: null,
      alert: 'recover',
    });
  });
  it('알리기 전에 성공하면 조용히 0으로', () => {
    const one = nextStreak(undefined, false).next!;
    expect(nextStreak(one, true)).toEqual({ next: null, alert: null });
  });
});
