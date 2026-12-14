import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Menu, OwnerOnly } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ownerStore } from '../auth/owner-store';
import {
  AckDto,
  AnswerDto,
  DisagreeDto,
  NoticeDto,
  NoticeResultDto,
  OwnerRequestDto,
  SignDto,
} from './notices.dto';
import { NoticesService } from './notices.service';

/** 본사: 점주 소통 메뉴 (공지 · 필수품목 협의 · 동의서 · 점주 요청) */
@Controller('api/v1')
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get('notices')
  @Menu('notice', 'READ')
  list() {
    return this.notices.list();
  }

  @Get('notices/:id')
  @Menu('notice', 'READ')
  detail(@Param('id') id: string) {
    return this.notices.detail(id);
  }

  @Post('notices')
  @Menu('notice', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: NoticeDto) {
    return this.notices.create(actor, d);
  }

  @Patch('notices/:id')
  @Menu('notice', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: NoticeDto,
  ) {
    return this.notices.update(actor, id, d);
  }

  @Post('notices/:id/result')
  @Menu('notice', 'WRITE')
  result(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: NoticeResultDto,
  ) {
    return this.notices.result(actor, id, d);
  }

  @Post('notices/:id/remind')
  @Menu('notice', 'WRITE')
  remind(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.notices.remind(actor, id);
  }

  @Delete('notices/:id')
  @Menu('notice', 'WRITE')
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.notices.remove(actor, id);
  }

  @Get('owner-requests')
  @Menu('notice', 'READ')
  requests() {
    return this.notices.requests();
  }

  @Patch('owner-requests/:id')
  @Menu('notice', 'WRITE')
  answer(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: AnswerDto,
  ) {
    return this.notices.answer(actor, id, d);
  }
}

/** 점주 포털: 공지 · 요청 탭 */
@Controller('api/v1/owner')
@OwnerOnly()
export class OwnerNoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get('notices')
  list(@CurrentUser() actor: AuthUser, @Query('storeId') storeId?: string) {
    return this.notices.ownerList(ownerStore(actor, storeId));
  }

  @Get('notices/unread')
  unread(@CurrentUser() actor: AuthUser, @Query('storeId') storeId?: string) {
    return this.notices.unread(ownerStore(actor, storeId));
  }

  @Post('notices/:id/ack')
  ack(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: AckDto,
    @Query('storeId') storeId?: string,
  ) {
    return this.notices.ack(actor, ownerStore(actor, storeId), id, d.opinion);
  }

  @Post('notices/:id/sign')
  sign(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: SignDto,
    @Query('storeId') storeId?: string,
  ) {
    return this.notices.sign(actor, ownerStore(actor, storeId), id, d);
  }

  @Post('notices/:id/disagree')
  disagree(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: DisagreeDto,
    @Query('storeId') storeId?: string,
  ) {
    return this.notices.disagree(
      actor,
      ownerStore(actor, storeId),
      id,
      d.reason,
    );
  }

  @Post('requests')
  createRequest(
    @CurrentUser() actor: AuthUser,
    @Body() d: OwnerRequestDto,
    @Query('storeId') storeId?: string,
  ) {
    return this.notices.createRequest(actor, ownerStore(actor, storeId), d);
  }
}
