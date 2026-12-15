import { asksHq, deltaSince } from './sns-rules';

describe('asksHq', () => {
  it('사실을 묻는 질문은 본사 확인', () => {
    expect(asksHq('주차 가능한가요?')).toBe(true);
    expect(asksHq('몇시까지 영업하나요')).toBe(true);
  });
  it('칭찬 · 일반 댓글은 아니다', () => {
    expect(asksHq('너무 맛있어요!')).toBe(false);
    expect(asksHq('또 갈게요?')).toBe(false);
  });
});

describe('deltaSince', () => {
  const s = [
    { date: '2026-12-01', v: 100 },
    { date: '2026-12-08', v: 110 },
  ];
  it('기준일 이전 마지막 값과 비교', () => {
    expect(deltaSince(s, 120, '2026-12-08')).toBe(10);
    expect(deltaSince(s, 120, '2026-12-05')).toBe(20);
  });
  it('값이 없으면 null', () => {
    expect(deltaSince(s, null, '2026-12-08')).toBeNull();
    expect(deltaSince(s, 120, '2026-11-01')).toBeNull();
  });
});
