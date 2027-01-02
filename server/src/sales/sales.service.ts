import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { byStoreCode } from '../common/sort';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { liveHours } from './live-hours';
import { PrismaService } from '../prisma/prisma.service';
import type { DailyInputDto } from './sales.dto';
import { custRow, type CustRow } from './customer-rules';
import { notClosedStoreId } from '../common/closed-stores';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const YM = /^\d{4}-\d{2}$/;

/** 매출 조회. 원본은 POS(지금은 기존 시트에서 옮긴 값). 금액은 모두 원 */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** 브랜드 매장(거래처 제외)만 */
  private brandStores() {
    return this.prisma.store
      .findMany({
        // 폐업 매장은 매장 메뉴에서만 보인다
        where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
        select: { id: true, code: true, name: true, type: true, status: true },
      })
      .then((s) => s.sort(byStoreCode));
  }

  /**
   * 연도별 월 매출표 (매장 × 12개월).
   * 기존 '매장 월 매출 현황' 값이 있으면 그걸 쓰고, 없으면 일매출 합계를 쓴다.
   */
  async monthly(year: number) {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new BadRequestException('연도를 확인해 주세요.');
    }
    const from = dbDate(`${year}-01-01`);
    const to = dbDate(`${year + 1}-01-01`);
    const [stores, sheet, daily] = await Promise.all([
      this.brandStores(),
      this.prisma.monthlySales.findMany({
        where: { month: { gte: from, lt: to } },
      }),
      this.prisma.dailySales.findMany({
        where: { date: { gte: from, lt: to } },
        select: { storeId: true, date: true, total: true },
      }),
    ]);
    const cell = new Map<
      string,
      { amount: number; source: 'sheet' | 'daily' }
    >();
    for (const d of daily) {
      const k = `${d.storeId}|${d.date.getUTCMonth()}`;
      const c = cell.get(k) ?? { amount: 0, source: 'daily' as const };
      c.amount += d.total;
      cell.set(k, c);
    }
    for (const m of sheet) {
      cell.set(`${m.storeId}|${m.month.getUTCMonth()}`, {
        amount: m.amount,
        source: 'sheet',
      });
    }
    const rows = stores
      .map((s) => {
        const months = Array.from(
          { length: 12 },
          (_, i) => cell.get(`${s.id}|${i}`)?.amount ?? null,
        );
        const total = months.reduce<number>((a, v) => a + (v ?? 0), 0);
        return { ...s, months, total };
      })
      .filter((r) => r.total > 0);
    const totals = Array.from({ length: 12 }, (_, i) =>
      rows.reduce((a, r) => a + (r.months[i] ?? 0), 0),
    );
    const years = await this.prisma.$queryRaw<{ y: number }[]>`
      SELECT DISTINCT EXTRACT(YEAR FROM month)::int AS y FROM "MonthlySales"
      UNION SELECT DISTINCT EXTRACT(YEAR FROM date)::int FROM "DailySales" ORDER BY 1`;
    return { year, years: years.map((y) => y.y), rows, totals };
  }

  /** 한 달 일매출표 (매장 × 일) */
  async daily(month: string) {
    if (!/^\d{4}-\d{2}$/.test(month))
      throw new BadRequestException('월을 확인해 주세요 (YYYY-MM).');
    const [y, m] = month.split('-').map(Number);
    const from = dbDate(`${month}-01`);
    const to = new Date(Date.UTC(y, m, 1));
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const [stores, rows] = await Promise.all([
      this.brandStores(),
      this.prisma.dailySales.findMany({
        where: { date: { gte: from, lt: to } },
      }),
    ]);
    const by = new Map<string, (typeof rows)[number]>();
    for (const r of rows) by.set(`${r.storeId}|${r.date.getUTCDate()}`, r);
    const out = stores
      .map((s) => {
        const values = Array.from(
          { length: days },
          (_, i) => by.get(`${s.id}|${i + 1}`)?.total ?? null,
        );
        return {
          ...s,
          days: values,
          total: values.reduce<number>((a, v) => a + (v ?? 0), 0),
        };
      })
      .filter((r) => r.total > 0);
    const totals = Array.from({ length: days }, (_, i) =>
      out.reduce((a, r) => a + (r.days[i] ?? 0), 0),
    );
    return { month, days, rows: out, totals };
  }

  /** 가장 최근 일매출이 있는 날과 그날 매장별 매출(채널 포함) */
  async latestDay() {
    const last = await this.prisma.dailySales.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    if (!last) return null;
    const date = ymdOf(last.date);
    const [stores, rows, prevRows] = await Promise.all([
      this.brandStores(),
      this.prisma.dailySales.findMany({ where: { date: last.date } }),
      this.prisma.dailySales.findMany({
        where: { date: new Date(last.date.getTime() - 7 * 86_400_000) },
      }),
    ]);
    const name = new Map(stores.map((s) => [s.id, s.name]));
    const prev = new Map(prevRows.map((r) => [r.storeId, r.total]));
    return {
      date,
      total: rows.reduce((a, r) => a + r.total, 0),
      lastWeekTotal: prevRows.reduce((a, r) => a + r.total, 0),
      stores: rows
        .filter((r) => name.has(r.storeId))
        .map((r) => ({
          storeId: r.storeId,
          name: name.get(r.storeId)!,
          total: r.total,
          lastWeek: prev.get(r.storeId) ?? null,
          hall: r.hall,
          delivery: r.delivery,
          takeout: r.takeout,
          lunch: r.lunch,
        }))
        .sort((a, b) => b.total - a.total),
    };
  }

  /** from·to(YYYY-MM-DD, 둘 다 포함)를 DB 범위로. 너무 긴 기간은 막는다 */
  private range(from: string, to: string, maxDays = 400) {
    if (!YMD.test(from ?? '') || !YMD.test(to ?? ''))
      throw new BadRequestException('기간을 확인해 주세요 (YYYY-MM-DD).');
    const a = dbDate(from);
    const b = new Date(dbDate(to).getTime() + 86_400_000);
    const days = (b.getTime() - a.getTime()) / 86_400_000;
    if (days < 1 || days > maxDays)
      throw new BadRequestException(`기간은 1~${maxDays}일로 골라 주세요.`);
    return { gte: a, lt: b };
  }

  async days(from: string, to: string) {
    const rows = await this.prisma.dailySales.findMany({
      where: {
        date: this.range(from, to),
        ...(await notClosedStoreId(this.prisma)),
      },
      orderBy: [{ date: 'asc' }],
    });
    return rows.map((r) => ({
      storeId: r.storeId,
      date: ymdOf(r.date),
      total: r.total,
      hall: r.hall,
      delivery: r.delivery,
      takeout: r.takeout,
      lunch: r.lunch,
      orders: r.orders,
      guests: r.guests,
      source: r.source,
      note: r.note,
      collectedAt: r.collectedAt,
    }));
  }

  async hourly(from: string, to: string) {
    const date = this.range(from, to);
    const open = await notClosedStoreId(this.prisma);
    const rows = await this.prisma.hourlySales.findMany({
      where: { date, ...open },
      orderBy: [{ date: 'asc' }, { hour: 'asc' }],
    });
    const out: {
      storeId: string;
      date: string;
      hour: number;
      amount: number;
      orders: number;
      live?: boolean;
    }[] = rows.map((r) => ({
      storeId: r.storeId,
      date: ymdOf(r.date),
      hour: r.hour,
      amount: r.amount,
      orders: r.orders,
    }));
    // 오늘(과 아직 POS 리포트가 안 들어온 어제)은 실시간 수집 누적값으로 시간대 매출을 만든다 (live: true)
    const td = kstDate();
    const yd = ymdOf(new Date(dbDate(td).getTime() - 86_400_000));
    const want = [yd, td].filter((d) => d >= from && d <= to);
    if (want.length) {
      const has = new Set(out.map((r) => `${r.storeId}|${r.date}`));
      const snaps = await this.prisma.liveSalesSnap.findMany({
        where: { date: { in: want.map(dbDate) }, ...open },
        select: {
          storeId: true,
          date: true,
          at: true,
          total: true,
          orders: true,
        },
      });
      const by = new Map<string, typeof snaps>();
      for (const s of snaps) {
        const k = `${s.storeId}|${ymdOf(s.date)}`;
        if (has.has(k)) continue;
        by.set(k, [...(by.get(k) ?? []), s]);
      }
      for (const [k, L] of by) {
        const [storeId, d] = k.split('|');
        for (const h of liveHours(L))
          out.push({ storeId, date: d, ...h, live: true });
      }
    }
    return out;
  }

  /** 메뉴 판매는 매장 · 월 단위로 쌓인다(date 는 그달 1일) */
  async menu(from: string, to: string) {
    if (!YM.test(from ?? '') || !YM.test(to ?? ''))
      throw new BadRequestException('기간을 확인해 주세요 (YYYY-MM).');
    const [y, m] = to.split('-').map(Number);
    const [items, rows] = await Promise.all([
      this.prisma.menuItem.findMany({
        select: { id: true, name: true, group: true },
      }),
      this.prisma.menuSales.findMany({
        where: {
          date: { gte: dbDate(`${from}-01`), lt: new Date(Date.UTC(y, m, 1)) },
          ...(await notClosedStoreId(this.prisma)),
        },
      }),
    ]);
    return {
      items,
      rows: rows.map((r) => ({
        storeId: r.storeId,
        month: ymdOf(r.date).slice(0, 7),
        menuId: r.menuId,
        channel: r.channel,
        taste: r.taste,
        qty: r.qty,
        amount: r.amount,
      })),
    };
  }

  async live() {
    const [stores, rows] = await Promise.all([
      this.brandStores(),
      this.prisma.liveSales.findMany(),
    ]);
    const name = new Map(stores.map((s) => [s.id, s.name]));
    return rows
      .filter((r) => name.has(r.storeId))
      .map((r) => ({
        storeId: r.storeId,
        name: name.get(r.storeId)!,
        date: ymdOf(r.date),
        at: r.at,
        total: r.total,
        orders: r.orders,
        guests: r.guests,
        hall: r.hall,
        delivery: r.delivery,
        takeout: r.takeout,
        lunch: r.lunch,
        openAmount: r.openAmount,
        openOrders: r.openOrders,
        tables: r.tables,
        topMenus: r.topMenus,
      }))
      .sort((a, b) => b.total - a.total);
  }

  async saveDaily(actor: AuthUser, d: DailyInputDto) {
    const store = await this.prisma.store.findUnique({
      where: { id: d.storeId },
      select: { id: true },
    });
    if (!store) throw new BadRequestException('매장을 골라 주세요.');
    const data = {
      total: d.total,
      hall: d.hall ?? null,
      delivery: d.delivery ?? null,
      takeout: d.takeout ?? null,
      lunch: d.lunch ?? null,
      orders: d.orders ?? null,
      guests: d.guests ?? null,
      note: d.note?.trim() || null,
      source: 'manual',
      collectedAt: new Date(),
    };
    const date = dbDate(d.date);
    await this.prisma.dailySales.upsert({
      where: { storeId_date: { storeId: d.storeId, date } },
      create: { storeId: d.storeId, date, ...data },
      update: data,
    });
    await this.audit.log({
      actor,
      action: 'sales.daily-input',
      target: 'DailySales',
      targetId: `${d.storeId}|${d.date}`,
      diff: { ...d },
    });
    return { ok: true };
  }

  /**
   * 고객 분석 재료 (기존 salesCust). 최근 months 달의 네이버 방문자 리뷰를 한 줄씩(방문 횟수 · 동행 · 목적 · 예약 · 대기)
   * 나눠 주고, 화면이 매장 · 달로 골라 센다. 영수증 단가는 POS 일매출의 매출 ÷ 주문 수(매장 · 달).
   */
  async customers(months: number) {
    const n = Math.min(Math.max(Math.round(months) || 12, 1), 36);
    const now = new Date(Date.now() + 9 * 3600_000);
    const from = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1), 1),
    );
    const stores = await this.brandStores();
    const ids = stores.map((s) => s.id);
    const [reviews, tickets, rcpt] = await Promise.all([
      this.prisma.review.findMany({
        where: {
          source: 'naver_place',
          storeId: { in: ids },
          OR: [
            { visitedAt: { gte: from } },
            { visitedAt: null, writtenAt: { gte: from } },
          ],
        },
        select: {
          storeId: true,
          visitedAt: true,
          writtenAt: true,
          visitCount: true,
          visitTags: true,
        },
      }),
      this.prisma.$queryRaw<
        { storeId: string; ym: string; total: bigint; orders: bigint }[]
      >`
        SELECT "storeId", to_char(date, 'YYYY-MM') AS ym,
               SUM(total)::bigint AS total, SUM(orders)::bigint AS orders
        FROM "DailySales"
        WHERE date >= ${from} AND orders > 0
        GROUP BY 1, 2`,
      this.prisma.receiptDaily.findMany({
        where: { storeId: { in: ids }, date: { gte: from } },
        select: {
          storeId: true,
          date: true,
          receipts: true,
          amount: true,
          buckets: true,
          cards: true,
        },
      }),
    ]);
    // 영수증 집계를 매장 · 달로 묶는다 (단가 분포 · 카드 유형)
    const rmap = new Map<
      string,
      {
        storeId: string;
        ym: string;
        n: number;
        amount: number;
        b: number[];
        c: Record<string, number> | null;
      }
    >();
    for (const x of rcpt) {
      const ym = x.date.toISOString().slice(0, 7);
      const k = `${x.storeId}:${ym}`;
      const g = rmap.get(k) ?? {
        storeId: x.storeId,
        ym,
        n: 0,
        amount: 0,
        b: [0, 0, 0, 0],
        c: null,
      };
      g.n += x.receipts;
      g.amount += x.amount;
      x.buckets.forEach((v, i) => (g.b[i] = (g.b[i] ?? 0) + v));
      if (x.cards && typeof x.cards === 'object') {
        g.c ??= {};
        for (const [t, v] of Object.entries(x.cards as Record<string, number>))
          g.c[t] = (g.c[t] ?? 0) + (Number(v) || 0);
      }
      rmap.set(k, g);
    }
    const rows = reviews.map(custRow).filter((r): r is CustRow => !!r);
    return {
      from: from.toISOString().slice(0, 7),
      months: n,
      stores: stores
        .filter((s) => s.status !== 'CLOSED')
        .map((s) => ({ id: s.id, name: s.name })),
      /** 방문 정보가 아직 없는 리뷰 수 (수집기가 다시 읽으면 채워진다) */
      missing: rows.filter((r) => r.vc == null).length,
      rows,
      tickets: tickets
        .filter((t) => ids.includes(t.storeId))
        .map((t) => ({
          storeId: t.storeId,
          ym: t.ym,
          total: Number(t.total),
          orders: Number(t.orders),
        })),
      /** POS 영수증 집계 (매장 · 달): 영수증 수 · 금액 · 구간별 수(3만 미만 · 3~6만 · 6~10만 · 10만+) · 카드 유형(키움만) */
      receipts: [...rmap.values()],
    };
  }
}
