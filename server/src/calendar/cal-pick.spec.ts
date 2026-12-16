import { matchWords, pickBrandCal, toChoice, type GCalItem } from './cal-pick';

const W = matchWords();
const me: GCalItem = {
  id: 'thebesir.info@gmail.com',
  summary: 'thebesir.info@gmail.com',
  accessRole: 'owner',
  primary: true,
};
const brand: GCalItem = {
  id: 'anseongkkakdugi@gmail.com',
  summary: 'anseongkkakdugi@gmail.com',
  accessRole: 'writer',
};
const other: GCalItem = {
  id: 'otherbrand@gmail.com',
  summary: '다른 브랜드 본사',
  accessRole: 'writer',
};
const holidays: GCalItem = {
  id: 'ko.south_korea#holiday@group.v.calendar.google.com',
  summary: '대한민국의 휴일',
  accessRole: 'reader',
};

describe('cal-pick', () => {
  it('공유한 계정 이메일로 브랜드 캘린더를 알아본다', () => {
    expect(pickBrandCal([me, brand, other, holidays], W)).toBe(
      'anseongkkakdugi@gmail.com',
    );
  });

  it('캘린더 이름(띄어쓰기 · 대소문자 무시)으로도 알아본다', () => {
    const c: GCalItem = {
      id: 'abc@group.calendar.google.com',
      summary: '안성 깍두기 본사 일정',
      accessRole: 'writer',
    };
    expect(pickBrandCal([me, c, other], W)).toBe(c.id);
  });

  it('읽기 권한뿐이면 고르지 않는다 (일정을 써야 하므로)', () => {
    expect(pickBrandCal([{ ...brand, accessRole: 'reader' }], W)).toBeNull();
  });

  it('후보가 둘 이상이면 사람이 고르게 null', () => {
    const c2: GCalItem = {
      id: 'x@group.calendar.google.com',
      summary: '안성깍두기 마케팅',
      accessRole: 'writer',
    };
    expect(pickBrandCal([brand, c2], W)).toBeNull();
  });

  it('브랜드 계정으로 직접 연결했으면 그 기본 캘린더를 고른다 (다른 일치 캘린더가 있어도)', () => {
    const own: GCalItem = { ...brand, accessRole: 'owner', primary: true };
    const c2: GCalItem = {
      id: 'x@group.calendar.google.com',
      summary: '안성깍두기 마케팅',
      accessRole: 'owner',
    };
    expect(pickBrandCal([own, c2, holidays], W)).toBe(brand.id);
  });

  it('브랜드와 상관없는 개인 계정이면 그 기본 캘린더는 고르지 않는다', () => {
    expect(pickBrandCal([me, other, holidays], W)).toBeNull();
  });

  it('낱말은 환경변수로 바꿀 수 있다', () => {
    expect(pickBrandCal([other], matchWords(' 다른브랜드 , foo '))).toBe(
      other.id,
    );
  });

  it('화면용 줄: 바꿔 둔 이름이 먼저, 쓰기 가능 · 일치 표시', () => {
    expect(toChoice({ ...brand, summaryOverride: '깍두기 본사' }, W)).toEqual({
      id: brand.id,
      name: '깍두기 본사',
      writable: true,
      primary: false,
      matched: true,
    });
  });
});
