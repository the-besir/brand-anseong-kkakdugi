import { BadRequestException, Injectable } from '@nestjs/common';
import { byStoreCode } from '../common/sort';
import { dbDate, ymdOf } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';

/** 매출 조회. 원본은 POS(지금은 기존 시트에서 옮긴 값). 금액은 모두 원 */
@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  /** 브랜드 매장(거래처 제외)만 */
  private brandStores() {
    return this.prisma.store
      .findMany({
        where: { type: { not: 'PARTNER' } },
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
}
