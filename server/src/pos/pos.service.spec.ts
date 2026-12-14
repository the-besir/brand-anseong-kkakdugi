import { splitChannels } from './pos.service';

const p = (name: string, amount: number) => ({
  date: '',
  group: '',
  name,
  qty: 1,
  amount,
});

describe('홀 · 점심 · 포장 · 배달 나누기 (기존 시트 값과 같아야 한다)', () => {
  it('본점 2026-12-11', () => {
    const r = splitChannels({ total: 1525500, takeout: 0, delivery: 0 }, [
      p('점심특선', 288000),
      p('쭈꾸미 철판', 734426),
      p('쭈꾸미포장(비조리)', 63000),
    ]);
    expect(r).toEqual({
      lunch: 288000,
      takeout: 63000,
      delivery: 0,
      hall: 1174500,
    });
  });
  it('본점 2026-12-10', () => {
    const r = splitChannels({ total: 640500, takeout: 0, delivery: 0 }, [
      p('점심특선', 108000),
      p('쭈꾸미포장(비조리)', 72000),
    ]);
    expect(r.hall).toBe(460500);
  });
  it('POS 포장 · 배달 채널 금액이 있으면 쓴다', () => {
    const r = splitChannels(
      { total: 100000, takeout: 30000, delivery: 20000 },
      [p('쭈꾸미포장(비조리)', 9000)],
    );
    expect(r).toEqual({
      lunch: 0,
      takeout: 30000,
      delivery: 20000,
      hall: 50000,
    });
  });
});
