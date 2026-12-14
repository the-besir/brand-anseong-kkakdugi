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
import { LeadDto, LeadQueryDto } from './leads.dto';
import { LeadsService } from './leads.service';

/** 본사: 가맹 개설 메뉴 (창업 문의 → 상담 → 정보공개서 · 숙려 기간 → 계약 → 오픈) */
@Controller('api/v1/leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get('meta')
  @Menu('open', 'READ')
  meta() {
    return this.leads.meta();
  }

  @Get('summary')
  @Menu('open', 'READ')
  summary() {
    return this.leads.summary();
  }

  @Get()
  @Menu('open', 'READ')
  list(@Query() q: LeadQueryDto) {
    return this.leads.list(q.stage);
  }

  @Get(':id')
  @Menu('open', 'READ')
  detail(@Param('id') id: string) {
    return this.leads.detail(id);
  }

  @Post()
  @Menu('open', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: LeadDto) {
    return this.leads.create(actor, d);
  }

  @Patch(':id')
  @Menu('open', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: LeadDto,
  ) {
    return this.leads.update(actor, id, d);
  }

  @Delete(':id')
  @Menu('open', 'WRITE')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.leads.remove(actor, id);
  }
}
