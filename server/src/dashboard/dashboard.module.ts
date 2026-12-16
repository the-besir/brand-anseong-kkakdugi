import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module';
import { BadgesController } from './badges.controller';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [SalesModule],
  controllers: [DashboardController, BadgesController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
