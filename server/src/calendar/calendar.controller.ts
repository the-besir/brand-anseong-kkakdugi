import {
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
  CalChooseDto,
  CalConnectDto,
  CalEventDto,
  CalRangeDto,
} from './calendar.dto';
import { CalendarService } from './calendar.service';

/** 본사: 캘린더 메뉴 */
@Controller('api/v1/calendar')
export class CalendarController {
  constructor(private readonly cal: CalendarService) {}

  @Get('status')
  @Menu('cal', 'READ')
  status() {
    return this.cal.status();
  }

  /** 구글 로그인 화면 주소. 화면이 이 주소로 보내고, 구글은 ADMIN_URL/cal/google 로 돌아온다 */
  @Get('google/auth-url')
  @Menu('cal', 'WRITE')
  authUrl(@CurrentUser() actor: AuthUser) {
    return this.cal.authUrl(actor);
  }

  /** 구글에서 돌아온 code · state 로 연결 */
  @Post('google/connect')
  @Menu('cal', 'WRITE')
  connect(@CurrentUser() actor: AuthUser, @Body() d: CalConnectDto) {
    return this.cal.connect(actor, d.code, d.state);
  }

  @Delete('google')
  @Menu('cal', 'WRITE')
  disconnect(@CurrentUser() actor: AuthUser) {
    return this.cal.disconnect(actor);
  }

  /** 쓸 구글 캘린더 고르기. id 가 비면 자동으로 다시 고른다 */
  @Put('google')
  @Menu('cal', 'WRITE')
  choose(@CurrentUser() actor: AuthUser, @Body() d: CalChooseDto) {
    return this.cal.choose(actor, d.id || null);
  }

  @Get('events')
  @Menu('cal', 'READ')
  list(@Query() q: CalRangeDto) {
    return this.cal.list(q.from, q.to);
  }

  @Post('events')
  @Menu('cal', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: CalEventDto) {
    return this.cal.create(actor, d);
  }

  @Patch('events/:id')
  @Menu('cal', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: CalEventDto,
  ) {
    return this.cal.update(actor, id, d);
  }

  @Delete('events/:id')
  @Menu('cal', 'WRITE')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.cal.remove(actor, id);
  }
}
