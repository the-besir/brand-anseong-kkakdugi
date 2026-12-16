import { isOurs, nearFromOpenub, shareOf } from './comp-rules';

describe('comp-rules', () => {
  it('우리 브랜드 이름은 띄어쓰기 · 뚜/두 상관없이 알아본다', () => {
    expect(isOurs('안성깍두기 진사점')).toBe(true);
    expect(isOurs('안성 깍뚜기')).toBe(true);
    expect(isOurs('진돗가비불쭈꾸미')).toBe(false);
  });

  it('오픈업 건물 결과를 경쟁점 목록으로: 우리 매장 · 반경 밖은 빼고 직접 경쟁 먼저, 가까운 순', () => {
    const lat = 37.0,
      lng = 127.0;
    const r = nearFromOpenub(lat, lng, 800, [
      {
        k: 'a',
        nm: 'A빌딩',
        addr: '공도로 1',
        center: [127.001, 37.0], // 약 89m
        ms: 12000,
        n: 9,
        st: [
          ['낙지마당', '한식'],
          ['안성깍두기 공도점', '쭈꾸미 전문점'],
        ],
      },
      {
        k: 'b',
        addr: '공도로 2',
        center: [127.003, 37.0], // 약 266m
        st: [['쭈꾸미도사 공도점', '쭈꾸미 전문점']],
      },
      {
        k: 'c',
        center: [127.02, 37.0], // 약 1.8km
        st: [['오징어나라', '한식']],
      },
      { k: 'x' } as never,
    ]);
    expect(r.map((x) => x.name)).toEqual(['쭈꾸미도사 공도점', '낙지마당']);
    expect(r[0]).toMatchObject({
      direct: true,
      building: '공도로 2',
      buildingSales: null,
    });
    expect(r[1]).toMatchObject({
      direct: false,
      building: 'A빌딩',
      buildingSales: 12000,
      buildingStores: 9,
      category: '한식',
    });
    expect(r[1].distance).toBeGreaterThan(80);
    expect(r[1].url).toContain('map.naver.com');
  });

  it('주꾸미 · 쭈삼 표기도 직접 경쟁으로 본다', () => {
    const one = (nm: string) =>
      nearFromOpenub(37, 127, 800, [
        { k: 'a', center: [127, 37], st: [[nm, '']] },
      ])[0].direct;
    expect(one('주 꾸미 한상')).toBe(true);
    expect(one('쭈삼집')).toBe(true);
    expect(one('문어세상')).toBe(false);
  });

  it('배달 비중', () => {
    expect(shareOf(250, 1000)).toBe(25);
    expect(shareOf(1, 3)).toBe(33.3);
    expect(shareOf(5, 0)).toBeNull();
  });
});
