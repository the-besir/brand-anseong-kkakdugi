import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { VoiceLogDto } from './voice-log.dto';
import { VoiceLogService } from './voice-log.service';

const daysOf = (d?: string) => Math.min(365, Math.max(1, Number(d) || 30));

/** 깍두기 호출 기록 · 인식률 시험. 화면이 모아서 보내고, 음성 설정 탭이 요약을 읽는다 */
@Controller('api/v1/ai/voice-log')
@Menu('ai', 'READ')
export class VoiceLogController {
  constructor(private readonly svc: VoiceLogService) {}

  @Post()
  @HttpCode(200)
  record(@CurrentUser() user: AuthUser, @Body() d: VoiceLogDto) {
    return this.svc.record(user, d.events);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('days') days?: string) {
    return this.svc.summary(user, daysOf(days));
  }

  @Get()
  rows(@CurrentUser() user: AuthUser, @Query('days') days?: string) {
    return this.svc.rows(user, daysOf(days));
  }
}
