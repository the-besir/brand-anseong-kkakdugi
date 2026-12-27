import { coordPlan } from './stores.service';

describe('coordPlan', () => {
  it('고른 좌표가 오면 그대로', () => {
    expect(
      coordPlan({ address: '서울 강서구', lat: 37.5, lng: 126.8 }, '다른 주소'),
    ).toEqual({ kind: 'given', lat: 37.5, lng: 126.8 });
  });
  it('좌표를 null 로 보내면 비운다', () => {
    expect(coordPlan({ lat: null, lng: null }, 'x')).toEqual({
      kind: 'given',
      lat: null,
      lng: null,
    });
  });
  it('주소가 그대로면 좌표를 건드리지 않는다', () => {
    expect(coordPlan({ address: ' 서울 강서구 ' }, '서울 강서구')).toEqual({
      kind: 'keep',
    });
    expect(coordPlan({}, '서울 강서구')).toEqual({ kind: 'keep' });
  });
  it('주소만 바뀌면 새 주소로 찾는다', () => {
    expect(
      coordPlan({ address: '서울 강서구 마곡중앙로 1' }, '경기 안성시'),
    ).toEqual({ kind: 'geocode', address: '서울 강서구 마곡중앙로 1' });
  });
  it('주소를 지우면 좌표도 비운다', () => {
    expect(coordPlan({ address: '' }, '경기 안성시')).toEqual({
      kind: 'clear',
    });
  });
});
