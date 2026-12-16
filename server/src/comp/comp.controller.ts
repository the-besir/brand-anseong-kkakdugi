import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { DlvRatingDto } from './comp.dto';
import { CompService } from './comp.service';

/** 본사: 경쟁 · 배달 메뉴 */
@Controller('api/v1/comp')
export class CompController {
  constructor(private readonly comp: CompService) {}

  /** 매장마다 마지막으로 찾은 주변 경쟁점 */
  @Get('near')
  @Menu('comp', 'READ')
  near() {
    return this.comp.nearAll();
  }

  /** 한 매장 주변 경쟁점 다시 찾기 */
  @Post('near/:storeId')
  @Menu('comp', 'WRITE')
  scan(@CurrentUser() actor: AuthUser, @Param('storeId') storeId: string) {
    return this.comp.scan(actor, storeId);
  }

  /** 매장별 최근 30일 배달 · 포장 + 배달앱 평점 */
  @Get('dlv')
  @Menu('comp', 'READ')
  dlv() {
    return this.comp.dlv();
  }

  @Put('dlv/:storeId')
  @Menu('comp', 'WRITE')
  rating(
    @CurrentUser() actor: AuthUser,
    @Param('storeId') storeId: string,
    @Body() d: DlvRatingDto,
  ) {
    return this.comp.setRating(actor, storeId, d);
  }
}
