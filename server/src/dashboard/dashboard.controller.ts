import { Controller, Get } from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { DashboardService } from './dashboard.service';

/** 본사 대시보드 요약 */
@Controller('api/v1/dashboard')
@Menu('dash', 'READ')
export class DashboardController {
  constructor(private readonly dash: DashboardService) {}

  /** 리뷰 · SNS 숫자 · 메뉴 TOP 5 · 오늘 실시간 · 챙길 일 */
  @Get('insights')
  insights() {
    return this.dash.insights();
  }

  @Get()
  summary() {
    return this.dash.summary();
  }
}
