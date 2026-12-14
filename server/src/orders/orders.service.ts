import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type Order,
  type OrderItem,
  type Product,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDays,
  cleanProductName,
  cutoffState,
  DEFAULT_CUTOFF_HOUR,
  grossUnit,
  linePrice,
} from './order-rules';
import type {
  OrderQueryDto,
  OrderSettingsDto,
  OrderStatusDto,
  OrderSubmitDto,
  ProductDto,
} from './orders.dto';

export interface OrderSettings {
  notice?: string;
  cutoffHour?: number;
}

const STATUS_KO: Record<string, string> = {
  SUBMITTED: '접수',
  CONFIRMED: '확정',
  SHIPPED: '출고',
  DELIVERED: '배송완료',
  REJECTED: '반려',
  CANCELED: '취소',
};
const LIVE: Order['status'][] = [
  'SUBMITTED',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
];
const CANCELABLE: Order['status'][] = ['SUBMITTED', 'CONFIRMED'];

type OrderWithItems = Order & { items: OrderItem[]; store?: { name: string } };

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────── 설정 · 마감

  async settings(): Promise<OrderSettings> {
    const s = await this.prisma.setting.findUnique({ where: { key: 'order' } });
    return (s?.value as OrderSettings | undefined) ?? {};
  }

  async saveSettings(actor: AuthUser, d: OrderSettingsDto) {
    const value = { ...(await this.settings()), ...d };
    await this.prisma.setting.upsert({
      where: { key: 'order' },
      create: { key: 'order', value, updatedBy: actor.id },
      update: { value, updatedBy: actor.id },
    });
    await this.audit.log({
      actor,
      action: 'order.settings',
      diff: d as Prisma.InputJsonValue,
    });
    return value;
  }

  async cutoff() {
    const s = await this.settings();
    return cutoffState(s.cutoffHour ?? DEFAULT_CUTOFF_HOUR);
  }

  // ───────── 본사: 목록 · 상태

  async list(q: OrderQueryDto) {
    const today = kstDate();
    const rows = await this.prisma.order.findMany({
      where: {
        orderDate: {
          gte: dbDate(q.from ?? addDays(today, -190)),
          lte: dbDate(q.to ?? today),
        },
        ...(q.storeId ? { storeId: q.storeId } : {}),
      },
      include: { items: true, store: { select: { name: true } } },
      orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
    });
    const names = await this.userNames(rows.map((o) => o.createdBy));
    return {
      cutoff: await this.cutoff(),
      orders: rows.map((o) => this.view(o, names)),
    };
  }

  async setStatus(actor: AuthUser, id: string, d: OrderStatusDto) {
    const o = await this.find(id);
    if (o.source !== 'DIRECT')
      throw new BadRequestException('제때 발주는 제때에서 처리해요.');
    if (o.status === 'CANCELED')
      throw new BadRequestException('취소된 발주예요.');
    if (d.status === 'REJECTED' && !d.note?.trim())
      throw new BadRequestException(
        '반려 사유를 적어 주세요. 점주에게 보여요.',
      );
    const saved = await this.prisma.order.update({
      where: { id },
      data: {
        status: d.status,
        ...(d.note !== undefined ? { hqNote: d.note.trim() || null } : {}),
      },
    });
    await this.audit.log({
      actor,
      action: 'order.status',
      target: 'Order',
      targetId: id,
      diff: { from: o.status, to: d.status, note: d.note ?? null },
    });
    await this.notifyOwners(o.storeId, {
      kind: 'order.status',
      title: `발주 ${o.no} ${STATUS_KO[d.status]}`,
      body: d.status === 'REJECTED' ? `반려 사유: ${d.note}` : undefined,
      link: '/order',
    });
    return saved;
  }

  /** 취소 · 반려된 발주 기록만 지울 수 있다 */
  async remove(actor: AuthUser, id: string) {
    const o = await this.find(id);
    if (o.source !== 'DIRECT' || !['CANCELED', 'REJECTED'].includes(o.status))
      throw new BadRequestException('취소 · 반려된 앱 발주만 지울 수 있어요.');
    await this.prisma.order.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'order.delete',
      target: 'Order',
      targetId: id,
      diff: { no: o.no },
    });
  }

  // ───────── 발주 넣기 · 취소 (점주, 본사 대리)

  async submit(actor: AuthUser, storeId: string, d: OrderSubmitDto) {
    const cut = await this.cutoff();
    if (!cut.open)
      throw new BadRequestException(
        `오후 ${cut.cutoffHour - 12}시가 지나 오늘 발주가 마감됐어요.`,
      );
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
    });
    if (!store || store.status === 'CLOSED')
      throw new BadRequestException('발주할 수 없는 매장이에요.');

    const qty = new Map<string, number>();
    for (const l of d.items)
      qty.set(l.productId, (qty.get(l.productId) ?? 0) + l.qty);
    const products = await this.prisma.product.findMany({
      where: { id: { in: [...qty.keys()] }, active: true },
    });
    if (products.length !== qty.size)
      throw new BadRequestException(
        '판매가 중지된 품목이 있어요. 새로고침 후 다시 담아 주세요.',
      );

    const lines = products.map((p) => {
      const n = qty.get(p.id)!;
      const m = linePrice(p, n);
      return { p, n, ...m };
    });
    const sum = (k: 'supply' | 'vat' | 'amount' | 'n') =>
      lines.reduce((a, l) => a + l[k], 0);

    const order = await this.createWithNumber(cut.today, (no) => ({
      no,
      source: 'DIRECT',
      storeId,
      orderDate: dbDate(cut.today),
      deliveryDate: dbDate(cut.deliveryDate),
      status: 'SUBMITTED',
      supply: sum('supply'),
      vat: sum('vat'),
      total: sum('amount'),
      qty: sum('n'),
      memo: d.memo?.trim() || null,
      createdBy: actor.id,
      items: {
        create: lines.map((l) => ({
          productId: l.p.id,
          name: l.p.name,
          category: l.p.group,
          unit: l.p.unit,
          qty: l.n,
          price: Math.round(l.supply / l.n), // 제때 기록처럼 공급가 단가
          amount: l.amount,
        })),
      },
    }));

    await this.audit.log({
      actor,
      action: actor.kind === 'OWNER' ? 'order.submit' : 'order.proxy-submit',
      target: 'Order',
      targetId: order.id,
      diff: { no: order.no, storeId, total: order.total },
    });
    const title = `${store.name} 발주 ${order.no} · ${order.total.toLocaleString('ko-KR')}원`;
    if (actor.kind === 'OWNER') {
      await this.notifications.notifyHqAdmins({
        kind: 'order.new',
        title,
        body: order.memo ?? undefined,
        link: '/logi',
      });
    } else {
      await this.notifyOwners(storeId, {
        kind: 'order.proxy',
        title: `본사가 대신 넣은 ${title}`,
        link: '/order',
      });
    }
    return this.view(order, new Map());
  }

  async cancel(actor: AuthUser, id: string) {
    const o = await this.find(id);
    if (actor.kind === 'OWNER' && !actor.storeIds.includes(o.storeId))
      throw new ForbiddenException('우리 매장 발주만 취소할 수 있어요.');
    const cut = await this.cutoff();
    if (
      o.source !== 'DIRECT' ||
      ymdOf(o.orderDate) !== cut.today ||
      !CANCELABLE.includes(o.status)
    )
      throw new BadRequestException(
        '오늘 넣은 접수 · 확정 상태의 앱 발주만 취소할 수 있어요.',
      );
    if (!cut.open)
      throw new BadRequestException(
        '마감 시각이 지나 취소할 수 없어요. 본사에 연락해 주세요.',
      );
    await this.prisma.order.update({
      where: { id },
      data: { status: 'CANCELED' },
    });
    await this.audit.log({
      actor,
      action: actor.kind === 'OWNER' ? 'order.cancel' : 'order.proxy-cancel',
      target: 'Order',
      targetId: id,
      diff: { no: o.no },
    });
    if (actor.kind === 'OWNER')
      await this.notifications.notifyHqAdmins({
        kind: 'order.cancel',
        title: `발주 ${o.no} 점주 취소`,
        link: '/logi',
      });
  }

  // ───────── 점주 화면

  /** 발주 탭: 마감 · 공지 · 품목(우리 매장 자주 시키는 순) · 최근 2주 발주 */
  async ownerHome(storeId: string) {
    const today = kstDate();
    const since = dbDate(addDays(today, -90));
    const [store, settings, products, recent, mine] = await Promise.all([
      this.prisma.store.findUniqueOrThrow({
        where: { id: storeId },
        select: { id: true, name: true },
      }),
      this.settings(),
      this.prisma.product.findMany({
        where: { active: true },
        orderBy: [{ sort: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.orderItem.findMany({
        where: { order: { orderDate: { gte: since }, status: { in: LIVE } } },
        select: {
          name: true,
          productId: true,
          order: { select: { storeId: true } },
        },
      }),
      this.prisma.order.findMany({
        where: {
          storeId,
          source: 'DIRECT',
          orderDate: { gte: dbDate(addDays(today, -14)) },
        },
        include: { items: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const key = (p: Product) => [p.id, p.jetteName, p.name];
    const count = (p: Product, only?: string) =>
      recent.filter(
        (i) =>
          (!only || i.order.storeId === only) &&
          key(p).some((k) => k && (k === i.productId || k === i.name)),
      ).length;
    return {
      store,
      cutoff: cutoffState(settings.cutoffHour ?? DEFAULT_CUTOFF_HOUR),
      notice: settings.notice ?? '',
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        unit: p.unit,
        group: p.group,
        category: p.category,
        price: grossUnit(p),
        note: p.note,
        my: count(p, storeId),
        n: count(p),
      })),
      orders: mine.map((o) => this.view(o, new Map())),
    };
  }

  /** 현황 탭: 우리 매장 발주 기록 전체(제때 + 앱). 화면에서 일 · 월 · 연으로 묶는다 */
  async ownerHistory(storeId: string) {
    const rows = await this.prisma.order.findMany({
      where: { storeId, status: { in: LIVE } },
      include: { items: true },
      orderBy: { orderDate: 'desc' },
    });
    return {
      today: kstDate(),
      orders: rows.map((o) => ({
        id: o.id,
        no: o.no,
        d: ymdOf(o.orderDate),
        ship: o.deliveryDate ? ymdOf(o.deliveryDate) : null,
        src: o.source === 'JETTE' ? 'jette' : 'app',
        st: STATUS_KO[o.status],
        ret: o.type === 'RETURN',
        tot: o.total,
        it: o.items.map(
          (i) => [cleanProductName(i.name), i.qty, i.amount] as const,
        ),
      })),
    };
  }

  /** 점주가 볼 매장: 지정한 매장이 내 매장인지 확인, 없으면 첫 매장 */
  ownerStore(actor: AuthUser, storeId?: string) {
    const id = storeId ?? actor.storeIds[0];
    if (!id || !actor.storeIds.includes(id))
      throw new ForbiddenException('연결된 매장이 없어요.');
    return id;
  }

  // ───────── 품목

  listProducts() {
    return this.prisma.product.findMany({
      orderBy: [{ active: 'desc' }, { sort: 'asc' }, { name: 'asc' }],
    });
  }

  async createProduct(actor: AuthUser, d: ProductDto) {
    if (!d.name || d.price == null)
      throw new BadRequestException('품목명과 공급가를 넣어 주세요.');
    const p = await this.prisma.product.create({
      data: {
        name: d.name,
        unit: d.unit ?? '',
        category: d.category ?? 'SUPPLY',
        price: d.price,
        ...this.productFields(d),
      },
    });
    await this.audit.log({
      actor,
      action: 'product.create',
      target: 'Product',
      targetId: p.id,
      diff: { name: p.name },
    });
    return p;
  }

  async updateProduct(actor: AuthUser, id: string, d: ProductDto) {
    const before = await this.prisma.product.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('품목을 찾을 수 없어요.');
    const p = await this.prisma.product.update({
      where: { id },
      data: {
        name: d.name,
        unit: d.unit,
        category: d.category,
        price: d.price,
        ...this.productFields(d),
        ...(d.cost !== undefined && d.cost !== before.cost
          ? { costEstimated: false }
          : {}),
      },
    });
    await this.audit.log({
      actor,
      action: 'product.update',
      target: 'Product',
      targetId: id,
      diff: Object.fromEntries(
        Object.keys(d).map((k) => [
          k,
          {
            from: before[k as keyof Product] ?? null,
            to: p[k as keyof Product] ?? null,
          },
        ]),
      ),
    });
    return p;
  }

  private productFields(d: ProductDto) {
    return {
      group: d.group,
      vatIncluded: d.vatIncluded,
      taxable: d.taxable,
      cost: d.cost,
      supplier: d.supplier,
      active: d.active,
      note: d.note,
    };
  }

  // ───────── 내부

  private async find(id: string) {
    const o = await this.prisma.order.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('발주를 찾을 수 없어요.');
    return o;
  }

  /**
   * 앱 발주 번호: K + 주문일(YYMMDD) + 그날 일련번호 3자리.
   * 일련번호는 Setting(order.seq.YYMMDD) 카운터에서 받아 지운 발주의 번호도 다시 쓰지 않는다.
   */
  private async createWithNumber(
    today: string,
    data: (no: string) => Prisma.OrderUncheckedCreateInput,
  ): Promise<OrderWithItems> {
    const day = today.slice(2).replace(/-/g, '');
    // 카운터보다 앞선 번호가 이미 있으면(카운터 도입 전 기록 등) 다음 번호로 넘어간다
    for (let attempt = 0; attempt < 20; attempt++) {
      const [{ seq }] = await this.prisma.$queryRaw<{ seq: number }[]>`
        INSERT INTO "Setting" ("key", "value", "updatedAt")
        VALUES (${`order.seq.${day}`}, '1'::jsonb, now())
        ON CONFLICT ("key") DO UPDATE
          SET "value" = to_jsonb(("Setting"."value")::text::int + 1), "updatedAt" = now()
        RETURNING ("value")::text::int AS seq`;
      try {
        return await this.prisma.order.create({
          data: data(`K${day}-${String(seq).padStart(3, '0')}`),
          include: { items: true },
        });
      } catch (e) {
        if (!(
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        ))
          throw e;
      }
    }
    throw new BadRequestException(
      '발주 번호를 만들지 못했어요. 다시 시도해 주세요.',
    );
  }

  private async userNames(ids: (string | null)[]) {
    const uniq = [
      ...new Set(ids.filter((x): x is string => !!x && x !== 'jette')),
    ];
    const users = uniq.length
      ? await this.prisma.user.findMany({
          where: { id: { in: uniq } },
          select: { id: true, name: true, kind: true },
        })
      : [];
    return new Map(
      users.map((u) => [
        u.id,
        u.kind === 'OWNER' ? `점주 ${u.name}` : `본사 ${u.name}`,
      ]),
    );
  }

  private async notifyOwners(
    storeId: string,
    n: { kind: string; title: string; body?: string; link?: string },
  ) {
    const members = await this.prisma.storeMember.findMany({
      where: { storeId, user: { kind: 'OWNER', active: true } },
      select: { userId: true },
    });
    await this.notifications.notifyUsers(
      members.map((m) => m.userId),
      n,
    );
  }

  private view(o: OrderWithItems, names: Map<string, string>) {
    return {
      id: o.id,
      no: o.no,
      source: o.source,
      type: o.type,
      storeId: o.storeId,
      storeName: o.store?.name,
      orderDate: ymdOf(o.orderDate),
      deliveryDate: o.deliveryDate ? ymdOf(o.deliveryDate) : null,
      status: o.status,
      supply: o.supply,
      vat: o.vat,
      total: o.total,
      qty: o.qty,
      outQty: o.outQty,
      memo: o.memo,
      hqNote: o.hqNote,
      by:
        o.source === 'JETTE'
          ? '제때'
          : (o.createdBy && names.get(o.createdBy)) || '앱',
      createdAt: o.createdAt.toISOString(),
      items: o.items.map((i) => ({
        name: i.name,
        qty: i.qty,
        unit: i.unit,
        price: i.price,
        amount: i.amount,
      })),
    };
  }
}
