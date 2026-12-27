import { Injectable } from '@nestjs/common';
import { KakaoLocal, type GeoHit } from './kakao-local';
import { NaverLocal } from './naver-local';
import { UpstreamException } from './upstream';

/**
 * 주소 · 장소 이름 → 좌표. 키가 있는 곳을 차례로 쓴다.
 * 1) 네이버 지오코딩(주소) 2) 네이버 지역 검색(매장 이름) 3) 카카오 로컬(카카오맵 사용 설정이 켜져 있어야 응답)
 * 앞에서 결과가 없거나 실패하면 다음으로 넘어간다. 모두 실패하면 첫 실패 이유를 알린다.
 */
@Injectable()
export class GeoSearch {
  constructor(
    private readonly naver: NaverLocal,
    private readonly kakao: KakaoLocal,
  ) {}

  async search(query: string): Promise<GeoHit[]> {
    const steps: (() => Promise<GeoHit[]>)[] = [];
    if (this.naver.geocodeEnabled) steps.push(() => this.naver.geocode(query));
    if (this.naver.searchEnabled) steps.push(() => this.naver.places(query));
    // 카카오맵은 쓰지 않기로 했다 (2026-12-16): 네이버 키가 하나도 없을 때만 예전 카카오 키로
    if (!steps.length && this.kakao.enabled)
      steps.push(() => this.kakao.search(query));
    if (!steps.length)
      throw new UpstreamException(
        '주소 검색 키가 없어요. 서버 환경변수에 NAVER_HUB_CLIENT_ID · NAVER_HUB_CLIENT_SECRET(네이버 API HUB 지역 검색)를 넣어 주세요.',
      );
    let firstErr: Error | null = null;
    for (const step of steps) {
      try {
        const hits = await step();
        if (hits.length) return hits;
      } catch (e) {
        firstErr ??= e instanceof Error ? e : new Error(String(e));
      }
    }
    if (firstErr) throw firstErr;
    return [];
  }

  /** 좌표 → 주소. 네이버 지도 키가 없으면 주소 없이 (화면은 좌표만 저장) */
  async reverse(lat: number, lng: number) {
    if (!this.naver.geocodeEnabled)
      return { roadAddress: null, jibunAddress: null, building: null };
    return this.naver.reverse(lat, lng);
  }
}
