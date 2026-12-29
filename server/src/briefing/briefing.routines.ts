import { Injectable } from '@nestjs/common';
import type { OrderStatus } from '@prisma/client';
import { isHqFull } from '@the-besir/shared';
import { dbDate, kstDate } from '../common/kst';
import { reviewSentiment } from '../mkt/sentiment';
import {
  NotificationsService,
  type NewNotification,
} from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import {
  addDays,
  evening,
  morning,
  weekly,
  type Push,
  type ReviewCount,
  type StoreAmount,
} from './briefing-rules';

/** 한국 시간 그날 0시 */
const kstStart = (ymd: string) => new Date(`${ymd}T00:00:00+09:00`);
/** 발주는 2차 기능: PHASE2=on 일 때만 문장에 넣는다 */
const phase2 = () => process.env.PHASE2 === 'on';
/** 취소 · 반려 · 저장만 한 발주는 세지 않는다 */
const LIVE_ORDER = {
  notIn: ['DRAFT', 'REJECTED', 'CANCELED'] as OrderStatus[],
};
/** 답글이 필요한 리뷰 (대시보드와 같은 기준) */
const TODO = ['none', 'drafting', 'failed'];

/**
 * 아침 브리핑 · 마감 리포트 · 주간 리포트를 정해진 시간에 본사 앱 푸시 + 알림함으로 (AI 없이 정해진 문장 틀).
 * 받는 사람: '오늘의 브리핑' 메뉴를 볼 수 있는 본사 계정. 루틴 화면에서 끄거나 시각을 바꾸고, '지금 실행'으로 시험할 수 있다.
 */
@Injectable()
export class BriefingRoutines {
  constructor(
    routines: RoutinesService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {
    routines.define({
      key: 'briefing.morning',
      label: '아침 브리핑 알림',
      desc: '매일 07:30 어제 매출(지난주 같은 요일 대비 · 1위 · 최하) · 새 리뷰와 부정 리뷰 · 답글 안 단 리뷰 · 승인 대기를 본사 앱 푸시로',
      schedule: '30 7 * * *',
      run: () => this.send('briefing.morning', this.morning()),
    });
    routines.define({
      key: 'report.evening',
      label: '오늘 마감 리포트 알림',
      desc: '매일 22:00 오늘 실시간 매출(POS) · 지난주 같은 요일 대비 · 1위 · 최하 · 오늘 새 리뷰 · 승인 대기를 본사 앱 푸시로',
      schedule: '0 22 * * *',
      run: () => this.send('report.evening', this.evening()),
    });
    routines.define({
      key: 'report.weekly',
      label: '주간 리포트 알림',
      desc: '매주 월 10:30 지난주(월~일) 매출 · 그 전 주 대비 · 1위 · 최하 · 10% 넘게 오르내린 매장 · 리뷰를 본사 앱 푸시로',
      schedule: '30 10 * * 1',
      run: () => this.send('report.weekly', this.weekly()),
    });
  }

  private async send(kind: string, make: Promise<Push>) {
    const p = await make;
    const to = await this.recipients();
    if (!to.length) return { status: 'skipped', reason: '받을 본사 계정 없음' };
    const n: NewNotification = {
      kind,
      title: p.title,
      body: p.body,
      link: '/brief',
    };
    await this.notifications.notifyUsers(to, n);
    return { sent: to.length, title: p.title, body: p.body };
  }

  /** '오늘의 브리핑' 메뉴를 볼 수 있는 본사 계정 */
  private async recipients() {
    const users = await this.prisma.user.findMany({
      where: { kind: 'HQ', active: true },
      include: { permissions: true },
    });
    return users
      .filter(
        (u) =>
          isHqFull(u) ||
          u.permissions.some((p) => p.menu === 'brief' && p.access !== 'NONE'),
      )
      .map((u) => u.id);
  }

  // ───────── 문장 재료

  async morning(): Promise<Push> {
    const today = kstDate();
    const yd = addDays(today, -1);
    const [sales, lastWeek, reviews, todo, approvals, deliveries] =
      await Promise.all([
        this.salesOn(yd),
        this.salesOn(addDays(yd, -7)),
        this.reviews(yd, today),
        this.prisma.review.count({
          where: {
            replyStatus: { in: TODO },
            firstSeenAt: { gte: kstStart(addDays(today, -30)) },
          },
        }),
        this.prisma.approval.count({ where: { status: 'PENDING' } }),
        phase2() ? this.deliveries(today) : Promise.resolve(undefined),
      ]);
    return morning({
      today,
      sales,
      lastWeek,
      reviews,
      todo,
      approvals,
      deliveries,
    });
  }

  async evening(): Promise<Push> {
    const today = kstDate();
    const names = await this.storeNames();
    const rows = await this.prisma.liveSales.findMany({
      where: { date: dbDate(today) },
    });
    const live = rows
      .filter((r) => names.has(r.storeId))
      .map((r) => ({
        store: names.get(r.storeId)!,
        total: r.total,
        orders: r.orders,
      }));
    const last = rows.reduce<Date | null>(
      (a, r) => (!a || r.at > a ? r.at : a),
      null,
    );
    const asOf = last
      ? new Date(last.getTime() + 9 * 3600_000).toISOString().slice(11, 16)
      : null;
    const [lastWeek, reviews, approvals, orders] = await Promise.all([
      this.salesOn(addDays(today, -7)),
      this.reviews(today, addDays(today, 1)),
      this.prisma.approval.count({ where: { status: 'PENDING' } }),
      phase2()
        ? this.prisma.order.count({
            where: { orderDate: dbDate(today), status: LIVE_ORDER },
          })
        : Promise.resolve(undefined),
    ]);
    return evening({ today, live, asOf, lastWeek, reviews, approvals, orders });
  }

  async weekly(): Promise<Push> {
    const today = kstDate();
    // 지난주 월~일 (월요일에 돌면 어제가 일요일)
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    const to = addDays(today, -(dow === 0 ? 7 : dow));
    const from = addDays(to, -6);
    const [cur, prev, days, reviews, orders] = await Promise.all([
      this.salesRange(from, to),
      this.salesRange(addDays(from, -7), addDays(to, -7)),
      this.prisma.dailySales
        .findMany({
          where: { date: { gte: dbDate(from), lte: dbDate(to) } },
          distinct: ['date'],
          select: { date: true },
        })
        .then((L) => L.length),
      this.reviews(from, addDays(to, 1)),
      phase2()
        ? this.prisma.order
            .aggregate({
              where: {
                orderDate: { gte: dbDate(from), lte: dbDate(to) },
                status: LIVE_ORDER,
              },
              _count: { _all: true },
              _sum: { total: true },
            })
            .then((a) => ({
              n: a._count?._all ?? 0,
              total: a._sum?.total ?? 0,
            }))
        : Promise.resolve(undefined),
    ]);
    return weekly({ from, to, cur, prev, days, reviews, orders });
  }

  /** 거래처를 뺀 매장 이름 */
  private async storeNames() {
    const L = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      select: { id: true, name: true },
    });
    return new Map(L.map((s) => [s.id, s.name]));
  }

  private async salesOn(ymd: string): Promise<StoreAmount[]> {
    return this.salesRange(ymd, ymd);
  }

  private async salesRange(from: string, to: string): Promise<StoreAmount[]> {
    const [names, g] = await Promise.all([
      this.storeNames(),
      this.prisma.dailySales.groupBy({
        by: ['storeId'],
        where: { date: { gte: dbDate(from), lte: dbDate(to) } },
        _sum: { total: true },
      }),
    ]);
    return g
      .filter((r) => names.has(r.storeId) && (r._sum.total ?? 0) > 0)
      .map((r) => ({ store: names.get(r.storeId)!, total: r._sum.total ?? 0 }));
  }

  /** [from, to) 날짜에 새로 들어온 리뷰 수 · 부정 리뷰 수 */
  private async reviews(from: string, to: string): Promise<ReviewCount> {
    const L = await this.prisma.review.findMany({
      where: { firstSeenAt: { gte: kstStart(from), lt: kstStart(to) } },
      select: { body: true, rating: true, aiSent: true },
    });
    return {
      n: L.length,
      neg: L.filter((r) => reviewSentiment(r).s === 'neg').length,
    };
  }

  private async deliveries(today: string) {
    const [names, L] = await Promise.all([
      this.storeNames(),
      this.prisma.order.findMany({
        where: { deliveryDate: dbDate(today), status: LIVE_ORDER },
        select: { storeId: true },
      }),
    ]);
    return [
      ...new Set(
        L.map((o) => names.get(o.storeId)).filter((x): x is string => !!x),
      ),
    ];
  }
}
