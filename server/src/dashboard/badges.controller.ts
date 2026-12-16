import { Controller, Get } from '@nestjs/common';
import { AnyUser, CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { DashboardService } from './dashboard.service';

/** 사이드바 · 하단바 메뉴 배지 (기존 navBadge). 볼 수 있는 메뉴의 건수만 준다 */
@Controller('api/v1/badges')
export class BadgesController {
  constructor(private readonly dash: DashboardService) {}

  @Get()
  @AnyUser()
  badges(@CurrentUser() me: AuthUser) {
    if (me.kind === 'OWNER') return {};
    return this.dash.badges(me.access);
  }
}
