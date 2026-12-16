import { custRow, splitTags } from './customer-rules';

describe('splitTags', () => {
  it('네이버 키워드를 예약 · 대기 · 목적 · 동행으로 나눈다', () => {
    // 2026-12-16 박달점 리뷰에서 본 그대로
    expect(
      splitTags([
        '예약 없이 이용',
        '바로 입장',
        '일상',
        '가족모임',
        '나들이',
        '연인・배우자',
        '부모님',
        '아이',
      ]),
    ).toEqual({
      companions: ['연인', '가족'],
      purposes: ['일상', '가족모임', '나들이'],
      reserve: 'no',
      wait: 'now',
    });
  });

  it('예약 후 이용 · 긴 대기 · 동료 · 혼자', () => {
    const t = splitTags([
      '예약 후 이용',
      '30분~1시간 대기',
      '회식',
      '지인・동료',
      '혼자',
    ]);
    expect(t.reserve).toBe('yes');
    expect(t.wait).toBe('long');
    expect(t.companions).toEqual(['동료', '혼자']);
    expect(t.purposes).toEqual(['회식']);
  });

  it('10분 이내 대기는 짧은 대기, 가운뎃점이 달라도 같은 동행', () => {
    const t = splitTags([
      '10분 이내 대기',
      '연인·배우자',
      '친척・형제',
      '반려동물',
    ]);
    expect(t.wait).toBe('short');
    expect(t.companions).toEqual(['연인', '가족']);
    expect(t.purposes).toEqual([]);
  });

  it('키워드가 없으면 빈 값', () => {
    expect(splitTags([])).toEqual({
      companions: [],
      purposes: [],
      reserve: null,
      wait: null,
    });
  });
});

describe('custRow', () => {
  it('방문일이 있으면 방문 달, 없으면 작성 달', () => {
    const base = { storeId: 's1', visitCount: 2, visitTags: ['친구'] };
    expect(
      custRow({
        ...base,
        visitedAt: new Date('2026-11-30T00:00:00Z'),
        writtenAt: new Date('2026-12-02T00:00:00Z'),
      })?.ym,
    ).toBe('2026-11');
    expect(
      custRow({
        ...base,
        visitedAt: null,
        writtenAt: new Date('2026-12-02T00:00:00Z'),
      })?.ym,
    ).toBe('2026-12');
    expect(custRow({ ...base, visitedAt: null, writtenAt: null })).toBeNull();
  });
});
