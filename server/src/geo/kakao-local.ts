import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** 카카오 로컬 API 장소 한 곳 (필요한 필드만) */
export interface KPlace {
  id: string;
  place_name: string;
  category_name: string;
  category_group_code: string;
  phone: string;
  address_name: string;
  road_address_name: string;
  x: string; // 경도
  y: string; // 위도
  place_url: string;
  distance: string; // 중심에서 m (x · y 를 넣었을 때만)
}

interface KAddress {
  address_name: string;
  x: string;
  y: string;
  address?: { address_name: string } | null;
  road_address?: { address_name: string; building_name?: string } | null;
}

/** 주소 · 장소 검색 결과 하나 */
export interface GeoHit {
  name: string;
  address: string;
  lat: number;
  lng: number;
  kind: 'address' | 'place';
}

const API = 'https://dapi.kakao.com/v2/local/search';

/**
 * 카카오 로컬 API (REST). KAKAO_REST_API_KEY 가 있어야 켜진다.
 * 카카오 디벨로퍼스 앱에서 '카카오맵' 사용 설정을 켜야 응답한다. 꺼져 있으면 403.
 */
@Injectable()
export class KakaoLocal {
  private readonly logger = new Logger(KakaoLocal.name);

  constructor(private readonly config: ConfigService) {}

  private get key() {
    return this.config.get<string>('KAKAO_REST_API_KEY')?.trim() || null;
  }

  get enabled() {
    return !!this.key;
  }

  private async get<T>(path: string, q: Record<string, string | number>) {
    const key = this.key;
    if (!key)
      throw new ServiceUnavailableException(
        '카카오 키가 없어요. 서버 환경변수 KAKAO_REST_API_KEY 를 넣어 주세요.',
      );
    const qs = new URLSearchParams(
      Object.entries(q).map(([k, v]) => [k, String(v)]),
    );
    const r = await fetch(`${API}/${path}.json?${qs}`, {
      headers: { Authorization: `KakaoAK ${key}` },
      signal: AbortSignal.timeout(8000),
    }).catch((e: Error) => {
      throw new BadGatewayException(`카카오에 연결하지 못했어요: ${e.message}`);
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      this.logger.warn(`kakao ${path} ${r.status} ${body.slice(0, 200)}`);
      if (r.status === 401)
        throw new ServiceUnavailableException('카카오 키가 맞지 않아요.');
      if (r.status === 403)
        throw new ServiceUnavailableException(
          '카카오 디벨로퍼스 앱에서 카카오맵 사용 설정을 켜 주세요.',
        );
      if (r.status === 429)
        throw new ServiceUnavailableException(
          '카카오 검색 한도를 넘었어요. 잠시 뒤 다시 해 주세요.',
        );
      throw new BadGatewayException(`카카오 검색이 실패했어요 (${r.status}).`);
    }
    return (await r.json()) as T;
  }

  /** 주소 → 좌표. 주소로 안 나오면 장소 이름(키워드)으로 찾는다 */
  async search(query: string): Promise<GeoHit[]> {
    const a = await this.get<{ documents: KAddress[] }>('address', {
      query,
      size: 5,
    });
    const hits: GeoHit[] = a.documents.map((d) => ({
      name: d.road_address?.building_name || '',
      address: d.road_address?.address_name || d.address_name,
      lat: Number(d.y),
      lng: Number(d.x),
      kind: 'address',
    }));
    if (hits.length) return hits;
    const k = await this.get<{ documents: KPlace[] }>('keyword', {
      query,
      size: 5,
    });
    return k.documents.map((d) => ({
      name: d.place_name,
      address: d.road_address_name || d.address_name,
      lat: Number(d.y),
      lng: Number(d.x),
      kind: 'place',
    }));
  }

  /**
   * 중심 반경 안에서 키워드로 음식점을 찾는다. 카카오는 한 검색에 최대 45곳(15 × 3쪽)까지 준다.
   * category FD6 = 음식점.
   */
  async nearby(
    query: string,
    lat: number,
    lng: number,
    radius: number,
  ): Promise<KPlace[]> {
    const out: KPlace[] = [];
    for (let page = 1; page <= 3; page++) {
      const r = await this.get<{
        documents: KPlace[];
        meta: { is_end: boolean };
      }>('keyword', {
        query,
        x: lng,
        y: lat,
        radius,
        category_group_code: 'FD6',
        sort: 'distance',
        size: 15,
        page,
      });
      out.push(...r.documents);
      if (r.meta.is_end) break;
    }
    return out;
  }
}
