/**
 * 오픈업(openub.com) 상권 매출 조회의 계산 부분 (기존 본사앱 obLookup · OB_S2 · obCover 를 옮김).
 * 네트워크 없이 테스트할 수 있게 순수 함수만 둔다. 호출은 openub.ts.
 */

/** 오픈업이 쓰는 업종 묶음 (외식 · 소매 · 서비스 등 전체) */
export const OB_CAT = 'A0:B0:C0:D0:F0:G0';

/* ---------- S2 셀 토큰 (오픈업 지도는 S2 레벨 13 셀 단위로 건물을 묶는다) ---------- */
const LB = 4;
const SWAP = 1;
const INV = 2;
const P2IJ = [
  [0, 1, 3, 2],
  [0, 2, 3, 1],
  [3, 2, 0, 1],
  [3, 1, 0, 2],
];
const P2O = [SWAP, 0, 0, INV | SWAP];
const LP: number[] = new Array<number>(1 << (2 * LB + 2));
(function build() {
  const init = (
    level: number,
    i: number,
    j: number,
    oo: number,
    pos: number,
    orient: number,
  ) => {
    if (level === LB) {
      LP[(((i << LB) + j) << 2) + oo] = (pos << 2) + orient;
      return;
    }
    level++;
    i <<= 1;
    j <<= 1;
    pos <<= 2;
    const r = P2IJ[orient];
    for (let k = 0; k < 4; k++)
      init(
        level,
        i + (r[k] >> 1),
        j + (r[k] & 1),
        oo,
        pos + k,
        orient ^ P2O[k],
      );
  };
  for (let o = 0; o < 4; o++) init(0, 0, 0, o, 0, o);
})();

const stuv = (u: number) =>
  u >= 0 ? 0.5 * Math.sqrt(1 + 3 * u) : 1 - 0.5 * Math.sqrt(1 - 3 * u);

function leaf(lat: number, lng: number): bigint {
  const la = (lat * Math.PI) / 180;
  const lo = (lng * Math.PI) / 180;
  const x = Math.cos(la) * Math.cos(lo);
  const y = Math.cos(la) * Math.sin(lo);
  const z = Math.sin(la);
  const ax = [Math.abs(x), Math.abs(y), Math.abs(z)];
  let f = ax[0] > ax[1] ? (ax[0] > ax[2] ? 0 : 2) : ax[1] > ax[2] ? 1 : 2;
  if ([x, y, z][f] < 0) f += 3;
  let u: number, v: number;
  switch (f) {
    case 0:
      u = y / x;
      v = z / x;
      break;
    case 1:
      u = -x / y;
      v = z / y;
      break;
    case 2:
      u = -x / z;
      v = -y / z;
      break;
    case 3:
      u = z / x;
      v = y / x;
      break;
    case 4:
      u = z / y;
      v = -x / y;
      break;
    default:
      u = -y / z;
      v = -x / z;
  }
  const M = 1 << 30;
  const cl = (t: number) => Math.max(0, Math.min(M - 1, Math.floor(M * t)));
  const I = cl(stuv(u));
  const J = cl(stuv(v));
  let n = BigInt(f) << 60n;
  let bits = f & SWAP;
  const mask = (1 << LB) - 1;
  for (let k = 7; k >= 0; k--) {
    bits += ((I >> (k * LB)) & mask) << (LB + 2);
    bits += ((J >> (k * LB)) & mask) << 2;
    bits = LP[bits];
    n |= BigInt(bits >> 2) << BigInt(k * 2 * LB);
    bits &= SWAP | INV;
  }
  return (n << 1n) + 1n;
}

/** 위경도 → S2 셀 토큰 (레벨 L) */
export function s2Token(lat: number, lng: number, L: number): string {
  let id = leaf(lat, lng);
  const lsb = 1n << BigInt(2 * (30 - L));
  id = (id & ~(lsb * 2n - 1n)) | lsb;
  return id.toString(16).padStart(16, '0').replace(/0+$/, '');
}

/** 중심에서 반경 r(m) 사각형을 덮는 레벨 13 셀 토큰들 */
export function obCover(lat: number, lng: number, r: number): string[] {
  const set = new Set<string>();
  const dl = r / 110540;
  const dg = r / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let a = -dl; a <= dl + 1e-12; a += dl / 4)
    for (let b = -dg; b <= dg + 1e-12; b += dg / 4)
      set.add(s2Token(lat + a, lng + b, 13));
  return [...set];
}

export function distM(a: [number, number], b: [number, number]) {
  const R = 6371000;
  const r = (x: number) => (x * Math.PI) / 180;
  const dLa = r(b[0] - a[0]);
  const dLo = r(b[1] - a[1]);
  const s =
    Math.sin(dLa / 2) ** 2 +
    Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/* ---------- 오픈업 응답 모양 (쓰는 필드만) ---------- */
export interface ObBd {
  ROAD_ADDR?: string;
  ADDR?: string;
  bd_nms?: string[];
  center: [number, number]; // [경도, 위도]
}
export interface ObGp {
  sales?: number | null; // 만 원
  count?: number;
}
export interface ObStore {
  storeNm: string;
  category?: { mi?: string; sl?: string };
}
export interface ObDetail {
  monthSales?: number | null;
  stores?: ObStore[];
  data?: {
    weekday?: number[];
    wdwe?: [number, number];
    gender?: { f?: number[]; m?: number[] };
  };
}

/** 건물 하나 (가까운 순) */
export interface ObBuilding {
  k: string; // 오픈업 건물 키 (rdnu)
  addr: string;
  nm: string;
  d: number; // 중심에서 m
  sales: number | null; // 만 원
  count: number;
}

/** 오픈업 bd/hash · gp 응답 → 중심에서 가까운 순 건물 목록 */
export function buildings(
  lat: number,
  lng: number,
  bd: Record<string, ObBd> | undefined,
  gp: Record<string, Record<string, ObGp> | null> | undefined,
): ObBuilding[] {
  const S: Record<string, ObGp> = {};
  Object.values(gp ?? {}).forEach((c) =>
    Object.entries(c ?? {}).forEach(([k, v]) => {
      S[k] = v;
    }),
  );
  return Object.entries(bd ?? {})
    .filter(([, b]) => Array.isArray(b?.center))
    .map(([k, b]) => ({
      k,
      addr: b.ROAD_ADDR || b.ADDR || '',
      nm: (b.bd_nms ?? []).join(', '),
      d: Math.round(distM([lat, lng], [b.center[1], b.center[0]])),
      sales: S[k]?.sales ?? null,
      count: S[k]?.count ?? 0,
    }))
    .sort((a, b) => a.d - b.d);
}

/** 주소처럼 보이는 검색어인지 (도로명 · 지번) */
export const isAddrQuery = (q: string) => /(로|길|동|번지)\s*\d/.test(q);

/** 매장 이름 검색이면 건물 매장 목록에서 찾을 브랜드 낱말 ('송쭈집 마곡나루점' → '송쭈집') */
export function brandWord(q: string): string[] {
  if (isAddrQuery(q)) return [];
  const w0 = q.trim().split(/\s+/)[0] ?? '';
  const w = w0.replace(/(본점|[가-힣]{1,6}점)$/, '') || w0;
  return w.length >= 2 ? [w] : [];
}

/** 화면에 보낼 조회 결과 */
export interface ObResult {
  q: string;
  place: string; // 찾은 주소
  isPlace: boolean; // 장소 이름으로 찾았는지
  isAddr: boolean;
  rough: boolean; // 번지 없이 동네 단위로만 찾았는지
  alts: string[]; // 다른 후보 주소
  lat: number;
  lng: number;
  main: ObBuilding;
  monthSales: number | null; // 만 원. 건물 전체 합계
  hidden: boolean; // 매장 1개 건물 → 오픈업 로그인 필요
  stores: { nm: string; sl: string; mi: string }[];
  cats: [string, number][]; // 업종 중분류 상위 5
  hit: { nm: string; sl: string }[]; // 검색어 브랜드와 맞는 매장
  pattern: {
    weekday: number[]; // 월~일
    weekdayPct: number;
    weekendPct: number;
    femalePct: number;
    malePct: number;
  } | null;
  near: ObBuilding[]; // 160m 안 옆 건물 매출 상위 5
  at: string;
}

const sum = (a?: number[]) => (a ?? []).reduce((x, y) => x + y, 0);
const pct = (a: number, b: number) => Math.round((a / (a + b || 1)) * 100);

/** 기존 obLookup 의 결과 정리 부분 */
export function assemble(
  input: {
    q: string;
    place: string;
    isPlace: boolean;
    alts: string[];
    lat: number;
    lng: number;
  },
  B: ObBuilding[],
  det: ObDetail,
  now = new Date(),
): ObResult {
  const main = B[0];
  const st = det.stores ?? [];
  const monthSales = det.monthSales ?? main.sales ?? null;
  const near = B.slice(1)
    .filter((b) => b.sales != null && b.d <= 160)
    .sort((a, b) => (b.sales ?? 0) - (a.sales ?? 0))
    .slice(0, 5);
  const key = brandWord(input.q);
  const stores = st.map((s) => ({
    nm: s.storeNm,
    sl: s.category?.sl ?? '',
    mi: s.category?.mi ?? '',
  }));
  const hit = stores
    .filter((s) => key.some((w) => String(s.nm).includes(w)))
    .map(({ nm, sl }) => ({ nm, sl }));
  const cm: Record<string, number> = {};
  stores.forEach((s) => {
    const k = s.mi || '기타';
    cm[k] = (cm[k] ?? 0) + 1;
  });
  const cats = Object.entries(cm)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const t = det.data;
  let pattern: ObResult['pattern'] = null;
  if (t?.weekday?.length === 7) {
    const [wd, we] = t.wdwe ?? [0, 0];
    const f = sum(t.gender?.f);
    const m = sum(t.gender?.m);
    pattern = {
      weekday: t.weekday,
      weekdayPct: pct(wd, we),
      weekendPct: pct(we, wd),
      femalePct: pct(f, m),
      malePct: pct(m, f),
    };
  }
  return {
    q: input.q,
    place: input.place,
    isPlace: input.isPlace,
    isAddr: isAddrQuery(input.q),
    rough: !/\d/.test(input.place),
    alts: input.alts,
    lat: input.lat,
    lng: input.lng,
    main: { ...main, count: stores.length || main.count },
    monthSales,
    hidden: st.length <= 1 && det.monthSales == null,
    stores,
    cats,
    hit,
    pattern,
    near,
    at: now.toISOString(),
  };
}

/** 맥미니 수집기에 넘기는 오픈업 조회 작업 (openub.area) */
export interface OpenubJobParams {
  q: string;
  place: string;
  isPlace: boolean;
  alts: string[];
  lat: number;
  lng: number;
  /** 160m 를 덮는 S2 레벨 13 셀 */
  toks: string[];
  cat: string;
  /** 조회한 본사 계정 (조회 기록용, 수집기는 쓰지 않는다) */
  by?: { id: string; name: string };
}

/** 수집기가 돌려준 오픈업 원본(bd/hash · gp · bd/sales) → 화면 결과. 건물이 없으면 none */
export function fromCollector(
  p: OpenubJobParams,
  r: { bd?: unknown; gp?: unknown; det?: unknown },
  now = new Date(),
): ObResult | { none: string } {
  const B = buildings(
    p.lat,
    p.lng,
    r.bd as Record<string, ObBd> | undefined,
    r.gp as Record<string, Record<string, ObGp> | null> | undefined,
  );
  if (!B.length) return { none: '이 위치에는 오픈업 건물 정보가 없어요.' };
  return assemble(p, B, r.det ?? {}, now);
}
