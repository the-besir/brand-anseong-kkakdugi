import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { KakaoLocal } from './kakao-local';

/** 본사: 상권 분석의 주소 검색 (카카오 로컬) */
@Controller('api/v1/geo')
export class GeoController {
  constructor(private readonly kakao: KakaoLocal) {}

  @Get('search')
  @Menu('area', 'READ')
  search(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (!query || query.length > 100)
      throw new BadRequestException('주소나 장소 이름을 넣어 주세요.');
    return this.kakao.search(query);
  }
}
