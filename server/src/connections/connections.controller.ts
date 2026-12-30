import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  ConnectionDto,
  IgOauthDto,
  RecheckDto,
  TokenDto,
} from './connections.dto';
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
    @Query('kind') kind?: string,
  ) {
    return this.connections.oauthUrl(
      actor,
      scope,
      kind === 'threads' ? 'threads' : 'instagram',
    );
  }

  /** 돌아온 code 저장 (인스타 · 스레드는 state 에 담겨 있다) */
  @Post('ig-oauth/connect')
  @Menu('conn', 'WRITE')
  oauthConnect(@CurrentUser() actor: AuthUser, @Body() d: IgOauthDto) {
    return this.connections.oauthConnect(actor, d.code, d.state);
  }

  @Delete(':id')
  @Menu('conn', 'WRITE')
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.connections.remove(actor, id);
  }
}
