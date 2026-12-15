import { Injectable } from '@nestjs/common';
import { dbDate, kstDate } from '../common/kst';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import { OrdersService } from './orders.service';

/** 발주 루틴: 마감 1시간 전, 평소 발주하는 매장 가운데 오늘 아직 안 한 매장 점주에게 알림 (기본 꺼짐) */
@Injectable()
export class OrderRoutines {
  constructor(
    routines: RoutinesService,
    private readonly orders: OrdersService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {
    routines.define({
      key: 'order.cutoff',
      phase2: true,
      label: '발주 마감 임박 알림',
      desc: '마감 1시간 전(기본 14:00)에 최근 14일 안에 발주한 적 있는 매장 중 오늘 발주가 없는 매장 점주에게 알림. 휴무일 매장은 뺀다. 마감 시각을 바꾸면 일정도 같이 바꾸세요',
      schedule: '0 14 * * *',
      enabledByDefault: false,
      run: () => this.remind(),
    });
  }

  async remind() {
    const cut = await this.orders.cutoff();
    if (!cut.open) return { status: 'skipped', reason: '이미 마감' };
    const today = kstDate();
    const dow = dbDate(today).getUTCDay();
    const since = new Date(dbDate(today).getTime() - 14 * 86_400_000);
    const [stores, recent, todays] = await Promise.all([
      this.prisma.store.findMany({
        where: { status: 'OPEN', type: { not: 'PARTNER' } },
        select: { id: true, closedDays: true },
      }),
      this.prisma.order.findMany({
        where: { orderDate: { gte: since } },
        select: { storeId: true },
        distinct: ['storeId'],
      }),
      this.prisma.order.findMany({
        where: {
          orderDate: dbDate(today),
          status: { notIn: ['CANCELED', 'REJECTED'] },
        },
        select: { storeId: true },
        distinct: ['storeId'],
      }),
    ]);
    const regular = new Set(recent.map((o) => o.storeId));
    const done = new Set(todays.map((o) => o.storeId));
    const target = stores
      .filter(
        (s) =>
          regular.has(s.id) && !done.has(s.id) && !s.closedDays.includes(dow),
      )
      .map((s) => s.id);
    if (!target.length) return { status: 'skipped' };
    await this.notifications.notifyStoreOwners(target, {
      kind: 'order.cutoff',
      title: `오늘 발주는 오후 ${cut.cutoffHour - 12}시에 마감돼요`,
      body: '아직 오늘 발주가 없어요. 필요한 품목이 있으면 마감 전에 넣어 주세요.',
      link: '/order',
    });
    return { stores: target.length };
  }
}
