import { GeoSearch } from './geo-search';
import type { GeoHit, KakaoLocal } from './kakao-local';
import {
  naverItemHit,
  naverLocalRequest,
  type NaverLocal,
} from './naver-local';
import { UpstreamException } from './upstream';

const hit = (name: string): GeoHit => ({
  name,
  address: '서울 강서구 공항대로 206',
  lat: 37.5596,
  lng: 126.8255,
  kind: 'place',
});

function make(o: {
  geocode?: GeoHit[] | Error;
  places?: GeoHit[] | Error;
  kakao?: GeoHit[] | Error;
}) {
  const fn = (v?: GeoHit[] | Error) =>
    jest.fn((_q: string) =>
      v instanceof Error ? Promise.reject(v) : Promise.resolve(v ?? []),
    );
  const naver = {
    geocodeEnabled: o.geocode !== undefined,
    searchEnabled: o.places !== undefined,
    geocode: fn(o.geocode),
    places: fn(o.places),
  };
  const ks = fn(o.kakao);
  const kakao = {
    enabled: o.kakao !== undefined,
    calls: 0,
    search: (q: string) => {
      kakao.calls++;
      return ks(q);
    },
  };
  return {
    g: new GeoSearch(
      naver as unknown as NaverLocal,
      kakao as unknown as KakaoLocal,
    ),
    naver,
    kakao,
  };
}

describe('naverItemHit', () => {
  it('태그 · 엔티티를 지우고 mapx · mapy(× 10^7)를 도 단위로', () => {
    expect(
      naverItemHit({
        title: '<b>송쭈집</b> 마곡나루점 &amp; 포차',
        address: '서울특별시 강서구 마곡동 1',
        roadAddress: '서울특별시 강서구 공항대로 206',
        mapx: '1268255000',
        mapy: '375596000',
      }),
    ).toEqual({
      name: '송쭈집 마곡나루점 & 포차',
      address: '서울특별시 강서구 공항대로 206',
      lat: 37.5596,
      lng: 126.8255,
      kind: 'place',
    });
    expect(
      naverItemHit({
        title: 'x',
        address: '',
        roadAddress: '',
        mapx: '',
        mapy: '',
      }),
    ).toBeNull();
  });
});

describe('GeoSearch', () => {
  it('주소로 안 나오면 매장 이름 검색으로 넘어간다', async () => {
    const { g, kakao } = make({
      geocode: [],
      places: [hit('송쭈집')],
      kakao: [],
    });
    expect((await g.search('송쭈집 마곡나루점'))[0].name).toBe('송쭈집');
    expect(kakao.calls).toBe(0);
  });

  it('네이버 키가 있으면 카카오는 부르지 않는다', async () => {
    const { g, kakao } = make({ places: [], kakao: [hit('카카오')] });
    expect(await g.search('q')).toEqual([]);
    expect(kakao.calls).toBe(0);
    await expect(
      make({ places: new Error('naver down'), kakao: [] }).g.search('q'),
    ).rejects.toThrow('naver down');
  });

  it('네이버 키가 없을 때만 카카오', async () => {
    const { g } = make({ kakao: [hit('카카오')] });
    expect((await g.search('q'))[0].name).toBe('카카오');
  });

  it('모두 실패하면 첫 실패 이유, 결과만 없으면 빈 목록', async () => {
    await expect(
      make({ geocode: new Error('첫째'), places: new Error('둘째') }).g.search(
        'q',
      ),
    ).rejects.toThrow('첫째');
    expect(await make({ geocode: [], places: [] }).g.search('q')).toEqual([]);
  });

  it('키가 하나도 없으면 넣을 환경변수를 알려 준다', async () => {
    await expect(make({}).g.search('q')).rejects.toBeInstanceOf(
      UpstreamException,
    );
  });
});

describe('naverLocalRequest', () => {
  const env = (k: string) => `v:${k}`;
  it('HUB 키면 HUB 주소와 NCP 헤더', () => {
    const [url, h] = naverLocalRequest('송쭈집 마곡', true, env);
    expect(url).toBe(
      'https://naverapihub.apigw.ntruss.com/search/v1/local?query=%EC%86%A1%EC%AD%88%EC%A7%91%20%EB%A7%88%EA%B3%A1&display=5',
    );
    expect(h).toEqual({
      'X-NCP-APIGW-API-KEY-ID': 'v:NAVER_HUB_CLIENT_ID',
      'X-NCP-APIGW-API-KEY': 'v:NAVER_HUB_CLIENT_SECRET',
    });
  });
  it('예전 개발자센터 키면 openapi 주소와 X-Naver 헤더', () => {
    const [url, h] = naverLocalRequest('q', false, env);
    expect(url).toBe(
      'https://openapi.naver.com/v1/search/local.json?query=q&display=5',
    );
    expect(h['X-Naver-Client-Id']).toBe('v:NAVER_SEARCH_CLIENT_ID');
  });
});
