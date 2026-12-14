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

describe('키움 상품 이름 규칙 (기존 시트 값과 같아야 한다)', () => {
  it('진사리점 2026-12-11: (정) 은 점심, (배) · (배달) 은 배달', () => {
    const r = splitChannels({ total: 607000, takeout: 0, delivery: 0 }, [
      p('쭈꾸미삼겹(정)(200g+50g)', 48000),
      p('(배)쭈꾸미철판2인', 64000),
      p('(배)쭈꾸미우삼겹2인분', 37000),
      p('(배)쭈꾸미삼겹살2인분', 37000),
      p('(배)우삼겹(150g)', 9000),
      p('볶음밥(배달)', 5834),
      p('마요네즈 추가(배달)', 500),
      p('철판쭈꾸미(300g)', 405666),
    ]);
    expect(r).toEqual({
      lunch: 48000,
      takeout: 0,
      delivery: 153334,
      hall: 405666,
    });
  });
  it('경기광주점 2026-12-11: [점심] · (포) · [배달]', () => {
    const r = splitChannels({ total: 1821000, takeout: 0, delivery: 0 }, [
      p('[점심]200 쭈꾸미', 40000),
      p('[점심]250 쭈삼겹', 24000),
      p('우동사리(포)', 7500),
      p('깍두기볶음밥(포)', 3000),
      p('주먹밥(포)', 6000),
      p('깻잎추가(포)', 3000),
      p('쌈무추가(포)', 1000),
      p('눈꽃치즈사리(포)', 2500),
      p('공기밥(포)', 2000),
      p('쿨피스[배달]', 4000),
    ]);
    expect(r).toEqual({
      lunch: 64000,
      takeout: 25000,
      delivery: 4000,
      hall: 1728000,
    });
  });
  it('구리갈매점 2026-12-11: (런) · 정식 은 점심', () => {
    const r = splitChannels({ total: 440500, takeout: 0, delivery: 0 }, [
      p('(런)쭈꾸미정식(200g)', 66000),
      p('(런)볶음밥재료', 6000),
    ]);
    expect(r.lunch).toBe(72000);
  });
});
