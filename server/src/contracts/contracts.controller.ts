import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser, Menu, Public } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  ArchiveDto,
  ArchiveUploadDto,
  ContractDto,
  HqSignDto,
  OpenDto,
  SignDto,
  VoidDto,
} from './contracts.dto';
import { ContractsService } from './contracts.service';

/** 본사: 계약서 메뉴 (전자계약 작성 · 서명 요청 · 본사 서명 · 폐기 · 만료 현황) */
@Controller('api/v1/contracts')
export class ContractsController {
  constructor(private readonly svc: ContractsService) {}

  @Get('templates')
  @Menu('contract', 'READ')
  templates() {
    return this.svc.templates();
  }

  @Get('expiry')
  @Menu('contract', 'READ')
  expiry() {
    return this.svc.expiry();
  }

  @Get()
  @Menu('contract', 'READ')
  list(@Query('kind') kind?: string) {
    return this.svc.list(kind);
  }

  @Post('archive/upload')
  @Menu('contract', 'WRITE')
  archiveUpload(@CurrentUser() actor: AuthUser, @Body() d: ArchiveUploadDto) {
    return this.svc.archiveUpload(actor, d);
  }

  @Post('archive')
  @Menu('contract', 'WRITE')
  archiveCreate(@CurrentUser() actor: AuthUser, @Body() d: ArchiveDto) {
    return this.svc.archiveSave(actor, null, d);
  }

  @Patch('archive/:id')
  @Menu('contract', 'WRITE')
  archiveUpdate(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: ArchiveDto,
  ) {
    return this.svc.archiveSave(actor, id, d);
  }

  /** 보관 파일을 잠깐 열 주소 (10분) */
  @Get(':id/file')
  @Menu('contract', 'READ')
  file(@Param('id') id: string) {
    return this.svc.archiveFile(id);
  }

  @Get(':id')
  @Menu('contract', 'READ')
  detail(@Param('id') id: string) {
    return this.svc.detail(id);
  }

  @Post()
  @Menu('contract', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: ContractDto) {
    return this.svc.create(actor, d);
  }

  @Patch(':id')
  @Menu('contract', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: ContractDto,
  ) {
    return this.svc.update(actor, id, d);
  }

  @Post(':id/send')
  @Menu('contract', 'WRITE')
  send(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.svc.send(actor, id);
  }

  @Post(':id/hq-sign')
  @Menu('contract', 'WRITE')
  hqSign(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: HqSignDto,
  ) {
    return this.svc.hqSign(actor, id, d.signature, d.inputs);
  }

  @Post(':id/void')
  @Menu('contract', 'WRITE')
  void(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: VoidDto,
  ) {
    return this.svc.void(actor, id, d.reason);
  }

  @Delete(':id')
  @Menu('contract', 'WRITE')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.svc.remove(actor, id);
  }
}

/** 서명 페이지 (로그인 없음): 링크 토큰 + 휴대폰 뒤 4자리로 본인 확인 */
@Controller('api/v1/public/sign')
@Public()
export class PublicSignController {
  constructor(private readonly svc: ContractsService) {}

  @Get(':token')
  peek(@Param('token') token: string) {
    return this.svc.peek(token);
  }

  @Post(':token/open')
  @HttpCode(200)
  open(@Param('token') token: string, @Body() d: OpenDto) {
    return this.svc.open(token, d.last4);
  }

  @Post(':token')
  @HttpCode(200)
  sign(@Param('token') token: string, @Body() d: SignDto, @Req() req: Request) {
    return this.svc.sign(token, d.last4, d.signature, d.inputs, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
