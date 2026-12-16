import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { UpstreamException } from './upstream';
import { KakaoLocal } from './kakao-local';
import {
  OB_CAT,
  assemble,
  buildings,
  obCover,
  type ObBd,
  type ObDetail,
  type ObGp,
  type ObResult,
} from './openub-rules';

const API = 'https://api.openub.com';

/**
 * 오픈업 상권 매출 바로 조회 (기존 본사앱 kkOpenub 중계).
 * 로그인 없이 보이는 공개 추정치만 쓴다. 매장 한 곳만의 매출은 오픈업 유료 정보라 건물 합계로 보여 준다.
 */
@Injectable()
export class Openub {
  private readonly logger = new Logger(Openub.name);

  constructor(private readonly kakao: KakaoLocal) {}

  private async post<T>(path: string, body: unknown): Promise<T> {
    const r = await fetch(API + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    }).catch((e: Error) => {
      throw new UpstreamException(
        e.name === 'TimeoutError'
          ? `오픈업이 8초 안에 답하지 않았어요 (${path}).`
          : `오픈업에 연결하지 못했어요: ${e.message}`,
      );
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      this.logger.warn(`openub ${path} ${r.status} ${t.slice(0, 200)}`);
      throw new UpstreamException(`오픈업 조회가 실패했어요 (${r.status}).`);
    }
    const text = await r.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      this.logger.warn(`openub ${path} not json: ${text.slice(0, 200)}`);
      throw new UpstreamException(
        `오픈업이 알 수 없는 답을 보냈어요 (${path}).`,
      );
    }
  }

  /** 반경 안 건물 목록 (가까운 순) */
  async around(lat: number, lng: number, radius: number) {
    const toks = obCover(lat, lng, radius);
    const [bd, gp] = await Promise.all([
      this.post<{ bd?: Record<string, ObBd> }>('/v2/bd/hash', {
        cellTokens: toks,
        hashKeys: toks,
        globalParam: { categories: OB_CAT },
      }),
      this.post<Record<string, Record<string, ObGp> | null>>('/v2/gp', {
        hashKeys: toks,
        globalParam: { categories: OB_CAT },
      }),
    ]);
    return buildings(lat, lng, bd?.bd, gp);
  }

  /** 매장 이름 · 주소 → 가장 가까운 건물의 추정 월매출 + 옆 건물 */
  async lookup(q: string): Promise<ObResult> {
    const hits = await this.kakao.search(q);
    const p0 = hits[0];
    if (!p0)
      throw new NotFoundException(
        '위치를 찾지 못했어요. 주소나 "매장명 + 동네"로 다시 넣어 보세요.',
      );
    const B = await this.around(p0.lat, p0.lng, 160);
    if (!B.length)
      throw new NotFoundException('이 위치에는 오픈업 건물 정보가 없어요.');
    const det = await this.post<{ result?: ObDetail }>('/v2/bd/sales', {
      rdnu: B[0].k,
      category: OB_CAT,
    });
    return assemble(
      {
        q,
        place: p0.address,
        isPlace: p0.kind === 'place',
        alts: hits.slice(1, 4).map((h) => h.address),
        lat: p0.lat,
        lng: p0.lng,
      },
      B,
      det?.result ?? {},
    );
  }
}
