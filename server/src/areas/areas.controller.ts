import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { AreaDto } from './areas.dto';
import { AreasService } from './areas.service';

/** 본사: 상권 분석 메뉴 (저장한 상권) */
@Controller('api/v1/areas')
export class AreasController {
  constructor(private readonly areas: AreasService) {}

  @Get()
  @Menu('area', 'READ')
  list() {
    return this.areas.list();
  }

  @Post()
  @Menu('area', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: AreaDto) {
    return this.areas.create(actor, d);
  }

  @Patch(':id')
  @Menu('area', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: AreaDto,
  ) {
    return this.areas.update(actor, id, d);
  }

  @Delete(':id')
  @Menu('area', 'WRITE')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.areas.remove(actor, id);
  }
}
