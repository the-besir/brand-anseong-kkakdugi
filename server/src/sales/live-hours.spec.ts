import { liveHours } from './live-hours';

const at = (kst: string) => new Date(`${kst}+09:00`);

describe('liveHours', () => {
  it('누적값의 증가량을 한국 시각 시간대에 넣는다', () => {
    expect(
      liveHours([
        { at: at('2027-01-03T11:20:00'), total: 30_000, orders: 1 },
        { at: at('2027-01-03T11:40:00'), total: 80_000, orders: 3 },
        { at: at('2027-01-03T12:00:00'), total: 200_000, orders: 7 },
        { at: at('2027-01-03T12:20:00'), total: 200_000, orders: 7 },
      ]),
    ).toEqual([
      { hour: 11, amount: 80_000, orders: 3 },
      { hour: 12, amount: 120_000, orders: 4 },
    ]);
  });
  it('순서가 섞여도, 잠깐 줄었다 돌아와도 늘어난 만큼만', () => {
    expect(
      liveHours([
        { at: at('2027-01-03T13:10:00'), total: 150_000, orders: 5 },
        { at: at('2027-01-03T12:10:00'), total: 100_000, orders: 4 },
        { at: at('2027-01-03T12:40:00'), total: 0, orders: 0 },
      ]),
    ).toEqual([
      { hour: 12, amount: 100_000, orders: 4 },
      { hour: 13, amount: 50_000, orders: 1 },
    ]);
  });
  it('기록이 없으면 빈 목록', () => {
    expect(liveHours([])).toEqual([]);
  });
});
