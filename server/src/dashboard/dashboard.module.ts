import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module';
import { DashboardController } from './dashboard.controller';

@Module({ imports: [SalesModule], controllers: [DashboardController] })
export class DashboardModule {}
