import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { assertCanListStores } from './store-view';
import { DeleteStoreDto, StoreDto } from './stores.dto';
import { StoresService } from './stores.service';

/**
 * 매장. 목록은 다른 화면(계정·발주 등)도 쓰므로 어느 메뉴든 보기 권한이 있는 본사 계정이면 본다.
 * 점주 연락처 · 사업자 정보는 매장 메뉴 수정 권한이 있어야 보인다. 수정은 매장 메뉴 수정 권한
 */
@Controller('api/v1/stores')
export class StoresController {
  constructor(private readonly stores: StoresService) {}

  /** 폐업 매장은 매장 메뉴(?closed=1)에서만 보인다. 다른 메뉴는 기본 목록이라 빠진다 */
  @Get()
  list(@CurrentUser() actor: AuthUser, @Query('closed') closed?: string) {
    assertCanListStores(actor);
    return this.stores.list(actor, closed === '1');
  }

  /** 매장 주소 → 좌표 (매장 정보 창의 주소 검색) */
  @Get('geo/geocode')
  @Menu('stores', 'READ')
  geocode(@Query('q') q?: string) {
    const query = (q ?? '').trim();
    if (!query || query.length > 100)
      throw new BadRequestException('주소를 넣어 주세요.');
    return this.stores.geocode(query);
  }

  /** 지도에서 고른 좌표 → 주소 (매장 정보 창의 지도 핀) */
  @Get('geo/reverse')
  @Menu('stores', 'READ')
  reverse(@Query('lat') lat?: string, @Query('lng') lng?: string) {
    const a = Number(lat),
      o = Number(lng);
    if (
      !Number.isFinite(a) ||
      !Number.isFinite(o) ||
      Math.abs(a) > 90 ||
      Math.abs(o) > 180
    )
      throw new BadRequestException('좌표가 올바르지 않아요.');
    return this.stores.reverse(a, o);
  }

  @Get(':id')
  @Menu('stores', 'READ')
  get(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.stores.get(id, actor);
  }

  @Post()
  @Menu('stores', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: StoreDto) {
    return this.stores.create(actor, d);
  }

  @Patch(':id')
  @Menu('stores', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: StoreDto,
  ) {
    return this.stores.update(actor, id, d);
  }

  /** 매장 지우기: 대표 · 운영사만, body.name 에 매장 이름을 똑같이 */
  @Post(':id/delete')
  @Menu('stores', 'WRITE')
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: DeleteStoreDto,
  ) {
    return this.stores.remove(actor, id, d.name);
  }
}
