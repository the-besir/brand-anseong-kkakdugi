import { matchPagesToStores, shortStoreName } from './connections.service';

describe('매장 링크 자동 채우기 짝짓기', () => {
  const stores = [
    { id: 'm', name: '마곡점' },
    { id: 'g', name: '경기광주점' },
    { id: 'd', name: '동탄점' },
    { id: 't', name: '테스트점(시험용)' },
  ];
  it('짧은 이름', () => {
    expect(shortStoreName('테스트점(시험용)')).toBe('테스트');
    expect(shortStoreName('경기광주점')).toBe('경기광주');
  });
  it('페이지 이름에 매장 이름이 있으면 짝짓는다', () => {
    expect(
      matchPagesToStores(
        [
          { handle: 'ggagdugi.magok', label: '안성깍두기 마곡점 ' },
          { handle: 'ggagdugi.gwangju', label: '안성깍두기 경기 광주점' },
          { handle: 'x', label: '아무 페이지' },
        ],
        stores,
      ),
    ).toEqual([
      { storeId: 'm', handle: 'ggagdugi.magok' },
      { storeId: 'g', handle: 'ggagdugi.gwangju' },
    ]);
  });
  it('한 매장에 계정 둘이 맞으면 건드리지 않는다', () => {
    expect(
      matchPagesToStores(
        [
          { handle: 'a', label: '동탄점' },
          { handle: 'b', label: '안성깍두기 동탄' },
        ],
        stores,
      ),
    ).toEqual([]);
  });
});
