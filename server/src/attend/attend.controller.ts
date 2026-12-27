import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  PayConfigDto,
  PayConfirmDto,
  PayQueryDto,
  PunchQueryDto,
  PunchSaveDto,
  SiteDto,
  StaffLeaveDto,
  StaffSaveDto,
} from './attend.dto';
import { AttendService } from './attend.service';

/** 본사: 출/퇴근 관리 (기록 · 계정 · 분석) */
@Controller('api/v1/attend')
export class AttendController {
  constructor(private readonly attend: AttendService) {}

  @Get('overview')
  @Menu('attend', 'READ')
  overview() {
    return this.attend.overview();
  }

  /* 매장 출근 위치 */
  @Get('sites')
  @Menu('attend', 'READ')
  sites() {
    return this.attend.sites();
  }

  @Put('sites/:storeId')
  @Menu('attend', 'WRITE')
  saveSite(
    @CurrentUser() actor: AuthUser,
    @Param('storeId') storeId: string,
    @Body() d: SiteDto,
  ) {
    return this.attend.saveSite(actor, storeId, d);
  }

  @Get('geocode')
  @Menu('attend', 'READ')
  geocode(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (!query || query.length > 100)
      throw new BadRequestException('주소를 넣어 주세요.');
    return this.attend.geocode(query);
  }

  /** 지도에서 고른 좌표 → 주소 (출근 위치 핀) */
  @Get('reverse')
  @Menu('attend', 'READ')
  reverse(@Query('lat') lat?: string, @Query('lng') lng?: string) {
    const a = Number(lat),
      o = Number(lng);
    if (
      !Number.isFinite(a) ||
      !Number.isFinite(o) ||
      Math.abs(a) > 90 ||
      Math.abs(o) > 180
    )
      throw new BadRequestException('좌표가 올바르지 않아요.');
    return this.attend.reverse(a, o);
  }

  /* 직원 계정 */
  @Get('staff')
  @Menu('attend', 'READ')
  staff(@Query('storeId') storeId?: string) {
    return this.attend.staffList(storeId || undefined);
  }

  @Post('staff')
  @Menu('attend', 'WRITE')
  createStaff(@CurrentUser() actor: AuthUser, @Body() d: StaffSaveDto) {
    return this.attend.createStaff(actor, d);
  }

  @Patch('staff/:id')
  @Menu('attend', 'WRITE')
  @HttpCode(204)
  updateStaff(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: StaffSaveDto,
  ) {
    return this.attend.updateStaff(actor, id, d);
  }

  @Post('staff/:id/reset-password')
  @Menu('attend', 'WRITE')
  @HttpCode(200)
  reset(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.attend.resetPassword(actor, id);
  }

  @Post('staff/:id/leave')
  @Menu('attend', 'WRITE')
  @HttpCode(204)
  leave(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: StaffLeaveDto,
  ) {
    return this.attend.leave(actor, id, d);
  }

  /* 기록 */
  @Get('punches')
  @Menu('attend', 'READ')
  punches(@Query() q: PunchQueryDto) {
    return this.attend.punches(q);
  }

  @Post('punches')
  @Menu('attend', 'WRITE')
  addPunch(@CurrentUser() actor: AuthUser, @Body() d: PunchSaveDto) {
    return this.attend.addPunch(actor, d);
  }

  @Patch('punches/:id')
  @Menu('attend', 'WRITE')
  @HttpCode(204)
  updatePunch(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: PunchSaveDto,
  ) {
    return this.attend.updatePunch(actor, id, d);
  }

  @Delete('punches/:id')
  @Menu('attend', 'WRITE')
  @HttpCode(204)
  deletePunch(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.attend.deletePunch(actor, id);
  }

  @Get('requests')
  @Menu('attend', 'READ')
  requests(@Query('status') status?: string) {
    return this.attend.requests(
      status === 'all' || status === 'done' ? status : 'open',
    );
  }

  @Post('requests/:id/done')
  @Menu('attend', 'WRITE')
  @HttpCode(204)
  done(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.attend.doneRequest(actor, id);
  }

  /* 분석 (월급) */
  @Get('pay')
  @Menu('attend', 'READ')
  pay(@Query() q: PayQueryDto) {
    return this.attend.pay(q.month);
  }

  @Post('pay/confirm')
  @Menu('attend', 'WRITE')
  @HttpCode(200)
  confirm(@CurrentUser() actor: AuthUser, @Body() d: PayConfirmDto) {
    return this.attend.confirm(actor, d.month, d.storeId);
  }

  @Post('pay/unconfirm')
  @Menu('attend', 'WRITE')
  @HttpCode(204)
  unconfirm(@CurrentUser() actor: AuthUser, @Body() d: PayConfirmDto) {
    return this.attend.unconfirm(actor, d.month, d.storeId);
  }

  @Get('config')
  @Menu('attend', 'READ')
  config() {
    return this.attend.getConfig();
  }

  @Put('config')
  @Menu('attend', 'WRITE')
  setConfig(@CurrentUser() actor: AuthUser, @Body() d: PayConfigDto) {
    return this.attend.setConfig(actor, d);
  }
}
