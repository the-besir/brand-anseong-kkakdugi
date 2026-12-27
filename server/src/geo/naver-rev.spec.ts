import { ncpRevAddress, type NcpRevResult } from './naver-local';

const region = {
  area0: { name: 'kr' },
  area1: { name: '경기도' },
  area2: { name: '안성시' },
  area3: { name: '봉산동' },
  area4: { name: '' },
};

describe('ncpRevAddress', () => {
  it('도로명 · 지번 · 건물 이름을 만든다', () => {
    const rs: NcpRevResult[] = [
      {
        name: 'addr',
        region,
        land: { type: '1', number1: '12', number2: '3' },
      },
      {
        name: 'roadaddr',
        region,
        land: {
          name: '중앙로',
          number1: '100',
          number2: '',
          addition0: { type: 'building', value: '안성빌딩' },
        },
      },
    ];
    expect(ncpRevAddress(rs)).toEqual({
      roadAddress: '경기도 안성시 중앙로 100',
      jibunAddress: '경기도 안성시 봉산동 12-3',
      building: '안성빌딩',
    });
  });

  it('산 번지 · 도로명이 없는 곳', () => {
    const rs: NcpRevResult[] = [
      { name: 'addr', region, land: { type: '2', number1: '7' } },
    ];
    expect(ncpRevAddress(rs)).toEqual({
      roadAddress: null,
      jibunAddress: '경기도 안성시 봉산동 산 7',
      building: null,
    });
  });

  it('결과가 없으면 모두 null', () => {
    expect(ncpRevAddress([])).toEqual({
      roadAddress: null,
      jibunAddress: null,
      building: null,
    });
  });
});
