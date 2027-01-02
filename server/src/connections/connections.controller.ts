import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser, Menu, Public } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  ConnectionDto,
  InviteDto,
  RecheckDto,
  TokenDto,
} from './connections.dto';
import { ConnectionsService, invHtml } from './connections.service';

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

  /** 사장님 공유 링크 (7일): 열어서 인스타 · 스레드로 로그인하면 그 매장 칸에 저장된다 */
  @Post('ig-oauth/invite')
  @Menu('conn', 'WRITE')
  invite(
    @CurrentUser() actor: AuthUser,
    @Body() d: InviteDto,
    @Req() req: Request,
  ) {
    return this.connections.inviteLink(actor, d.scope, serverOf(req));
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

  /** 사장님 공유 링크 화면 (로그인 없이) */
  @Public()
  @Get('invite/:t')
  async invitePage(
    @Param('t') t: string,
    @Query()
    q: { meta_ok?: string; meta_error?: string; ch?: string; msg?: string },
    @Res() res: Response,
  ) {
    res
      .type('html')
      .set('Cache-Control', 'no-store')
      .set('Referrer-Policy', 'no-referrer')
      .send(await this.connections.invitePage(t, q));
  }

  /** 공유 링크의 로그인 버튼 → Meta 로그인 */
  @Public()
  @Get('invite/:t/start')
  inviteStart(
    @Param('t') t: string,
    @Query('kind') kind: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    try {
      res.redirect(this.connections.inviteStart(t, kind, serverOf(req)).url);
    } catch (e) {
      res
        .status(400)
        .type('html')
        .send(invHtml({ error: (e as Error).message }));
    }
  }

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

/** 이 서버 주소 (API_URL 이 없을 때 Meta 가 돌아올 곳) */
function serverOf(req: Request) {
  const proto =
    String(req.headers['x-forwarded-proto'] ?? '').split(',')[0] ||
    req.protocol;
  return `${proto}://${req.get('host')}`;
}
