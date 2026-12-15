import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { dbDate, ymdOf } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';
import type { AcctInputKey, ExpenseDto, ExpenseQueryDto } from './acct.dto';
import { aggregate, type LogiOrder } from './logi-profit';

const LIVE_ORDER = ['SUBMITTED', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const;
const addYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const INPUT_KEY = 'acct.ui';

@Injectable()
export class AcctService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ───────── 비용

  async expenses(q: ExpenseQueryDto) {
    const where: Prisma.ExpenseWhereInput = q.period
      ? { period: q.period }
      : { period: { gte: q.from ?? '0000-01', lte: q.to ?? '9999-12' } };
    return this.prisma.expense.findMany({
      where,
      orderBy: [{ period: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** 월별 비용 합계 { "2026-11": 1234 } */
  async expenseTotals(from: string, to: string) {
    const rows = await this.prisma.expense.groupBy({
      by: ['period'],
      where: { period: { gte: from, lte: to } },
      _sum: { amount: true },
    });
    return Object.fromEntries(rows.map((r) => [r.period, r._sum.amount ?? 0]));
  }

  async addExpense(actor: AuthUser, d: ExpenseDto) {
    const e = await this.prisma.expense.create({
      data: {
        period: d.period,
        category: d.category.trim(),
        amount: d.amount,
        memo: d.memo?.trim() || null,
        fixed: d.fixed ?? false,
        createdBy: actor.id,
      },
    });
    await this.audit.log({
      actor,
      action: 'expense.create',
      target: 'Expense',
      targetId: e.id,
      diff: { period: e.period, category: e.category, amount: e.amount },
    });
    return e;
  }

  async removeExpense(actor: AuthUser, id: string) {
    const e = await this.prisma.expense.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('비용을 찾을 수 없어요.');
    await this.prisma.expense.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'expense.delete',
      target: 'Expense',
      targetId: id,
      diff: { period: e.period, category: e.category, amount: e.amount },
    });
  }

  /** 지난달 고정비를 이 달로 옮긴다. 이미 같은 항목 · 메모가 있으면 건너뛴다 */
  async copyFixed(actor: AuthUser, period: string) {
    const prev = addYm(period, -1);
    const [src, cur] = await Promise.all([
      this.prisma.expense.findMany({ where: { period: prev, fixed: true } }),
      this.prisma.expense.findMany({ where: { period } }),
    ]);
    if (!src.length)
      throw new BadRequestException('지난달에 고정비로 표시한 비용이 없어요.');
    const has = new Set(cur.map((e) => `${e.category}|${e.memo ?? ''}`));
    const add = src.filter((e) => !has.has(`${e.category}|${e.memo ?? ''}`));
    if (add.length)
      await this.prisma.expense.createMany({
        data: add.map((e) => ({
          period,
          category: e.category,
          amount: e.amount,
          memo: e.memo,
          fixed: true,
          createdBy: actor.id,
        })),
      });
    await this.audit.log({
      actor,
      action: 'expense.copyFixed',
      diff: { period, count: add.length },
    });
    return { added: add.length, skipped: src.length - add.length };
  }

  // ───────── 화면 입력값

  async inputs() {
    const s = await this.prisma.setting.findUnique({
      where: { key: INPUT_KEY },
    });
    return (s?.value as Record<string, unknown> | undefined) ?? {};
  }

  async saveInput(actor: AuthUser, key: AcctInputKey, value: unknown) {
    const json = JSON.stringify(value ?? null);
    if (json.length > 50_000)
      throw new BadRequestException('저장할 값이 너무 커요.');
    const cur = await this.inputs();
    const next = { ...cur, [key]: value } as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({
      where: { key: INPUT_KEY },
      create: { key: INPUT_KEY, value: next, updatedBy: actor.id },
      update: { value: next, updatedBy: actor.id },
    });
    return { ok: true };
  }

  // ───────── 물류 수익

  async logi(from: string, to: string, est?: number) {
    if (from > to) [from, to] = [to, from];
    const [orders, products, stores] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          orderDate: {
            gte: dbDate(`${from}-01`),
            lt: dbDate(`${addYm(to, 1)}-01`),
          },
          status: { in: [...LIVE_ORDER] },
          type: 'NORMAL',
        },
        select: {
          storeId: true,
          orderDate: true,
          supply: true,
          items: {
            select: {
              productId: true,
              name: true,
              qty: true,
              amount: true,
              price: true,
            },
          },
        },
      }),
      this.prisma.product.findMany({
        select: { id: true, cost: true, jetteName: true, name: true },
      }),
      this.prisma.store.findMany({ select: { id: true, name: true } }),
    ]);
    // 제때 기록 품목은 productId 없이 이름만 있을 수 있어 제때 품목명 · 이름으로도 맞춘다
    const byName = new Map<string, string>();
    for (const p of products) {
      byName.set(p.name, p.id);
      if (p.jetteName) byName.set(p.jetteName, p.id);
    }
    const cost = new Map(products.map((p) => [p.id, p.cost]));
    const L: LogiOrder[] = orders.map((o) => ({
      storeId: o.storeId,
      ym: ymdOf(o.orderDate).slice(0, 7),
      supply: o.supply,
      items: o.items.map((i) => ({
        productId: i.productId ?? byName.get(i.name) ?? null,
        qty: i.qty,
        amount: i.amount,
        price: i.price,
      })),
    }));
    const costOf = (id: string | null) => (id ? (cost.get(id) ?? null) : null);
    const months = aggregate(L, (o) => o.ym, costOf, est ?? null);
    const storeAgg = aggregate(
      L.filter((o) => o.ym === to),
      (o) => o.storeId,
      costOf,
      est ?? null,
    );
    // 품목별 최근 3개월 수량 · 공급가
    const since = addYm(to, -2);
    const items = new Map<string, { qty: number; supply: number }>();
    for (const o of L) {
      if (o.ym < since) continue;
      const sumAmt = o.items.reduce((s, i) => s + i.amount, 0);
      for (const it of o.items) {
        if (!it.productId) continue;
        const v = items.get(it.productId) ?? { qty: 0, supply: 0 };
        v.qty += it.qty;
        v.supply += sumAmt ? Math.round((o.supply * it.amount) / sumAmt) : 0;
        items.set(it.productId, v);
      }
    }
    const names = new Map(stores.map((s) => [s.id, s.name]));
    const list: string[] = [];
    for (let m = from; m <= to; m = addYm(m, 1)) list.push(m);
    return {
      months: list.map((ym) => ({ ym, ...(months.get(ym) ?? null) })),
      stores: [...storeAgg.entries()]
        .map(([storeId, a]) => ({
          storeId,
          name: names.get(storeId) ?? '',
          ...a,
        }))
        .sort((a, b) => b.supply - a.supply),
      items: Object.fromEntries(items),
    };
  }
}
