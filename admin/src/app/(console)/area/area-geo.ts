// 상권 분석용 지오메트리 · Leaflet 불러오기 (기존 본사앱 상권 분석 계산 그대로)

export type LL = [number, number];

export interface AreaStore {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  address: string | null;
  lat: number | null;
  lng: number | null;
}

export const AREA_ST = ['후보', '관심', '확정', '영업지역'] as const;
export type AreaStKo = (typeof AREA_ST)[number];
export type AreaStatus = 'CANDIDATE' | 'WATCH' | 'CONFIRMED' | 'TERRITORY';
export const ST_KEY: Record<AreaStKo, AreaStatus> = { 후보: 'CANDIDATE', 관심: 'WATCH', 확정: 'CONFIRMED', 영업지역: 'TERRITORY' };
export const ST_KO: Record<AreaStatus, AreaStKo> = { CANDIDATE: '후보', WATCH: '관심', CONFIRMED: '확정', TERRITORY: '영업지역' };
/** 상태 기본 색 (지도 범례와 같다) */
export const ST_COL: Record<AreaStatus, string> = { CANDIDATE: '#ff9a3c', WATCH: '#a855f7', CONFIRMED: '#3ecf8e', TERRITORY: '#5aa9ff' };

export interface AreaShape {
  type: 'poly' | 'free' | 'rect' | 'circle';
  pts: LL[];
  c?: LL;
  r?: number;
}
/** 저장한 상권 (server areas API) */
export interface Area {
  id: string;
  name: string;
  status: AreaStatus;
  shape: AreaShape;
  center: LL | null;
  storeId: string | null;
  hidden: boolean;
  color: string | null;
  tags: string[];
  memo: string | null;
  address: string | null;
  updatedAt: string;
}
export const areaColor = (a: Pick<Area, 'color' | 'status'>) => a.color || ST_COL[a.status];
export const AREA_COL = ['#ff9a3c', '#a855f7', '#3ecf8e', '#5aa9ff', '#e5432f', '#f43f5e', '#14b8a6', '#64748b'];
export const RADII = [50, 100, 300, 500, 1000, 3000];

export const fmt = (n: number) => n.toLocaleString('ko-KR');
export const rLabel = (r: number) => (r >= 1000 ? `${r / 1000}km` : `${r}m`);

const toXY = (p: LL, lat0: number) => [p[1] * 111320 * Math.cos((lat0 * Math.PI) / 180), p[0] * 110540];
export function polyArea(pts: LL[]) {
  if (pts.length < 3) return 0;
  const lat0 = pts[0][0];
  const q = pts.map((p) => toXY(p, lat0));
  let a = 0;
  q.forEach((p, i) => {
    const n = q[(i + 1) % q.length];
    a += p[0] * n[1] - n[0] * p[1];
  });
  return Math.abs(a / 2);
}
export function dist(a: LL, b: LL) {
  const R = 6371000,
    r = (x: number) => (x * Math.PI) / 180;
  const dLa = r(b[0] - a[0]),
    dLo = r(b[1] - a[1]);
  const s = Math.sin(dLa / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export function circlePts(lat: number, lng: number, r: number, n = 48): LL[] {
  const out: LL[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI;
    out.push([lat + (r * Math.cos(t)) / 110540, lng + (r * Math.sin(t)) / (111320 * Math.cos((lat * Math.PI) / 180))]);
  }
  return out;
}
export const rectPts = (a: LL, b: LL): LL[] => [
  [a[0], a[1]],
  [a[0], b[1]],
  [b[0], b[1]],
  [b[0], a[1]],
];
export function perim(pts: LL[]) {
  let s = 0;
  pts.forEach((p, i) => {
    s += dist(p, pts[(i + 1) % pts.length]);
  });
  return s;
}
/** 점이 다각형 안에 있는지 (위경도를 평면으로 보고 계산. 상권 크기에서는 충분하다) */
export function inPoly(p: LL, poly: LL[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function segCross(p1: LL, p2: LL, p3: LL, p4: LL) {
  const d = (a: LL, b: LL, c: LL) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(p3, p4, p1),
    d2 = d(p3, p4, p2),
    d3 = d(p1, p2, p3),
    d4 = d(p1, p2, p4);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
/** 두 상권이 겹치는지: 변이 교차하거나 한쪽이 다른 쪽 안에 있으면 겹친다 */
export function polysOverlap(a: LL[], b: LL[]) {
  if (a.length < 3 || b.length < 3) return false;
  const box = (P: LL[]) => [Math.min(...P.map((p) => p[0])), Math.max(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[1]))];
  const A = box(a),
    B = box(b);
  if (A[1] < B[0] || B[1] < A[0] || A[3] < B[2] || B[3] < A[2]) return false;
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) if (segCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  return inPoly(a[0], b) || inPoly(b[0], a);
}
export const centroid = (P: LL[]): LL => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];

export const areaFmt = (m2: number) =>
  `${m2 / 1e6 >= 0.1 ? `${(m2 / 1e6).toFixed(2)}㎢` : `${fmt(Math.round(m2))}㎡`} · 약 ${fmt(Math.round(m2 / 3.3058))}평`;

/* Leaflet 1.9.4 (기존 본사앱과 같은 unpkg 주소). npm 의존성 없이 화면에서 필요할 때만 붙인다 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Leaflet = any;
let leafletP: Promise<Leaflet> | null = null;
export function loadLeaflet(): Promise<Leaflet> {
  const w = window as unknown as { L?: Leaflet };
  if (w.L?.map) return Promise.resolve(w.L);
  if (!leafletP) {
    leafletP = new Promise((res, rej) => {
      if (!document.querySelector('link[data-leaflet]')) {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        l.dataset.leaflet = '1';
        document.head.appendChild(l);
      }
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.onload = () => res(w.L);
      s.onerror = () => {
        leafletP = null;
        rej(new Error('지도를 불러오지 못했어요'));
      };
      document.head.appendChild(s);
    });
  }
  return leafletP;
}
