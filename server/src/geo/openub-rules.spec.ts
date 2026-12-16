import {
  assemble,
  fromCollector,
  brandWord,
  buildings,
  isAddrQuery,
  obCover,
  s2Token,
} from './openub-rules';

describe('openub-rules', () => {
  it('S2 레벨 13 토큰이 기존 본사앱(OB_S2)과 같다', () => {
    expect(s2Token(37.5596, 126.8255, 13)).toBe('357c9c64'); // 마곡나루
    expect(s2Token(37.0079, 127.1958, 13)).toBe('357b36bc'); // 안성 공도
    expect(s2Token(36.6424, 127.489, 13)).toBe('356527c4'); // 청주
    expect(s2Token(37.5665, 126.978, 13)).toBe('357ca2ec'); // 서울시청
  });

  it('반경을 덮는 셀은 중복 없이 몇 개로 나온다', () => {
    const t = obCover(37.5596, 126.8255, 160);
    expect(t.length).toBeGreaterThan(0);
    expect(t.length).toBeLessThanOrEqual(25);
    expect(new Set(t).size).toBe(t.length);
    expect(t).toContain('357c9c64');
  });

  it('주소인지 매장 이름인지 가려 브랜드 낱말을 뽑는다', () => {
    expect(isAddrQuery('강서구 공항대로 206')).toBe(true);
    expect(brandWord('강서구 공항대로 206')).toEqual([]);
    expect(brandWord('송쭈집 마곡나루점')).toEqual(['송쭈집']);
    expect(brandWord('안성깍두기 진사점')).toEqual(['안성깍두기']);
    expect(brandWord('A')).toEqual([]);
  });

  it('건물을 가까운 순으로 매출 · 매장 수와 묶고, 결과를 정리한다', () => {
    const lat = 37.5596,
      lng = 126.8255;
    const B = buildings(
      lat,
      lng,
      {
        a: { ROAD_ADDR: '공항대로 206', bd_nms: ['A빌딩'], center: [lng, lat] },
        b: { ADDR: '마곡동 1', center: [lng + 0.001, lat] }, // 약 88m
        c: { ADDR: '마곡동 2', center: [lng + 0.01, lat] }, // 약 880m
        x: { ADDR: '좌표 없음' } as never,
      },
      {
        cell1: { a: { sales: 12000, count: 9 }, b: { sales: 30000, count: 4 } },
        cell2: null,
      },
    );
    expect(B.map((b) => b.k)).toEqual(['a', 'b', 'c']);
    expect(B[0]).toMatchObject({
      addr: '공항대로 206',
      nm: 'A빌딩',
      d: 0,
      sales: 12000,
      count: 9,
    });
    expect(B[2].sales).toBeNull();

    const r = assemble(
      {
        q: '송쭈집 마곡나루점',
        place: '서울 강서구 공항대로 206',
        isPlace: true,
        alts: [],
        lat,
        lng,
      },
      B,
      {
        monthSales: 15000,
        stores: [
          {
            storeNm: '송쭈집 마곡나루점',
            category: { mi: '한식', sl: '쭈꾸미' },
          },
          { storeNm: '카페', category: { mi: '카페', sl: '커피' } },
          { storeNm: '분식', category: { mi: '한식', sl: '분식' } },
        ],
        data: {
          weekday: [1, 1, 1, 1, 1, 3, 2],
          wdwe: [5, 5],
          gender: { f: [3, 3], m: [2, 2] },
        },
      },
      new Date('2026-12-16T00:00:00Z'),
    );
    expect(r.monthSales).toBe(15000);
    expect(r.hidden).toBe(false);
    expect(r.main.count).toBe(3);
    expect(r.hit).toEqual([{ nm: '송쭈집 마곡나루점', sl: '쭈꾸미' }]);
    expect(r.cats).toEqual([
      ['한식', 2],
      ['카페', 1],
    ]);
    expect(r.near.map((b) => b.k)).toEqual(['b']); // 160m 밖 c 는 빠짐
    expect(r.pattern).toMatchObject({
      weekdayPct: 50,
      femalePct: 60,
      malePct: 40,
    });
    expect(r.rough).toBe(false);
  });

  it('매장 1개 건물은 비공개, 동네 단위 주소는 rough', () => {
    const B = buildings(
      37,
      127,
      { a: { ADDR: '어딘가', center: [127, 37] } },
      {},
    );
    const r = assemble(
      {
        q: '안성시 공도읍',
        place: '경기 안성시 공도읍',
        isPlace: false,
        alts: [],
        lat: 37,
        lng: 127,
      },
      B,
      { stores: [{ storeNm: '한 곳' }] },
    );
    expect(r.hidden).toBe(true);
    expect(r.monthSales).toBeNull();
    expect(r.rough).toBe(true);
    expect(r.pattern).toBeNull();
  });
});

describe('fromCollector', () => {
  const p = {
    q: '강서구 공항대로 206',
    place: '서울 강서구 공항대로 206',
    isPlace: false,
    alts: [],
    lat: 37.5596,
    lng: 126.8255,
    toks: ['357c9c64'],
    cat: 'A0',
  };
  it('수집기 원본을 화면 결과로', () => {
    const r = fromCollector(p, {
      bd: { a: { ROAD_ADDR: '공항대로 206', center: [126.8255, 37.5596] } },
      gp: { c: { a: { sales: 9000, count: 2 } } },
      det: { monthSales: 9000, stores: [{ storeNm: 'x' }, { storeNm: 'y' }] },
    });
    expect('none' in r).toBe(false);
    expect(r).toMatchObject({ monthSales: 9000, isAddr: true, hidden: false });
  });
  it('건물이 없으면 none', () => {
    expect(fromCollector(p, { bd: {}, gp: {} })).toEqual({
      none: '이 위치에는 오픈업 건물 정보가 없어요.',
    });
  });
});
