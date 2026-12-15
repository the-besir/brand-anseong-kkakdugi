import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { RoutinesService } from './routines.service';

class RoutineUpdateDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  /** cron 식. 빈 값이면 기본 일정으로 */
  @IsOptional() @IsString() @MaxLength(100) schedule?: string | null;
}

/** 본사: 루틴 메뉴 (자동 수집 · 알림 실행 현황) */
@Controller('api/v1/routines')
export class RoutinesController {
  constructor(private readonly routines: RoutinesService) {}

  @Get()
  @Menu('routines', 'READ')
  list() {
    return this.routines.list();
  }

  @Get('runs')
  @Menu('routines', 'READ')
  runs(@Query('key') key?: string, @Query('limit') limit?: string) {
    return this.routines.runs(key, Number(limit) || 50);
  }

  @Patch(':key')
  @Menu('routines', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('key') key: string,
    @Body() d: RoutineUpdateDto,
  ) {
    return this.routines.update(actor, key, d);
  }

  @Post(':key/run')
  @Menu('routines', 'WRITE')
  run(@CurrentUser() actor: AuthUser, @Param('key') key: string) {
    return this.routines.runNow(actor, key);
  }
}
