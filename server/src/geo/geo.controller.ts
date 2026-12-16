import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { KakaoLocal } from './kakao-local';
import { Openub } from './openub';

/** 본사: 상권 분석의 주소 검색 (카카오 로컬) · 오픈업 매출 조회 */
@Controller('api/v1/geo')
export class GeoController {
  constructor(
    private readonly kakao: KakaoLocal,
    private readonly openub: Openub,
  ) {}

  @Get('search')
  @Menu('area', 'READ')
  search(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (!query || query.length > 100)
      throw new BadRequestException('주소나 장소 이름을 넣어 주세요.');
    return this.kakao.search(query);
  }

  /** 매장 이름 · 주소로 오픈업 공개 추정 월매출 (건물 합계 + 160m 안 옆 건물) */
  @Get('openub')
  @Menu('area', 'READ')
  openubLookup(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (!query || query.length > 100)
      throw new BadRequestException('매장 이름이나 주소를 넣어 주세요.');
    return this.openub.lookup(query);
  }
}
