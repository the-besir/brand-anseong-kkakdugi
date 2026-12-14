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
