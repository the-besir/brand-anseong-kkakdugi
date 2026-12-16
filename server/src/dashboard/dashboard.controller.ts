import { Controller, Get } from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { dbDate, kstDate } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';
import { SalesService } from '../sales/sales.service';
import { DashboardService } from './dashboard.service';

/** 본사 대시보드 요약 */
@Controller('api/v1/dashboard')
@Menu('dash', 'READ')
export class DashboardController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
    private readonly dash: DashboardService,
  ) {}

  /** 리뷰 · SNS 숫자 · 메뉴 TOP 5 · 오늘 실시간 · 챙길 일 */
  @Get('insights')
  insights() {
    return this.dash.insights();
  }

  @Get()
  async summary() {
    const today = kstDate();
    const monthStart = dbDate(`${today.slice(0, 7)}-01`);
    const [stores, latest, mtd, ordersToday, pending] = await Promise.all([
      this.prisma.store.groupBy({
        by: ['type'],
        where: { status: 'OPEN', type: { not: 'PARTNER' } },
        _count: true,
      }),
      this.sales.latestDay(),
      this.prisma.dailySales.aggregate({
        where: { date: { gte: monthStart } },
        _sum: { total: true },
      }),
      this.prisma.order.count({
        where: {
          orderDate: dbDate(today),
          status: { notIn: ['CANCELED', 'REJECTED'] },
        },
      }),
      this.prisma.approval.count({ where: { status: 'PENDING' } }),
    ]);
    return {
      today,
      stores: {
        direct: stores.find((s) => s.type === 'DIRECT')?._count ?? 0,
        franchise: stores.find((s) => s.type === 'FRANCHISE')?._count ?? 0,
      },
      latest,
      monthToDate: mtd._sum.total ?? 0,
      ordersToday,
      pendingApprovals: pending,
    };
  }
}
