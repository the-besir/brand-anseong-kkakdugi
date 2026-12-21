import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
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

  @Get()
  list(@CurrentUser() actor: AuthUser) {
    assertCanListStores(actor);
    return this.stores.list(actor);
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
