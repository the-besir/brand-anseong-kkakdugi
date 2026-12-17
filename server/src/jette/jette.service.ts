import { Injectable, Logger } from '@nestjs/common';
import type { Job, OrderStatus } from '@prisma/client';
import { decryptField } from '../common/crypto';
import { dbDate, kstDate } from '../common/kst';
import { FatalJobError, JobWorker } from '../jobs/job-worker';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import {
  JetteClient,
  JetteLoginError,
  type JetteLine,
  type JetteOrder,
} from './jette.client';

/**
 * 제때가 서버(클라우드) 쪽 접속을 막아(로그인 HTTP 400, 2026-12-17) 기본은 맥미니 수집기가 같은 HTTP 요청으로 읽어 온다.
 * JETTE_VIA=server 면 예전처럼 서버 작업 처리기가 바로 접속한다.
 */
export const jetteViaServer = () => process.env.JETTE_VIA === 'server';

const str = (v: unknown) =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
const n0 = (v: unknown) => Math.round(Number(v) || 0);
const asOrders = (v: unknown): JetteOrder[] =>
  (Array.isArray(v) ? (v as Record<string, unknown>[]) : [])
    .filter((o) => o && str(o.no))
    .map((o) => ({
      no: str(o.no),
      shopName: str(o.shopName),
      orderDate: str(o.orderDate),
      shipDate: str(o.shipDate),
      state: str(o.state),
      type: str(o.type),
      qty: n0(o.qty),
      outQty: n0(o.outQty),
      supply: n0(o.supply),
      vat: n0(o.vat),
      total: n0(o.total),
    }))
    .filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.orderDate));
const asLines = (v: unknown): JetteLine[] =>
  (Array.isArray(v) ? (v as Record<string, unknown>[]) : [])
    .filter((l) => l && str(l.no) && str(l.name))
    .map((l) => ({
      no: str(l.no),
      name: str(l.name),
      category: str(l.category) || null,
      unit: str(l.unit) || null,
      qty: n0(l.qty),
      supply: n0(l.supply),
      total: n0(l.total),
    }));

/** 제때 매장 표기 → 우리 매장 이름. scripts/import-legacy.ts 의 ALIAS 와 같다 */
const ALIAS: Record<string, string> = {
  갈매점: '구리갈매점',
  진천혁신도시점: '충북혁신도시점',
  안성본점: '본점',
};

/** "■안성깍두기 갈매점", "(거래정지)안성깍두기 갈매점" → "구리갈매점" (띄어쓰기 무시) */
export function storeKey(raw: string) {
  const n = raw
    .replace(/\((종료|거래정지|거래종료|직송)\)_?/g, '')
    .replace(/■/g, '')
    .replace(/안성깍[두뚜]기\s*/g, '')
    .trim();
  return (ALIAS[n] ?? n).replace(/\s+/g, '');
}

const STATE: Record<string, OrderStatus> = {
  저장: 'DRAFT',
  확정: 'CONFIRMED',
  출고: 'SHIPPED',
  배송완료: 'DELIVERED',
  취소: 'CANCELED',
};

const addDays = (ymd: string, n: number) => {
  const d = dbDate(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** 제때 발주 수집 (DESIGN.md 7.2 jette.orders). 읽기만 한다 */
@Injectable()
export class JetteService {
  private readonly logger = new Logger(JetteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    worker: JobWorker,
    routines: RoutinesService,
  ) {
    // 기본은 맥미니 수집기가 받아 간다(collector.service). JETTE_VIA=server 면 서버가 바로 접속
    if (jetteViaServer())
      worker.register('jette.orders', (job) => this.run(job));
    routines.define({
      key: 'jette.orders',
      label: '제때 발주 수집',
      desc: '제때 발주 기록(배송일 3일 전 ~ 3일 뒤)을 읽어 온다. 로그인에 실패한 계정으로는 다시 시도하지 않는다(계정 잠김 방지)',
      schedule: '*/30 8-18 * * *',
      run: async (c) => {
        const a = await this.prisma.externalAccount.findUnique({
          where: { kind_scope: { kind: 'jette', scope: 'hq' } },
          select: { status: true },
        });
        if (!a) return { status: 'skipped', reason: '제때 계정이 없어요' };
        if (a.status === 'login_failed')
          return { status: 'skipped', reason: '로그인 실패 계정' };
        await this.jobs.enqueue(
          'jette.orders',
          {},
          { dedupeKey: `jette.orders:${c.slot}`, routineRunId: c.runId },
        );
        return { jobs: 1 };
      },
    });
  }

  /** 손으로 돌리기. from · to 는 배송일 */
  enqueue(from?: string, to?: string) {
    return this.jobs.enqueue('jette.orders', { from, to });
  }

  /** 배송일 기간. 기본: 3일 전 ~ 3일 뒤 (확정 · 출고 수량이 바뀌는 기간) */
  private range(params: unknown) {
    const today = kstDate();
    const p = (params ?? {}) as { from?: string; to?: string };
    return {
      from: p.from ?? addDays(today, -3),
      to: p.to ?? addDays(today, 3),
    };
  }

  private async account() {
    const acct = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: 'jette', scope: 'hq' } },
    });
    const password = decryptField(acct?.secret);
    if (!acct?.username || !password) {
      throw new FatalJobError(
        '연동 화면에 제때 계정(아이디 · 비밀번호)이 없어요.',
      );
    }
    return { acct, username: acct.username, password };
  }

  private async mark(
    status: 'connected' | 'login_failed',
    message: string | null,
  ) {
    await this.prisma.externalAccount.updateMany({
      where: { kind: 'jette', scope: 'hq' },
      data: { status, message, checkedAt: new Date() },
    });
  }

  /** 맥미니 수집기에 넘길 때만 계정을 붙인다 (작업에는 비밀번호를 저장하지 않음) */
  async collectorParams(params: unknown) {
    const { username, password } = await this.account();
    return { ...this.range(params), username, password };
  }

  /** 수집기가 읽어 온 주문 · 품목 저장 */
  async saveCollected(params: unknown, r: Record<string, unknown>) {
    const { from, to } = this.range(params);
    await this.mark('connected', null);
    return this.save(from, to, asOrders(r.orders), asLines(r.items));
  }

  async collectorLoginFailed(message: string) {
    await this.mark('login_failed', message.slice(0, 300));
  }

  private async run(job: Job) {
    const { from, to } = this.range(job.params);
    const { acct, username, password } = await this.account();
    const c = new JetteClient();
    try {
      await c.login(username, password);
    } catch (e) {
      const login = e instanceof JetteLoginError;
      await this.prisma.externalAccount.update({
        where: { id: acct.id },
        data: {
          status: login ? 'login_failed' : acct.status,
          message: (e as Error).message,
          checkedAt: new Date(),
        },
      });
      if (login) throw new FatalJobError(e.message);
      throw e;
    }
    await this.mark('connected', null);
    const { orders, items } = await c.orders(from, to);
    return this.save(from, to, orders, items);
  }

  private async save(
    from: string,
    to: string,
    orders: JetteOrder[],
    items: JetteLine[],
  ) {
    const stores = await this.prisma.store.findMany({
      select: { id: true, name: true, aliases: true },
    });
    const byKey = new Map<string, string>();
    for (const s of stores) {
      for (const n of [s.name, ...s.aliases]) byKey.set(storeKey(n), s.id);
    }
    const unmatched = new Set<string>();
    let saved = 0;
    for (const o of orders) {
      const storeId = byKey.get(storeKey(o.shopName));
      if (!storeId) {
        unmatched.add(o.shopName);
        continue;
      }
      const prev = await this.prisma.order.findUnique({
        where: { source_no: { source: 'JETTE', no: o.no } },
        select: { status: true },
      });
      let status = STATE[o.state] ?? 'SUBMITTED';
      // 본사가 출고 · 배송완료로 넘긴 건 제때가 '확정'이어도 되돌리지 않는다
      if (
        prev &&
        status === 'CONFIRMED' &&
        (prev.status === 'SHIPPED' || prev.status === 'DELIVERED')
      ) {
        status = prev.status;
      }
      const data = {
        type: o.type.includes('반품')
          ? ('RETURN' as const)
          : ('NORMAL' as const),
        storeId,
        orderDate: dbDate(o.orderDate),
        deliveryDate: o.shipDate ? dbDate(o.shipDate) : null,
        status,
        supply: o.supply,
        vat: o.vat,
        total: o.total,
        qty: o.qty,
        outQty: o.outQty,
      };
      const lines = items
        .filter((i) => i.no === o.no)
        .map((i) => ({
          name: i.name,
          category: i.category,
          unit: i.unit,
          qty: i.qty,
          price: i.supply,
          amount: i.total,
        }));
      await this.prisma.$transaction(async (tx) => {
        const saved = await tx.order.upsert({
          where: { source_no: { source: 'JETTE', no: o.no } },
          create: { source: 'JETTE', no: o.no, createdBy: 'jette', ...data },
          update: data,
        });
        await tx.orderItem.deleteMany({ where: { orderId: saved.id } });
        await tx.orderItem.createMany({
          data: lines.map((l) => ({ ...l, orderId: saved.id })),
        });
      });
      saved++;
    }
    if (unmatched.size) {
      this.logger.warn(
        `제때 매장 이름을 못 맞춤: ${[...unmatched].join(', ')}`,
      );
    }
    return {
      from,
      to,
      orders: orders.length,
      saved,
      unmatched: [...unmatched],
    };
  }
}
