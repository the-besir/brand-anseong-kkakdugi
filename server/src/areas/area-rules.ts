import { BadRequestException } from '@nestjs/common';

export type LL = [number, number];
export interface AreaShape {
  type: 'poly' | 'free' | 'rect' | 'circle';
  pts: LL[];
  c?: LL;
  r?: number;
}

const TYPES = ['poly', 'free', 'rect', 'circle'];
const isLL = (p: unknown): p is LL =>
  Array.isArray(p) &&
  p.length === 2 &&
  typeof p[0] === 'number' &&
  typeof p[1] === 'number' &&
  Math.abs(p[0]) <= 90 &&
  Math.abs(p[1]) <= 180;

/** 화면에서 그린 상권 모양을 검사하고 좌표를 소수 6자리(약 10cm)로 줄인다 */
export function parseShape(v: unknown): AreaShape {
  const s = (v ?? {}) as Record<string, unknown>;
  const type = TYPES.includes(s.type as string)
    ? (s.type as AreaShape['type'])
    : 'poly';
  const pts = s.pts;
  if (!Array.isArray(pts) || pts.length < 3 || pts.length > 2000)
    throw new BadRequestException('상권 경계는 꼭짓점이 3개 이상이어야 해요.');
  if (!pts.every(isLL))
    throw new BadRequestException('상권 좌표가 올바르지 않아요.');
  const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
  const out: AreaShape = {
    type,
    pts: pts.map(([a, b]) => [r6(a), r6(b)]),
  };
  if (type === 'circle' && isLL(s.c) && typeof s.r === 'number' && s.r > 0) {
    out.c = [r6(s.c[0]), r6(s.c[1])];
    out.r = Math.min(Math.round(s.r), 50000);
  }
  return out;
}

/** 상권 가운데 (원은 중심, 나머지는 꼭짓점 평균) */
export function centerOf(s: AreaShape): LL {
  if (s.c) return s.c;
  const n = s.pts.length;
  const sum = s.pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]);
  return [sum[0] / n, sum[1] / n];
}
