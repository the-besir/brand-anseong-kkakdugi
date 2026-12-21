'use client';

import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { ST_COL, centroid, dist, fmt, inPoly, polyArea, polysOverlap, type Area, type AreaStatus, type AreaStore, type LL } from '../area-geo';

/* =====================================================================
 * 상권 분석 2차 공용: 단계 · 색 · 거리 · 겹침 계산. 계산식은 옛 화면(area-geo · area-manage)과 같다
 * ===================================================================== */

/** 단계 순서: 관심(지켜봄) → 후보(검토) → 확정(오픈 결정) → 영업지역(매장과 연결). 왼쪽에서 오른쪽으로 굳어진다 */
export const STAGES: AreaStatus[] = ['WATCH', 'CANDIDATE', 'CONFIRMED', 'TERRITORY'];
export const STAGE_KO: Record<AreaStatus, string> = { WATCH: '관심', CANDIDATE: '후보', CONFIRMED: '확정', TERRITORY: '영업지역' };
export const STAGE_NOTE: Record<AreaStatus, string> = {
  WATCH: '지켜보는 곳',
  CANDIDATE: '검토하는 곳',
  CONFIRMED: '오픈이 정해진 곳',
  TERRITORY: '매장과 연결된 곳',
};
/** 목록 · 범례의 색 칸 이름 (area-n.css) */
export const STAGE_CLS: Record<AreaStatus, string> = { WATCH: 'is-watch', CANDIDATE: 'is-cand', CONFIRMED: 'is-conf', TERRITORY: 'is-terr' };
/** 지도에 칠할 단계 색 (토큰 이름) */
const STAGE_TOK: Record<AreaStatus, string> = { WATCH: '--cool-600', CANDIDATE: '--tb-info', CONFIRMED: '--tb-success', TERRITORY: '--tb-mark' };

/** 토큰의 실제 색 값. 지도(Leaflet)는 CSS 변수를 못 읽어서 값을 넘겨야 한다 */
const tokCache = new Map<string, string>();
export function tok(name: string) {
  let v = tokCache.get(name);
  if (!v) {
    v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#6f7885';
    tokCache.set(name, v);
  }
  return v;
}
export const stageColor = (s: AreaStatus) => tok(STAGE_TOK[s]);

/** 사용자가 따로 고른 지도 색. 옛 화면의 상태 기본색과 같으면 고른 게 아니라 단계 색을 따른다고 본다 */
export const customColor = (a: Pick<Area, 'color' | 'status'>) =>
  a.color && a.color.toLowerCase() !== ST_COL[a.status].toLowerCase() ? a.color : null;
export const areaColorN = (a: Pick<Area, 'color' | 'status'>) => customColor(a) ?? stageColor(a.status);
/** 2차 폼에서 고를 수 있는 지도 색 (단계 색 · 매장 주홍과 헷갈리지 않는 것만) */
export const CUSTOM_COLS = ['#14b8a6', '#64748b', '#f43f5e'];

/** 지도 면 모양: 단계마다 선이 다르다 (색만으로 구분하지 않게) */
export function polyStyle(a: Area, on: boolean, hover: boolean) {
  const c = areaColorN(a);
  return {
    color: c,
    weight: on ? 3 : hover ? 3 : 2,
    opacity: a.hidden ? 0.6 : 0.95,
    fillColor: c,
    fillOpacity: on ? 0.24 : hover ? 0.2 : a.status === 'WATCH' ? 0.06 : 0.12,
    dashArray: a.status === 'WATCH' ? '3 6' : a.status === 'CANDIDATE' ? '8 6' : a.hidden ? '2 4' : undefined,
  };
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const short = (s: { name: string }) => storeShort(s.name);

/** 거리: 1km 아래는 m, 위는 km */
export const mFmt = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)}km` : `${fmt(Math.round(m))}m`);
/** 넓이: ㎢ (0.1 아래는 ㎡) */
export const km2 = (m2: number) => (m2 / 1e6 >= 0.1 ? `${(m2 / 1e6).toFixed(2)}㎢` : `${fmt(Math.round(m2))}㎡`);
/** 넓이: 평 (만 평 위는 만 단위로) */
export const pyeong = (m2: number) => {
  const p = m2 / 3.3058;
  if (p >= 1e8) return `약 ${(p / 1e8).toFixed(1)}억 평`;
  return p >= 10000 ? `약 ${(p / 10000).toFixed(1)}만 평` : `약 ${fmt(Math.round(p))}평`;
};
/** 이름 여러 개: 앞의 몇 개만 보이고 나머지는 '외 N곳' (넓게 그려 매장이 많이 들어가도 한 칸에 맞게) */
export const fewNames = (names: string[], max = 3, sep = ' · ') =>
  names.length > max ? `${names.slice(0, max).join(sep)} 외 ${names.length - max}곳` : names.join(sep);
/** 월매출(만 원) → 숫자와 단위로 나눠 큰 글자에 쓴다 */
export const wonParts = (v: number | null): [string, string] =>
  v == null ? ['비공개', ''] : v >= 10000 ? [`${Math.round(v / 1000) / 10}`, '억 원'] : [fmt(Math.round(v)), '만 원'];
export const md = (s: string) => {
  const d = new Date(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
export const mdhm = (s: string) => {
  const d = new Date(s);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** 달력 기준 며칠 전 (어제 밤 고친 것은 1) */
export const daysAgo = (s: string) => {
  const d = new Date(s),
    n = new Date();
  return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
};
export const agoKo = (n: number) => (n <= 0 ? '오늘' : n === 1 ? '어제' : `${n}일 전`);

/** 문을 연(또는 열 예정인) 매장: 거리 · 영업지역 계산에 쓴다. 폐업은 뺀다 (옛 화면과 같다) */
export const liveStores = (stores: AreaStore[]) => stores.filter((s) => s.status !== 'CLOSED' && s.lat != null && s.lng != null);

/** 한 점에서 가장 가까운 매장 */
export function nearestStore(p: LL, stores: AreaStore[]) {
  let best: { s: AreaStore; d: number } | null = null;
  for (const s of liveStores(stores)) {
    const d = dist(p, [s.lat!, s.lng!]);
    if (!best || d < best.d) best = { s, d };
  }
  return best;
}
export const areaCenter = (a: Area): LL => a.center ?? centroid(a.shape.pts);

/** 한 점이 들어 있는 상권 (숨긴 것도 센다) */
export const areasAt = (p: LL, areas: Area[]) => areas.filter((a) => a.shape.pts.length >= 3 && inPoly(p, a.shape.pts));
/** 그린 모양과 겹치는 상권 */
export const overlapWith = (pts: LL[], areas: Area[], skipId?: string) =>
  pts.length < 3 ? [] : areas.filter((a) => a.id !== skipId && polysOverlap(pts, a.shape.pts));
/** 모양 안에 있는 매장 */
export const storesInside = (pts: LL[], stores: AreaStore[]) =>
  pts.length < 3 ? [] : liveStores(stores).filter((s) => inPoly([s.lat!, s.lng!], pts));
/** 반경 안 매장 */
export const storesWithin = (p: LL, r: number, stores: AreaStore[]) => liveStores(stores).filter((s) => dist(p, [s.lat!, s.lng!]) <= r);

/** 겹치는 상권 쌍 (옛 관리 화면 계산 그대로) */
export function overlapMap(areas: Area[]) {
  const out = new Map<string, Area[]>();
  const pairs: [Area, Area][] = [];
  for (let i = 0; i < areas.length; i++)
    for (let j = i + 1; j < areas.length; j++)
      if (polysOverlap(areas[i].shape.pts, areas[j].shape.pts)) {
        out.set(areas[i].id, [...(out.get(areas[i].id) ?? []), areas[j]]);
        out.set(areas[j].id, [...(out.get(areas[j].id) ?? []), areas[i]]);
        pairs.push([areas[i], areas[j]]);
      }
  return { by: out, pairs };
}

/** 매장과 연결된 상권이 없는 매장 (문 연 매장만) */
export const storesWithoutTerritory = (stores: AreaStore[], areas: Area[]) =>
  stores.filter((s) => (s.status === 'OPEN' || s.status === 'CHECK') && s.lat != null && !areas.some((a) => a.storeId === s.id));

export const sizeOf = (a: Area) => polyArea(a.shape.pts);

/**
 * 상권 모양을 작은 그림 경로로. scale = 그림 한 칸에 들어갈 가장 긴 변(m).
 * 여러 상권에 같은 scale 을 주면 넓이가 그림 크기로 비교된다
 */
export function shapePath(pts: LL[], box: number, scale: number) {
  if (pts.length < 3) return '';
  const lat0 = pts[0][0];
  const k = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const xy = pts.map(([la, ln]) => [ln * k, -la * 110540]);
  const xs = xy.map((p) => p[0]),
    ys = xy.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = (box - 4) / Math.max(scale, 1);
  const ox = box / 2 - ((x0 + x1) / 2) * s,
    oy = box / 2 - ((y0 + y1) / 2) * s;
  return xy.map((p, i) => `${i ? 'L' : 'M'}${(p[0] * s + ox).toFixed(1)} ${(p[1] * s + oy).toFixed(1)}`).join('') + 'Z';
}
/** 상권들 중 가장 긴 변(m): shapePath 의 scale 로 쓴다 */
export function shapeScale(areas: Area[]) {
  let mx = 1;
  for (const a of areas) {
    if (a.shape.pts.length < 3) continue;
    const lat0 = a.shape.pts[0][0];
    const k = 111320 * Math.cos((lat0 * Math.PI) / 180);
    const xs = a.shape.pts.map((p) => p[1] * k),
      ys = a.shape.pts.map((p) => p[0] * 110540);
    mx = Math.max(mx, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  }
  return mx;
}

/* 자유 그리기 선을 꼭짓점 몇 개로 줄인다 (Douglas-Peucker, 옛 화면과 같은 식) */
export function dpSimplify(P: [number, number][], tol: number) {
  if (P.length < 3) return P;
  const d2 = (p: number[], a: number[], b: number[]) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = a[0] + t * dx - p[0],
      y = a[1] + t * dy - p[1];
    return x * x + y * y;
  };
  const keep = new Array(P.length).fill(false);
  keep[0] = keep[P.length - 1] = true;
  const st: [number, number][] = [[0, P.length - 1]];
  while (st.length) {
    const [i, j] = st.pop()!;
    let mx = 0,
      k = -1;
    for (let m = i + 1; m < j; m++) {
      const v = d2(P[m], P[i], P[j]);
      if (v > mx) {
        mx = v;
        k = m;
      }
    }
    if (k > 0 && mx > tol * tol) {
      keep[k] = true;
      st.push([i, k], [k, j]);
    }
  }
  return P.filter((_, i) => keep[i]);
}

/** 서버 geo/search (카카오 로컬) 결과 하나 */
export interface GeoHit {
  name: string;
  address: string;
  lat: number;
  lng: number;
  kind: 'address' | 'place';
}
/** 서버 geo/openub/history 한 줄 */
export interface ObHist {
  id: string;
  q: string;
  place: string;
  by: string | null;
  at: string;
  status: string;
  ok: boolean;
  monthSales: number | null;
  error: string | null;
}

/* ----- 저장한 상권 고치기 (옛 관리 화면의 처리 그대로) ----- */
export async function areaPatch(a: Area, body: Partial<Area>, msg: string, onUpsert: (a: Area) => void) {
  try {
    onUpsert(await api<Area>(`areas/${a.id}`, { method: 'PATCH', body }));
    toast(msg);
  } catch (e) {
    toast((e as Error).message);
  }
}
export async function areaCopy(a: Area, onUpsert: (a: Area) => void) {
  try {
    const c = await api<Area>('areas', {
      body: { name: `${a.name} 복사`, status: a.status === 'TERRITORY' ? 'CANDIDATE' : a.status, shape: a.shape, color: a.color, tags: a.tags, memo: a.memo ?? '' },
    });
    onUpsert(c);
    toast('상권을 복사했어요');
    return c;
  } catch (e) {
    toast((e as Error).message);
    return null;
  }
}
export async function areaDelete(a: Area, onDrop: (id: string) => void) {
  try {
    await api(`areas/${a.id}`, { method: 'DELETE' });
    onDrop(a.id);
    toast('지웠어요');
    return true;
  } catch (e) {
    toast((e as Error).message);
    return false;
  }
}
