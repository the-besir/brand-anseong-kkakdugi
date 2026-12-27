import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { GeoHit } from './kakao-local';
import { UpstreamException } from './upstream';

/** NCP 지오코딩 주소 하나 (쓰는 필드만) */
interface NcpAddress {
  roadAddress: string;
  jibunAddress: string;
  x: string; // 경도
  y: string; // 위도
}

/** NCP 역지오코딩 결과 하나 (쓰는 필드만) */
export interface NcpRevResult {
  name: string; // roadaddr · addr
  region: Record<string, { name: string } | undefined>;
  land?: {
    type?: string; // '2' = 산
    number1?: string;
    number2?: string;
    name?: string; // 도로명 (roadaddr)
    addition0?: { type?: string; value?: string }; // 건물 이름
  };
}

/** 역지오코딩 결과 → 도로명 주소 · 지번 주소 · 건물 이름 */
export function ncpRevAddress(rs: NcpRevResult[]): {
  roadAddress: string | null;
  jibunAddress: string | null;
  building: string | null;
} {
  const area = (r: NcpRevResult, n: number) =>
    [1, 2, 3, 4]
      .slice(0, n)
      .map((i) => r.region[`area${i}`]?.name?.trim())
      .filter(Boolean)
      .join(' ');
  const num = (l: NonNullable<NcpRevResult['land']>) =>
    (l.number1 ?? '') + (l.number2 ? `-${l.number2}` : '');
  const road = rs.find((r) => r.name === 'roadaddr' && r.land?.name);
  const jibun = rs.find((r) => r.name === 'addr' && r.land?.number1);
  const building =
    road?.land?.addition0?.type === 'building'
      ? road.land.addition0.value?.trim() || null
      : null;
  return {
    roadAddress: road?.land
      ? `${area(road, 2)} ${road.land.name} ${num(road.land)}`.trim()
      : null,
    jibunAddress: jibun?.land
      ? `${area(jibun, 4)} ${jibun.land.type === '2' ? '산 ' : ''}${num(jibun.land)}`.trim()
      : null,
    building,
  };
}

/** 네이버 지역 검색 결과 하나 (쓰는 필드만). mapx · mapy 는 WGS84 × 10^7 */
export interface NaverLocalItem {
  title: string; // <b> 태그가 섞여 온다
  address: string;
  roadAddress: string;
  mapx: string;
  mapy: string;
}

/** 지역 검색 결과 → GeoHit. 태그 · 엔티티를 지우고 좌표를 도 단위로 */
export function naverItemHit(i: NaverLocalItem): GeoHit | null {
  const lng = Number(i.mapx) / 1e7;
  const lat = Number(i.mapy) / 1e7;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng)
    return null;
  const name = i.title
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  return {
    name,
    address: i.roadAddress || i.address,
    lat,
    lng,
    kind: 'place',
  };
}

/** 지역 검색 요청 주소 · 헤더. HUB 와 예전 개발자센터는 주소 · 헤더 이름이 다르다 (응답 모양은 같다) */
export function naverLocalRequest(
  query: string,
  hub: boolean,
  env: (k: string) => string | null,
): [string, Record<string, string>] {
  const qs = `query=${encodeURIComponent(query)}&display=5`;
  if (hub)
    return [
      `https://naverapihub.apigw.ntruss.com/search/v1/local?${qs}`,
      {
        'X-NCP-APIGW-API-KEY-ID': env('NAVER_HUB_CLIENT_ID') ?? '',
        'X-NCP-APIGW-API-KEY': env('NAVER_HUB_CLIENT_SECRET') ?? '',
      },
    ];
  return [
    `https://openapi.naver.com/v1/search/local.json?${qs}`,
    {
      'X-Naver-Client-Id': env('NAVER_SEARCH_CLIENT_ID') ?? '',
      'X-Naver-Client-Secret': env('NAVER_SEARCH_CLIENT_SECRET') ?? '',
    },
  ];
}

/**
 * 네이버로 주소 · 장소 찾기.
 * - 주소 → 좌표: 네이버 클라우드(NCP) Maps 지오코딩. NAVER_MAP_CLIENT_ID · NAVER_MAP_CLIENT_SECRET
 *   (NCP 콘솔 › Maps › Application 에서 Geocoding 을 켠 앱의 Client ID · Secret)
 * - 매장 이름 → 좌표: 네이버 지역 검색. 둘 중 키가 있는 쪽을 쓴다(HUB 먼저)
 *   - NAVER API HUB(네이버 클라우드): NAVER_HUB_CLIENT_ID · NAVER_HUB_CLIENT_SECRET.
 *     개발자센터의 검색 API 신규 발급이 2026-07-31 에 끝나 새 키는 여기서만 받는다
 *   - 예전 개발자센터 키: NAVER_SEARCH_CLIENT_ID · NAVER_SEARCH_CLIENT_SECRET (2027-06-30 까지 동작)
 */
@Injectable()
export class NaverLocal {
  private readonly logger = new Logger(NaverLocal.name);

  constructor(private readonly config: ConfigService) {}

  private env(k: string) {
    return this.config.get<string>(k)?.trim() || null;
  }
  get geocodeEnabled() {
    return !!(
      this.env('NAVER_MAP_CLIENT_ID') && this.env('NAVER_MAP_CLIENT_SECRET')
    );
  }
  private get hub() {
    return !!(
      this.env('NAVER_HUB_CLIENT_ID') && this.env('NAVER_HUB_CLIENT_SECRET')
    );
  }
  get searchEnabled() {
    return (
      this.hub ||
      !!(
        this.env('NAVER_SEARCH_CLIENT_ID') &&
        this.env('NAVER_SEARCH_CLIENT_SECRET')
      )
    );
  }

  private async get<T>(
    what: string,
    url: string,
    headers: Record<string, string>,
  ): Promise<T> {
    const r = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(8000),
    }).catch((e: Error) => {
      throw new UpstreamException(`네이버에 연결하지 못했어요: ${e.message}`);
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      this.logger.warn(`naver ${what} ${r.status} ${body.slice(0, 200)}`);
      if (r.status === 401)
        throw new UpstreamException(`네이버 ${what} 키가 맞지 않아요.`);
      if (r.status === 403)
        throw new UpstreamException(
          `네이버 ${what} 사용 권한이 없어요. 앱 설정에서 이 API 를 켜 주세요.`,
        );
      if (r.status === 429)
        throw new UpstreamException(
          `네이버 ${what} 한도를 넘었어요. 잠시 뒤 다시 해 주세요.`,
        );
      throw new UpstreamException(`네이버 ${what}이 실패했어요 (${r.status}).`);
    }
    return (await r.json()) as T;
  }

  /** 주소 → 좌표 (NCP 지오코딩). 매장 이름은 못 찾는다 */
  async geocode(query: string): Promise<GeoHit[]> {
    const r = await this.get<{ addresses?: NcpAddress[] }>(
      '지오코딩',
      `https://maps.apigw.ntruss.com/map-geocode/v2/geocode?query=${encodeURIComponent(query)}&count=5`,
      {
        'x-ncp-apigw-api-key-id': this.env('NAVER_MAP_CLIENT_ID') ?? '',
        'x-ncp-apigw-api-key': this.env('NAVER_MAP_CLIENT_SECRET') ?? '',
        accept: 'application/json',
      },
    );
    return (r.addresses ?? [])
      .map((a) => ({
        name: '',
        address: a.roadAddress || a.jibunAddress,
        lat: Number(a.y),
        lng: Number(a.x),
        kind: 'address' as const,
      }))
      .filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lng));
  }

  /** 좌표 → 주소 (NCP 역지오코딩). 앱 설정에서 Reverse Geocoding 을 켜야 한다 */
  async reverse(lat: number, lng: number) {
    const r = await this.get<{ results?: NcpRevResult[] }>(
      '역지오코딩',
      `https://maps.apigw.ntruss.com/map-reversegeocode/v2/gc?coords=${lng},${lat}&orders=roadaddr,addr&output=json`,
      {
        'x-ncp-apigw-api-key-id': this.env('NAVER_MAP_CLIENT_ID') ?? '',
        'x-ncp-apigw-api-key': this.env('NAVER_MAP_CLIENT_SECRET') ?? '',
        accept: 'application/json',
      },
    );
    return ncpRevAddress(r.results ?? []);
  }

  /** 매장 · 장소 이름 → 좌표 (네이버 지역 검색, 최대 5곳) */
  async places(query: string): Promise<GeoHit[]> {
    const r = await this.get<{ items?: NaverLocalItem[] }>(
      '지역 검색',
      ...naverLocalRequest(query, this.hub, (k) => this.env(k)),
    );
    return (r.items ?? []).map(naverItemHit).filter((h): h is GeoHit => !!h);
  }
}
