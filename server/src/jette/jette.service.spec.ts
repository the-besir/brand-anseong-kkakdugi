import { storeKey } from './jette.service';

describe('제때 매장 이름 맞추기', () => {
  it('■ · 안성깍두기 · (거래정지) · 띄어쓰기를 무시하고 별칭을 쓴다', () => {
    expect(storeKey('■안성깍두기 갈매점')).toBe('구리갈매점');
    expect(storeKey('(거래정지)안성깍두기 갈매점')).toBe('구리갈매점');
    expect(storeKey('■안성깍두기 안성본점')).toBe('본점');
    expect(storeKey('■안성깍두기 청주지웰시티점')).toBe(
      storeKey('청주지웰시티점'),
    );
    expect(storeKey('오창 호수공원점')).toBe(storeKey('오창호수공원점'));
  });
});
