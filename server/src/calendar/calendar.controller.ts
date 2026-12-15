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
} from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { CalEventDto, CalRangeDto } from './calendar.dto';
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
