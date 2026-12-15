import { centerOf, parseShape } from './area-rules';

describe('상권 모양', () => {
  it('꼭짓점이 3개 미만이면 거절', () => {
    expect(() => parseShape({ type: 'poly', pts: [[37, 127]] })).toThrow();
  });
  it('좌표 범위를 벗어나면 거절', () => {
    expect(() =>
      parseShape({
        pts: [
          [37, 127],
          [95, 127],
          [37, 128],
        ],
      }),
    ).toThrow();
  });
  it('모르는 종류는 다각형, 좌표는 소수 6자리', () => {
    const s = parseShape({
      type: 'x',
      pts: [
        [37.1234567, 127.1],
        [37.2, 127.2],
        [37.3, 127.1],
      ],
    });
    expect(s.type).toBe('poly');
    expect(s.pts[0][0]).toBe(37.123457);
  });
  it('원은 중심과 반경을 같이 두고 가운데는 중심', () => {
    const s = parseShape({
      type: 'circle',
      pts: [
        [37, 127],
        [37.1, 127],
        [37, 127.1],
      ],
      c: [37.05, 127.05],
      r: 500.4,
    });
    expect(s.r).toBe(500);
    expect(centerOf(s)).toEqual([37.05, 127.05]);
  });
  it('다각형 가운데는 꼭짓점 평균', () => {
    expect(
      centerOf({
        type: 'rect',
        pts: [
          [0, 0],
          [0, 2],
          [2, 2],
          [2, 0],
        ],
      }),
    ).toEqual([1, 1]);
  });
});
