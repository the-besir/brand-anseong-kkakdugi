import { Injectable } from '@nestjs/common';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { reviewSentiment } from '../mkt/sentiment';
import { PrismaService } from '../prisma/prisma.service';
import { SalesService } from '../sales/sales.service';
import { addDays, snapshot, topMenus, type MetricRow } from './insights';

/** 답글을 아직 안 단 상태 (mkt.service 와 같음) */
const TODO = ['none', 'drafting', 'failed'];

/**
 * 대시보드 · 브리핑의 리뷰 · SNS · 메뉴 · 실시간 · 챙길 일.
 * 대시보드 권한만으로 볼 수 있게 마케팅 · 매출 API 와 따로 둔다(건수와 요약만).
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
  ) {}

  async insights() {
    const today = kstDate();
    const yday = addDays(today, -1);
    const ym = today.slice(0, 7);
    const pym = addDays(`${ym}-01`, -1).slice(0, 7);
    const d7 = addDays(today, -6); // 오늘 포함 7일
    const d30 = addDays(today, -29);
    const since = new Date(
      `${pym + '-01' < d30 ? pym + '-01' : d30}T00:00:00+09:00`,
    );

    // 폐업 매장은 매장 메뉴에서만 보인다: 리뷰 · 실시간 · 챙길 일 모두 이 목록에 있는 매장만
    const stores = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      select: { id: true, name: true },
    });
    const name = new Map(stores.map((s) => [s.id, s.name]));
    const open = new Set(name.keys());

    const [
      reviews,
      recent,
      metrics,
      accounts,
      menuItems,
      live,
      approvals,
      requests,
      actions,
      leads,
      lastJob,
    ] = await Promise.all([
      this.prisma.review.findMany({
        where: {
          OR: [
            { writtenAt: { gte: since } },
            { writtenAt: null, firstSeenAt: { gte: since } },
          ],
        },
        select: {
          storeId: true,
          rating: true,
          body: true,
          writtenAt: true,
          firstSeenAt: true,
          replyStatus: true,
          aiSent: true,
        },
      }),
      this.prisma.review.findMany({
        orderBy: [
          { writtenAt: { sort: 'desc', nulls: 'last' } },
          { firstSeenAt: 'desc' },
        ],
        take: 8,
      }),
      this.prisma.socialMetricDaily.findMany({
        where: { date: { gte: dbDate(addDays(today, -40)) } },
      }),
      this.prisma.socialAccount.findMany({
        where: { active: true },
        select: { id: true, platform: true },
      }),
      this.prisma.menuItem.findMany({
        select: { id: true, name: true, group: true },
      }),
      this.prisma.liveSales.findMany({ where: { date: dbDate(today) } }),
      this.prisma.approval.count({ where: { status: 'PENDING' } }),
      this.prisma.ownerRequest.count({ where: { status: 'open' } }),
      this.prisma.inspectionAction.findMany({
        where: { doneAt: null, dueAt: { lt: dbDate(today) } },
        select: { storeId: true },
      }),
      this.prisma.lead.count({
        where: {
          stage: 'INQUIRY',
          createdAt: { gte: new Date(`${d7}T00:00:00+09:00`) },
        },
      }),
      this.prisma.job.findFirst({
        where: { kind: 'naver.reviews', status: { in: ['DONE', 'FAILED'] } },
        orderBy: { finishedAt: 'desc' },
        select: { status: true, finishedAt: true, error: true },
      }),
    ]);

    // ── 리뷰
    const R = reviews
      .filter((r) => name.has(r.storeId))
      .map((r) => ({
        ...r,
        day: kstDate(r.writtenAt ?? r.firstSeenAt),
        s: reviewSentiment(r).s,
      }));
    const count = (L: typeof R) => ({
      n: L.length,
      pos: L.filter((r) => r.s === 'pos').length,
      neu: L.filter((r) => r.s === 'neu').length,
      neg: L.filter((r) => r.s === 'neg').length,
    });
    const R30 = R.filter((r) => r.day >= d30);
    const R7 = R.filter((r) => r.day >= d7);
    const negBy = new Map<string, number>();
    for (const r of R7)
      if (r.s === 'neg') negBy.set(r.storeId, (negBy.get(r.storeId) ?? 0) + 1);
    const ydBy = new Map<string, number>();
    for (const r of R)
      if (r.day === yday) ydBy.set(r.storeId, (ydBy.get(r.storeId) ?? 0) + 1);

    // ── SNS · 플레이스 숫자
    const plat = new Map(accounts.map((a) => [a.id, a.platform]));
    const M: MetricRow[] = metrics.map((m) => ({
      accountId: m.accountId,
      storeId: m.storeId,
      date: ymdOf(m.date),
      metrics: (m.metrics ?? {}) as Record<string, unknown>,
    }));
    const byStore = (r: MetricRow) =>
      r.storeId && open.has(r.storeId) ? `s:${r.storeId}` : null;
    const byPlat = (p: string) => (r: MetricRow) =>
      r.accountId && plat.get(r.accountId) === p ? `a:${r.accountId}` : null;
    const kakaoKey = (r: MetricRow) => byStore(r) ?? byPlat('kakao_channel')(r);

    // ── 메뉴 TOP 5: 이번 달, 아직 없으면 지난달
    const menuOf = async (m: string) => {
      const [y, mo] = m.split('-').map(Number);
      return this.prisma.menuSales.findMany({
        where: {
          date: { gte: dbDate(`${m}-01`), lt: new Date(Date.UTC(y, mo, 1)) },
        },
        select: { menuId: true, qty: true, amount: true },
      });
    };
    let menuMonth = ym;
    let menuRows = await menuOf(ym);
    if (!menuRows.length) {
      menuMonth = pym;
      menuRows = await menuOf(pym);
    }

    // ── 오늘 실시간
    const L = live
      .filter((r) => name.has(r.storeId))
      .sort((a, b) => b.total - a.total);

    // ── 챙길 일 (매장별은 store 를 채운다)
    const overdue = new Map<string, number>();
    for (const a of actions)
      if (name.has(a.storeId))
        overdue.set(a.storeId, (overdue.get(a.storeId) ?? 0) + 1);

    return {
      today,
      reviews: {
        yesterday: R.filter((r) => r.day === yday).length,
        yesterdayBy: [...ydBy]
          .map(([id, n]) => ({ storeId: id, name: name.get(id)!, n }))
          .sort((a, b) => b.n - a.n),
        d7: count(R7),
        d30: count(R30),
        month: count(R.filter((r) => r.day.startsWith(ym))),
        prevMonth: count(R.filter((r) => r.day.startsWith(pym))),
        todo30: R30.filter((r) => TODO.includes(r.replyStatus)).length,
        neg7: [...negBy]
          .map(([id, n]) => ({ storeId: id, name: name.get(id)!, n }))
          .sort((a, b) => b.n - a.n),
        recent: recent
          .filter((r) => name.has(r.storeId))
          .map((r) => ({
            id: r.id,
            store: name.get(r.storeId)!,
            author: r.author,
            rating: r.rating,
            body: r.body,
            at: kstDate(r.writtenAt ?? r.firstSeenAt),
            s: reviewSentiment(r).s,
            replied: r.replyStatus === 'posted',
          })),
        lastSync: lastJob
          ? {
              status: lastJob.status,
              at: lastJob.finishedAt,
              error: lastJob.error,
            }
          : null,
      },
      sns: {
        naverReviews: snapshot(M, 'visitorReviews', byStore, today),
        instagram: snapshot(M, 'followers', byPlat('instagram'), today),
        threads: snapshot(M, 'followers', byPlat('threads'), today),
        threadsViews: snapshot(M, 'views', byPlat('threads'), today),
        kakao: snapshot(M, 'kakaoFriends', kakaoKey, today),
      },
      menu: { month: menuMonth, items: topMenus(menuRows, menuItems) },
      live: L.length ? liveSummary(L, name) : null,
      todo: {
        approvals,
        ownerRequests: requests,
        newLeads: leads,
        overdueActions: [...overdue].map(([id, n]) => ({
          storeId: id,
          name: name.get(id) ?? '',
          n,
        })),
      },
    };
  }

  /**
   * 메뉴 배지: 처리할 일 건수. 권한이 없는 메뉴는 세지 않는다(0 이면 빼고 준다).
   * 승인함 대기 · 답글 안 단 리뷰와 댓글(30일) · 점주 요청 · 기한 지난 개선 요청 · 상담 전 창업 문의
   */
  async badges(access: Record<string, string>) {
    const can = (k: string) => (access[k] ?? 'NONE') !== 'NONE';
    const today = kstDate();
    const d30 = new Date(`${addDays(today, -29)}T00:00:00+09:00`);
    const zero = Promise.resolve(0);
    const [approvals, reviews, comments, notice, sv, open] = await Promise.all([
      can('approvals')
        ? this.prisma.approval.count({ where: { status: 'PENDING' } })
        : zero,
      can('mkt')
        ? this.prisma.review.count({
            where: {
              replyStatus: { in: TODO },
              OR: [
                { writtenAt: { gte: d30 } },
                { writtenAt: null, firstSeenAt: { gte: d30 } },
              ],
            },
          })
        : zero,
      can('mkt')
        ? this.prisma.comment.count({
            where: { replyStatus: { in: TODO }, writtenAt: { gte: d30 } },
          })
        : zero,
      can('notice')
        ? this.prisma.ownerRequest.count({ where: { status: 'open' } })
        : zero,
      can('sv')
        ? this.prisma.inspectionAction.count({
            where: { doneAt: null, dueAt: { lt: dbDate(today) } },
          })
        : zero,
      can('open')
        ? this.prisma.lead.count({ where: { stage: 'INQUIRY' } })
        : zero,
    ]);
    const out: Record<string, number> = {
      approvals,
      mkt: reviews + comments,
      notice,
      sv,
      open,
    };
    return Object.fromEntries(Object.entries(out).filter(([, n]) => n > 0));
  }

  /** 오늘 매장 수 · 최근 매출일 · 이번 달 누적 · 오늘 발주 · 승인 대기 */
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

/** 숫자가 하나라도 있으면 합, 다 비면 null (주문 중 · 테이블은 POS 가 알려 줄 때만) */
const sumOrNull = (v: (number | null)[]) =>
  v.some((x) => x != null) ? v.reduce<number>((a, x) => a + (x ?? 0), 0) : null;

/** 오늘 실시간: 결제 완료 · 손님(객단가) · 주문 중 · 테이블 · 매장별 · 많이 팔린 메뉴(표준 이름, 매장 합) */
function liveSummary(
  L: {
    storeId: string;
    at: Date;
    total: number;
    orders: number;
    guests: number | null;
    openAmount: number | null;
    openOrders: number | null;
    tables: number | null;
    topMenus: unknown;
  }[],
  name: Map<string, string>,
) {
  const menus = new Map<string, [string, number, number]>();
  for (const r of L)
    for (const m of Array.isArray(r.topMenus)
      ? (r.topMenus as unknown[][])
      : []) {
      const n = String(m[0] ?? '');
      if (!n) continue;
      const cur = menus.get(n) ?? [n, 0, 0];
      cur[1] += Number(m[1]) || 0;
      cur[2] += Number(m[2]) || 0;
      menus.set(n, cur);
    }
  return {
    at: L.reduce((a, r) => (r.at > a ? r.at : a), L[0].at),
    total: L.reduce((a, r) => a + r.total, 0),
    orders: L.reduce((a, r) => a + r.orders, 0),
    guests: sumOrNull(L.map((r) => r.guests)),
    openAmount: sumOrNull(L.map((r) => r.openAmount)),
    openOrders: sumOrNull(L.map((r) => r.openOrders)),
    tables: sumOrNull(L.map((r) => r.tables)),
    stores: L.map((r) => ({
      name: name.get(r.storeId)!,
      total: r.total,
      orders: r.orders,
      guests: r.guests,
      openAmount: r.openAmount,
      openOrders: r.openOrders,
      tables: r.tables,
    })),
    menus: [...menus.values()]
      .sort((a, b) => b[2] - a[2])
      .slice(0, 8)
      .map(([n, qty, amount]) => ({ name: n, qty, amount })),
  };
}
