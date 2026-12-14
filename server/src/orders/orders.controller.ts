import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Menu, OwnerOnly } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  OrderQueryDto,
  OrderSettingsDto,
  OrderStatusDto,
  OrderSubmitDto,
  ProductDto,
} from './orders.dto';
import { OrdersService } from './orders.service';

/** 본사: 물류 · 발주 메뉴 */
@Controller('api/v1/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @Menu('logi', 'READ')
  list(@Query() q: OrderQueryDto) {
    return this.orders.list(q);
  }

  @Get('settings')
  @Menu('logi', 'READ')
  settings() {
    return this.orders.settings();
  }

  @Put('settings')
  @Menu('logi', 'WRITE')
  saveSettings(@CurrentUser() actor: AuthUser, @Body() d: OrderSettingsDto) {
    return this.orders.saveSettings(actor, d);
  }

  /** 본사 대리 발주 */
  @Post()
  @Menu('logi', 'WRITE')
  proxy(@CurrentUser() actor: AuthUser, @Body() d: OrderSubmitDto) {
    return this.orders.submit(actor, d.storeId ?? '', d);
  }

  @Patch(':id/status')
  @Menu('logi', 'WRITE')
  setStatus(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: OrderStatusDto,
  ) {
    return this.orders.setStatus(actor, id, d);
  }

  /** 점주 대신 취소 (마감 전) */
  @Post(':id/cancel')
  @Menu('logi', 'WRITE')
  cancel(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.orders.cancel(actor, id);
  }

  @Delete(':id')
  @Menu('logi', 'WRITE')
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.orders.remove(actor, id);
  }
}

/** 본사: 물류 품목 */
@Controller('api/v1/products')
export class ProductsController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @Menu('logi', 'READ')
  list() {
    return this.orders.listProducts();
  }

  @Post()
  @Menu('logi', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: ProductDto) {
    return this.orders.createProduct(actor, d);
  }

  @Patch(':id')
  @Menu('logi', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: ProductDto,
  ) {
    return this.orders.updateProduct(actor, id, d);
  }
}

/** 점주 포털: 발주 · 현황 탭 */
@Controller('api/v1/owner/orders')
@OwnerOnly()
export class OwnerOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  home(@CurrentUser() actor: AuthUser, @Query('storeId') storeId?: string) {
    return this.orders.ownerHome(this.orders.ownerStore(actor, storeId));
  }

  @Get('history')
  history(@CurrentUser() actor: AuthUser, @Query('storeId') storeId?: string) {
    return this.orders.ownerHistory(this.orders.ownerStore(actor, storeId));
  }

  @Post()
  submit(@CurrentUser() actor: AuthUser, @Body() d: OrderSubmitDto) {
    return this.orders.submit(
      actor,
      this.orders.ownerStore(actor, d.storeId),
      d,
    );
  }

  @Post(':id/cancel')
  cancel(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.orders.cancel(actor, id);
  }
}
