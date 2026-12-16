import type { KPlace } from '../geo/kakao-local';
import { isOurs, mergeNear, shareOf } from './comp-rules';

const p = (id: string, name: string, distance: number): KPlace => ({
  id,
  place_name: name,
  category_name: '음식점 > 한식 > 해물,생선 > 낙지',
  category_group_code: 'FD6',
  phone: '',
  address_name: '경기 안성시',
  road_address_name: '경기 안성시 공도읍 1',
  x: '127.1',
  y: '37.0',
  place_url: `http://place.map.kakao.com/${id}`,
  distance: String(distance),
});

describe('comp-rules', () => {
  it('우리 브랜드 이름은 띄어쓰기 · 뚜/두 상관없이 알아본다', () => {
    expect(isOurs('안성깍두기 진사점')).toBe(true);
    expect(isOurs('안성 깍뚜기')).toBe(true);
    expect(isOurs('진돗가비불쭈꾸미')).toBe(false);
  });

  it('검색어별 결과를 합치고 중복 · 반경 밖 · 우리 매장을 뺀다', () => {
    const r = mergeNear(
      [
        [p('1', '쭈꾸미도사 공도점', 300), p('2', '안성깍두기 공도점', 10)],
        [p('1', '쭈꾸미도사 공도점', 300), p('3', '낙지마당', 120)],
        [p('4', '오징어나라', 900)],
      ],
      800,
    );
    expect(r.map((x) => x.id)).toEqual(['3', '1']);
    expect(r[1].direct).toBe(true);
    expect(r[0].direct).toBe(false);
    expect(r[0].category).toBe('한식 > 해물,생선 > 낙지');
  });

  it('주꾸미 표기도 직접 경쟁으로 본다', () => {
    expect(mergeNear([[p('9', '주 꾸미 한상', 50)]], 800)[0].direct).toBe(true);
  });

  it('배달 비중', () => {
    expect(shareOf(250, 1000)).toBe(25);
    expect(shareOf(1, 3)).toBe(33.3);
    expect(shareOf(5, 0)).toBeNull();
  });
});
