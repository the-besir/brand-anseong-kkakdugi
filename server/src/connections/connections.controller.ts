import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser, Menu, Public } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ConnectionDto, RecheckDto, TokenDto } from './connections.dto';
import { ConnectionsService } from './connections.service';

/** 연동 메뉴: POS · 물류 등 외부 계정. 비밀번호는 저장만 되고 응답에는 나가지 않는다 */
@Controller('api/v1/connections')
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  @Menu('conn', 'READ')
  list(@CurrentUser() actor: AuthUser) {
    return this.connections.list(actor);
  }

  @Put()
  @Menu('conn', 'WRITE')
  save(@CurrentUser() actor: AuthUser, @Body() d: ConnectionDto) {
    return this.connections.save(actor, d);
  }

  @Put('token')
  @Menu('conn', 'WRITE')
  saveToken(@CurrentUser() actor: AuthUser, @Body() d: TokenDto) {
    return this.connections.saveToken(actor, d);
  }

  @Put('token/recheck')
  @Menu('conn', 'WRITE')
  recheckToken(@CurrentUser() actor: AuthUser, @Body() d: RecheckDto) {
    return this.connections.recheckToken(actor, d);
  }

  /** 인스타 · 스레드 로그인(OAuth) 주소: 인스타는 그 매장 토큰, 스레드는 그 칸(본사) 토큰으로 저장된다 */
  @Get('ig-oauth/url')
  @Menu('conn', 'WRITE')
  oauthUrl(
    @CurrentUser() actor: AuthUser,
    @Query('scope') scope: string,
    @Query('kind') kind: string | undefined,
    @Req() req: Request,
  ) {
    const proto =
      String(req.headers['x-forwarded-proto'] ?? '').split(',')[0] ||
      req.protocol;
    return this.connections.oauthUrl(
      actor,
      scope,
      kind === 'threads' ? 'threads' : 'instagram',
      `${proto}://${req.get('host')}`,
    );
  }

  @Delete(':id')
  @Menu('conn', 'WRITE')
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.connections.remove(actor, id);
  }
}

/** Meta 가 로그인 뒤 브라우저로 부르는 곳 (로그인 없이). 처리한 뒤 관리자 계정 · 로그인 화면으로 보낸다 */
@Controller('api/v1/meta-oauth')
export class MetaOauthController {
  constructor(private readonly connections: ConnectionsService) {}

  @Public()
  @Get(':ch/callback')
  async callback(
    @Param('ch') ch: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Query('error_description') desc: string | undefined,
    @Res() res: Response,
  ) {
    res.redirect(
      await this.connections.oauthReturn(
        ch,
        code,
        state,
        error ? (error === 'access_denied' ? error : desc || error) : undefined,
      ),
    );
  }
}
