import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { kstDate } from '../common/kst';
import { CollectorService } from '../collector/collector.service';
import { DailyInputDto } from './sales.dto';
import { SalesService } from './sales.service';

@Controller('api/v1/sales')
@Menu('sales', 'READ')
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly collector: CollectorService,
  ) {}

  /** 고객 분석 재료: 최근 months 달(기본 12, 최대 36) 리뷰 방문 정보 · 영수증 단가 */
  @Get('customers')
  customers(@Query('months') months?: string) {
    return this.sales.customers(Number(months ?? 12));
  }

  /** 고객 분석: 맥미니가 매장마다 네이버 리뷰를 끝까지 다시 읽어 방문 정보를 채운다 */
  @Post('customers/refresh')
  @Menu('sales', 'WRITE')
  refreshCustomers() {
    return this.collector.enqueueReviews(
      new Date().toISOString().slice(0, 13),
      true,
    );
  }

  @Get('monthly')
  monthly(@Query('year') year?: string) {
    return this.sales.monthly(Number(year ?? kstDate().slice(0, 4)));
  }

  @Get('daily')
  daily(@Query('month') month?: string) {
    return this.sales.daily(month ?? kstDate().slice(0, 7));
  }

  /** 기간 일매출 원본 (채널 · 주문 수 포함). from·to 는 YYYY-MM-DD, 최대 400일 */
  @Get('days')
  days(@Query('from') from: string, @Query('to') to: string) {
    return this.sales.days(from, to);
  }

  /** 기간 시간대별 매출 (POS 수집분) */
  @Get('hourly')
  hourly(@Query('from') from: string, @Query('to') to: string) {
    return this.sales.hourly(from, to);
  }

  /** 월별 메뉴 판매 (from·to 는 YYYY-MM) */
  @Get('menu')
  menu(@Query('from') from: string, @Query('to') to: string) {
    return this.sales.menu(from, to);
  }

  /** 오늘 실시간 매출 (POS 수집분, 매장당 한 줄) */
  @Get('live')
  live() {
    return this.sales.live();
  }

  /** 일매출 직접 입력. 같은 날 값이 있으면 덮어쓴다 */
  @Post('daily')
  @Menu('sales', 'WRITE')
  saveDaily(@CurrentUser() actor: AuthUser, @Body() d: DailyInputDto) {
    return this.sales.saveDaily(actor, d);
  }
}
