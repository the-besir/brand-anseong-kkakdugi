import { OrderRoutines } from './orders.routines';
import { Module } from '@nestjs/common';
import {
  OrdersController,
  OwnerOrdersController,
  ProductsController,
} from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  controllers: [OrdersController, ProductsController, OwnerOrdersController],
  providers: [OrdersService, OrderRoutines],
  exports: [OrdersService],
})
export class OrdersModule {}
