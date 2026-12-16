import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { GeoSearch } from './geo-search';
import { Openub } from './openub';

/** 본사: 상권 분석의 주소 검색 (네이버 · 카카오) · 오픈업 매출 조회 */
@Controller('api/v1/geo')
export class GeoController {
  constructor(
    private readonly geo: GeoSearch,
    private readonly openub: Openub,
  ) {}

  @Get('search')
  @Menu('area', 'READ')
  search(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (!query || query.length > 100)
      throw new BadRequestException('주소나 장소 이름을 넣어 주세요.');
    return this.geo.search(query);
  }

  /** 매장 이름 · 주소로 오픈업 추정 월매출 조회를 맥미니에 맡긴다 → { jobId, place, lat, lng } */
  @Get('openub')
  @Menu('area', 'READ')
  openubLookup(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (!query || query.length > 100)
      throw new BadRequestException('매장 이름이나 주소를 넣어 주세요.');
    return this.openub.lookup(query);
  }

  /** 오픈업 조회 진행 상황 → { status, error, result } */
  @Get('openub/jobs/:id')
  @Menu('area', 'READ')
  openubStatus(@Param('id') id: string) {
    return this.openub.status(id);
  }
}
