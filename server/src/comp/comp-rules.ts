import { distM } from '../geo/openub-rules';

/** 기본 반경 (기존 본사앱 800m) */
export const NEAR_RADIUS = 800;
/** 오픈업 건물 매장 목록에서 고를 가게 이름 (기존 본사앱 compScan 과 같음) */
export const NEAR_RE = '쭈꾸미|주꾸미|쭈삼|쭈꾸|낙지|문어|오징어';
/** 한 번에 매장 목록을 볼 건물 수 (가까운 순). 오픈업 계정이 막히지 않게 기존 270 을 그대로 둔다 */
export const NEAR_MAX_BUILDINGS = 270;

/** CompetitorScan.places 한 줄 */
export interface NearPlace {
  id: string;
  name: string;
  category: string; // 오픈업 업종 소분류 (예: 낙지/문어/오징어/쭈꾸미 전문점)
  distance: number; // m (건물 중심까지)
  address: string;
  /** 건물 이름 (없으면 주소) */
  building: string;
  /** 건물 전체 추정 월매출 (만 원, 오픈업). 모르면 null */
  buildingSales: number | null;
  /** 건물 안 매장 수 */
  buildingStores: number;
  url: string;
  lat: number;
  lng: number;
  /** 직접 경쟁: 이름에 쭈꾸미 · 주꾸미 · 쭈삼이 들어간 곳 */
  direct: boolean;
}

const squash = (s: string) => s.replace(/\s+/g, '');
const OURS = /안성깍[두뚜]기/;
const DIRECT = /[쭈주]꾸미|쭈삼|쭈꾸/;

/** 우리 브랜드 매장인지 (이름에 안성깍두기 · 안성깍뚜기) */
export const isOurs = (name: string) => OURS.test(squash(name));

/** 맥미니 수집기(openub.comp)가 돌려주는 건물 하나: 고른 가게만 담겨 온다 */
export interface ObCompBuilding {
  k: string;
  nm?: string;
  addr?: string;
  center: [number, number]; // [경도, 위도]
  ms?: number | null; // 건물 추정 월매출 (만 원)
  n?: number; // 건물 매장 수
  st: [string, string][]; // [가게 이름, 업종 소분류]
}

/** 수집기 결과 → 경쟁점 목록. 우리 매장 · 반경 밖은 빼고, 직접 경쟁 먼저 · 가까운 순 */
export function nearFromOpenub(
  lat: number,
  lng: number,
  radius: number,
  L: ObCompBuilding[],
): NearPlace[] {
  const out: NearPlace[] = [];
  const seen = new Set<string>();
  for (const b of L) {
    if (!Array.isArray(b?.center) || !Array.isArray(b.st)) continue;
    const d = Math.round(distM([lat, lng], [b.center[1], b.center[0]]));
    if (d > radius) continue;
    for (const [nm, sl] of b.st) {
      const name = String(nm ?? '').trim();
      const id = `${b.k}:${name}`;
      if (!name || isOurs(name) || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name,
        category: String(sl ?? ''),
        distance: d,
        address: b.addr ?? '',
        building: b.nm || b.addr || '',
        buildingSales: typeof b.ms === 'number' && b.ms > 0 ? b.ms : null,
        buildingStores: b.n ?? 0,
        url: `https://map.naver.com/p/search/${encodeURIComponent(`${name} ${b.addr ?? ''}`.trim())}`,
        lat: b.center[1],
        lng: b.center[0],
        direct: DIRECT.test(squash(name)),
      });
    }
  }
  return out.sort(
    (a, b) => Number(b.direct) - Number(a.direct) || a.distance - b.distance,
  );
}

/** 배달 비중 (%) — 매출이 없으면 null */
export function shareOf(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : null;
}
