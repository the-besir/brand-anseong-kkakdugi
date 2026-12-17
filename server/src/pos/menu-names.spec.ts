import { menuOf } from './menu-names';

describe('menuOf', () => {
  it('옛 시트에 있는 POS 이름은 표준 메뉴로', () => {
    expect(menuOf('(배)1인쭈삼(250g+75)')).toEqual({ name: '쭈꾸미삼겹', group: '메인(쭈꾸미)' });
    expect(menuOf('(런)쭈꾸미정식(200g)')).toEqual({ name: '쭈꾸미철판', group: '메인(쭈꾸미)' });
  });
  it('표에 없어도 앞뒤 표시 · 무게를 떼고 묶는다', () => {
    expect(menuOf('[점심]250 쭈삼겹').name).toBe('쭈꾸미삼겹');
    expect(menuOf('[점심]200 쭈꾸미').name).toBe('쭈꾸미철판');
    expect(menuOf('쿨피스[배달]')).toEqual({ name: '음료', group: '음료' });
  });
  it('모르는 이름은 그대로 · 기타', () => {
    expect(menuOf('신메뉴 테스트')).toEqual({ name: '신메뉴 테스트', group: '기타' });
  });
});
