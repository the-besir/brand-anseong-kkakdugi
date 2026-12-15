import { fromRange, toRange } from './cal-time';

describe('일정 시각', () => {
  it('종일 일정은 끝을 다음날 0시(KST)로 둔다', () => {
    const r = toRange(true, '2026-12-24', '2026-12-25');
    expect(r.startAt.toISOString()).toBe('2026-12-23T15:00:00.000Z');
    expect(r.endAt.toISOString()).toBe('2026-12-25T15:00:00.000Z');
    expect(fromRange(true, r.startAt, r.endAt)).toEqual({
      start: '2026-12-24',
      end: '2026-12-25',
    });
  });
  it('시간 일정은 한국 시간 그대로 왕복', () => {
    const r = toRange(false, '2026-12-31T23:30', '2027-01-01T00:30');
    expect(r.startAt.toISOString()).toBe('2026-12-31T14:30:00.000Z');
    expect(fromRange(false, r.startAt, r.endAt)).toEqual({
      start: '2026-12-31T23:30',
      end: '2027-01-01T00:30',
    });
  });
  it('끝이 시작보다 빠르면 거절', () => {
    expect(() => toRange(true, '2026-12-24', '2026-12-23')).toThrow();
    expect(() =>
      toRange(false, '2026-12-24T10:00', '2026-12-24T09:00'),
    ).toThrow();
  });
  it('형식이 틀리면 거절', () => {
    expect(() => toRange(false, '2026-12-24', '2026-12-24')).toThrow();
  });
});
