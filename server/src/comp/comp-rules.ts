import type { KPlace } from '../geo/kakao-local';

/** 주변 경쟁점을 찾을 때 쓰는 검색어 (기존 본사앱: 쭈꾸미 · 낙지 · 오징어 전문점) */
export const NEAR_QUERIES = ['쭈꾸미', '주꾸미', '낙지', '오징어'] as const;
/** 기본 반경 (기존 본사앱 800m) */
export const NEAR_RADIUS = 800;

/** CompetitorScan.places 한 줄 */
export interface NearPlace {
  id: string;
  name: string;
  category: string; // '해물,생선 > 낙지' 처럼 음식점 > 뒤쪽만
  distance: number; // m
  address: string;
  phone: string;
  url: string;
  lat: number;
  lng: number;
  /** 직접 경쟁: 이름에 쭈꾸미 · 주꾸미가 들어간 곳 */
  direct: boolean;
}

const squash = (s: string) => s.replace(/\s+/g, '');
const OURS = /안성깍[두뚜]기/;
const DIRECT = /[쭈주]꾸미/;

/** 우리 브랜드 매장인지 (이름에 안성깍두기 · 안성깍뚜기) */
export const isOurs = (name: string) => OURS.test(squash(name));

/**
 * 검색어별 결과를 합쳐 한 곳은 한 번만, 반경 안, 우리 매장은 빼고, 가까운 순으로.
 * 카카오 키워드 검색은 반경을 넣어도 가끔 경계 밖이 섞여서 거리를 다시 본다.
 */
export function mergeNear(lists: KPlace[][], radius: number): NearPlace[] {
  const seen = new Map<string, NearPlace>();
  for (const list of lists)
    for (const p of list) {
      if (seen.has(p.id) || isOurs(p.place_name)) continue;
      const distance = Number(p.distance);
      if (!Number.isFinite(distance) || distance > radius) continue;
      seen.set(p.id, {
        id: p.id,
        name: p.place_name,
        category: p.category_name.split('>').slice(1).join('>').trim(),
        distance: Math.round(distance),
        address: p.road_address_name || p.address_name,
        phone: p.phone,
        url: p.place_url,
        lat: Number(p.y),
        lng: Number(p.x),
        direct: DIRECT.test(squash(p.place_name)),
      });
    }
  return [...seen.values()].sort((a, b) => a.distance - b.distance);
}

/** 배달 비중 (%) — 매출이 없으면 null */
export function shareOf(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : null;
}
