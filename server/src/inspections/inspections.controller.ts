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
import { ActionDto, InspectionDto, PhotoDto } from './inspections.dto';
import { InspectionsService } from './inspections.service';

/** 본사: 매장 점검(QSC) 메뉴 */
@Controller('api/v1/inspections')
export class InspectionsController {
  constructor(private readonly svc: InspectionsService) {}

  @Get('template')
  @Menu('sv', 'READ')
  template() {
    return this.svc.template();
  }

  @Get('overview')
  @Menu('sv', 'READ')
  overview() {
    return this.svc.overview();
  }

  @Get()
  @Menu('sv', 'READ')
  list(@Query('storeId') storeId?: string) {
    return this.svc.list(storeId);
  }

  @Get('photos/:photoId')
  @Menu('sv', 'READ')
  photo(@Param('photoId') photoId: string) {
    return this.svc.photo(photoId);
  }

  @Delete('photos/:photoId')
  @Menu('sv', 'WRITE')
  @HttpCode(204)
  removePhoto(
    @CurrentUser() actor: AuthUser,
    @Param('photoId') photoId: string,
  ) {
    return this.svc.removePhoto(actor, photoId);
  }

  @Patch('actions/:actionId')
  @Menu('sv', 'WRITE')
  setAction(
    @CurrentUser() actor: AuthUser,
    @Param('actionId') actionId: string,
    @Body() d: ActionDto,
  ) {
    return this.svc.setAction(actor, actionId, d.done);
  }

  @Get(':id')
  @Menu('sv', 'READ')
  detail(@Param('id') id: string) {
    return this.svc.detail(id);
  }

  @Post()
  @Menu('sv', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: InspectionDto) {
    return this.svc.create(actor, d);
  }

  @Patch(':id')
  @Menu('sv', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: InspectionDto,
  ) {
    return this.svc.update(actor, id, d);
  }

  @Delete(':id')
  @Menu('sv', 'WRITE')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.svc.remove(actor, id);
  }

  @Post(':id/photos')
  @Menu('sv', 'WRITE')
  addPhoto(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: PhotoDto,
  ) {
    return this.svc.addPhoto(actor, id, d.itemKey, d.data);
  }

  @Post(':id/share')
  @Menu('sv', 'WRITE')
  share(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.svc.share(actor, id);
  }
}
