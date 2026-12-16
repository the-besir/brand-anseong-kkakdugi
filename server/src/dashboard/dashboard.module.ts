import { Module } from '@nestjs/common';
import { SalesModule } from '../sales/sales.module';
import { BadgesController } from './badges.controller';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { NewsController } from './news.controller';
import { NewsService } from './news.service';

@Module({
  imports: [SalesModule],
  controllers: [DashboardController, BadgesController, NewsController],
  providers: [DashboardService, NewsService],
  exports: [DashboardService, NewsService],
})
export class DashboardModule {}
