import { describeCron, kstParts, latestSlot, matches, parseCron } from './cron';

const kst = (s: string) => new Date(`${s}:00+09:00`);

describe('cron', () => {
  it('목록 · 범위 · 간격', () => {
    const c = parseCron('*/20 8-23 * * *');
    expect(matches(c, kstParts(kst('2026-12-15T08:40')))).toBe(true);
    expect(matches(c, kstParts(kst('2026-12-15T08:41')))).toBe(false);
    expect(matches(c, kstParts(kst('2026-12-15T07:40')))).toBe(false);
    const d = parseCron('0 6,9 * * *');
    expect(matches(d, kstParts(kst('2026-12-15T09:00')))).toBe(true);
  });
  it('요일 (0=일)', () => {
    const c = parseCron('0 10 * * 1');
    expect(matches(c, kstParts(kst('2026-12-14T10:00')))).toBe(true); // 월
    expect(matches(c, kstParts(kst('2026-12-15T10:00')))).toBe(false);
  });
  it('잘못된 식은 거절', () => {
    expect(() => parseCron('0 6 * *')).toThrow();
    expect(() => parseCron('61 * * * *')).toThrow();
    expect(() => parseCron('*/0 * * * *')).toThrow();
  });
  it('놓친 실행 따라잡기: 가장 최근 예정 시각', () => {
    const c = parseCron('0 6 * * *');
    expect(latestSlot(c, kst('2026-12-15T06:12'))?.slot).toBe(
      '2026-12-15T06:00',
    );
    expect(latestSlot(c, kst('2026-12-15T06:45'))).toBeNull();
  });
  it('설명', () => {
    expect(describeCron('0 6,9 * * *')).toBe('매일 06:00 · 09:00');
    expect(describeCron('*/20 8-23 * * *')).toBe('매일 8-23시 20분마다');
  });
});
