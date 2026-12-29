import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type Billing,
  type BillingItem,
  type BillingKind,
  type Payment,
  type Store,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { formatBizNo } from '../common/biz';
import { decryptForView } from '../common/crypto';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { byStoreCode } from '../common/sort';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ACCT_DEFAULTS,
  billNoPrefix,
  dueDate,
  effectiveStatus,
  KIND_KO,
  paidStatus,
  royaltyAmount,
  splitVat,
} from './billing-rules';
import type {
  AcctSettingsDto,
  BillQueryDto,
  ManualBillDto,
  PayDto,
} from './billing.dto';

export interface AcctSettings {
  bank?: string;
  hqBizNo?: string;
  royaltyDueDay?: number;
  supplyDueDay?: number;
  openFees?: { join?: number; edu?: number; deposit?: number };
}

type FullBill = Billing & {
  items: BillingItem[];
  payments: Payment[];
  store: Pick<Store, 'name' | 'ownerName'>;
};
const LIVE_ORDER = ['SUBMITTED', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const;
const nextMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
};

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────── 설정 · 요약

  async settings() {
    const s = await this.prisma.setting.findUnique({ where: { key: 'acct' } });
    const v = (s?.value as AcctSettings | undefined) ?? {};
    return {
      ...v,
      royaltyDueDay: v.royaltyDueDay ?? ACCT_DEFAULTS.royaltyDueDay,
      supplyDueDay: v.supplyDueDay ?? ACCT_DEFAULTS.supplyDueDay,
      openFees: { ...ACCT_DEFAULTS.openFees, ...(v.openFees ?? {}) },
    };
  }

  async saveSettings(actor: AuthUser, d: AcctSettingsDto) {
    const cur = await this.prisma.setting.findUnique({
      where: { key: 'acct' },
    });
    const value = { ...((cur?.value as AcctSettings) ?? {}), ...d };
    await this.prisma.setting.upsert({
      where: { key: 'acct' },
      create: { key: 'acct', value, updatedBy: actor.id },
      update: { value, updatedBy: actor.id },
    });
    await this.audit.log({
      actor,
      action: 'acct.settings',
      diff: { fields: Object.keys(d) },
    });
    return this.settings();
  }

  async summary() {
    const today = kstDate();
    const ym = today.slice(0, 7);
    const bills = await this.prisma.billing.findMany({
      where: { status: { not: 'CANCELED' } },
      include: { payments: true },
    });
    const open = bills.filter(
      (b) => b.status === 'ISSUED' || b.status === 'PARTIAL',
    );
    const left = (b: (typeof bills)[number]) =>
      b.amount - b.payments.reduce((a, p) => a + p.amount, 0);
    return {
      receivable: open.reduce((a, b) => a + left(b), 0),
      openCount: open.length,
      overdue: open.filter((b) => b.dueAt && ymdOf(b.dueAt) < today).length,
      issuedThisMonth: bills
        .filter((b) => b.issuedAt && ymdOf(b.issuedAt).startsWith(ym))
        .reduce((a, b) => a + b.amount, 0),
      paidThisMonth: bills
        .flatMap((b) => b.payments)
        .filter((p) => ymdOf(p.paidAt).startsWith(ym))
        .reduce((a, p) => a + p.amount, 0),
      bank: (await this.settings()).bank ?? null,
    };
  }

  // ───────── 월별 청구 화면 (로열티 · 물류비)

  /** 로열티: 가맹점별 그 달 매출 × 계약 요율 */
  async royaltyRows(period: string) {
    const [stores, sales, bills, s] = await Promise.all([
      this.prisma.store.findMany({ where: { type: 'FRANCHISE' } }),
      this.monthSales(period),
      this.liveBills('ROYALTY', period),
      this.settings(),
    ]);
    // 폐업 매장은 그 달 받을 로열티가 있을 때만 (매출이 있거나 이미 청구서를 만들었으면)
    const rows = stores
      .filter(
        (st) => st.status !== 'CLOSED' || sales.has(st.id) || bills.has(st.id),
      )
      .sort(byStoreCode)
      .map((st) => {
        const sale = sales.get(st.id) ?? null;
        const value = st.royaltyValue == null ? null : Number(st.royaltyValue);
        return {
          storeId: st.id,
          name: st.name,
          ownerName: st.ownerName,
          sales: sale?.amount ?? null,
          salesSource: sale?.source ?? null,
          royaltyType: st.royaltyType,
          royaltyValue: value,
          amount: royaltyAmount(sale?.amount ?? null, st.royaltyType, value),
          bill: this.billBrief(bills.get(st.id)),
        };
      });
    return { period, due: dueDate(period, s.royaltyDueDay, kstDate()), rows };
  }

  /**
   * 물류비: 매장별 그 달 앱 발주(취소 · 반려 제외) 합계.
   * 제때 발주는 제때에서 따로 정산되므로(기존 점주앱 안내) 청구에 넣지 않고 참고 금액으로만 보여 준다.
   */
  async supplyRows(period: string) {
    const [stores, orders, bills, s] = await Promise.all([
      this.prisma.store.findMany({
        where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      }),
      this.monthOrders(period),
      this.liveBills('SUPPLY', period),
      this.settings(),
    ]);
    const rows = stores.sort(byStoreCode).map((st) => {
      const mine = orders.filter((o) => o.storeId === st.id);
      const app = mine.filter((o) => o.source === 'DIRECT');
      const jette = mine.filter((o) => o.source === 'JETTE');
      return {
        storeId: st.id,
        name: st.name,
        type: st.type,
        orders: app.length,
        amount: app.reduce((a, o) => a + o.total, 0),
        jetteOrders: jette.length,
        jetteAmount: jette.reduce((a, o) => a + o.total, 0),
        bill: this.billBrief(bills.get(st.id)),
      };
    });
    return { period, due: dueDate(period, s.supplyDueDay, kstDate()), rows };
  }

  /** 청구서 만들기. storeId 가 없으면 그 달 아직 안 만든 매장 전부 */
  async issue(
    actor: AuthUser,
    kind: 'ROYALTY' | 'SUPPLY',
    period: string,
    storeId?: string,
  ) {
    const view =
      kind === 'ROYALTY'
        ? await this.royaltyRows(period)
        : await this.supplyRows(period);
    const targets = view.rows.filter(
      (r) =>
        !r.bill && (r.amount ?? 0) > 0 && (!storeId || r.storeId === storeId),
    );
    if (storeId && !targets.length)
      throw new BadRequestException(
        view.rows.find((r) => r.storeId === storeId)?.bill
          ? '이미 이 달 청구서가 있어요.'
          : '청구할 금액이 없어요.',
      );
    const orders = kind === 'SUPPLY' ? await this.monthOrders(period) : [];
    const made: string[] = [];
    for (const r of targets) {
      const amount = r.amount!;
      let items: { name: string; amount: number }[];
      let basis: Prisma.InputJsonValue;
      if (kind === 'ROYALTY') {
        const rr = r as Awaited<
          ReturnType<BillingService['royaltyRows']>
        >['rows'][number];
        const rate = rr.royaltyType === 'RATE' ? `${rr.royaltyValue}%` : '정액';
        items = [
          {
            name: `${period.replace('-', '년 ')}월 로열티 (매출 ${(rr.sales ?? 0).toLocaleString('ko-KR')}원 × ${rate})`,
            amount,
          },
        ];
        basis = {
          sales: rr.sales,
          salesSource: rr.salesSource,
          type: rr.royaltyType,
          value: rr.royaltyValue,
        };
      } else {
        items = orders
          .filter((o) => o.storeId === r.storeId && o.source === 'DIRECT')
          .map((o) => ({
            name: `${ymdOf(o.orderDate).slice(5).replace('-', '/')} 발주 ${o.no ?? ''}`,
            amount: o.total,
          }));
        basis = { orders: items.length };
      }
      const b = await this.create(
        kind,
        r.storeId,
        period,
        items,
        view.due,
        basis,
      );
      made.push(b.no);
      await this.notifications.notifyStoreOwners([r.storeId], {
        kind: 'billing.issued',
        title: `${KIND_KO[kind]} 청구 ${b.no} · ${amount.toLocaleString('ko-KR')}원`,
        body: `납부 기한 ${view.due}`,
        link: '/settle',
      });
    }
    await this.audit.log({
      actor,
      action: 'billing.issue',
      diff: { kind, period, storeId: storeId ?? null, made },
    });
    return { made };
  }

  /** 오픈비 · 기타: 항목을 직접 넣는다 */
  async issueManual(actor: AuthUser, d: ManualBillDto) {
    const st = await this.prisma.store.findUnique({ where: { id: d.storeId } });
    if (!st) throw new BadRequestException('매장을 골라 주세요.');
    const period = kstDate().slice(0, 7);
    if (
      d.kind === 'OPEN' &&
      (await this.liveBills('OPEN', period)).has(d.storeId)
    )
      throw new BadRequestException(
        '이번 달 이 매장 오픈비 청구서가 이미 있어요.',
      );
    const b = await this.create(
      d.kind,
      d.storeId,
      period,
      d.items,
      d.dueAt.slice(0, 10),
      { manual: true },
      d.memo,
    );
    await this.audit.log({
      actor,
      action: 'billing.issue',
      target: 'Billing',
      targetId: b.id,
      diff: { kind: d.kind, no: b.no },
    });
    await this.notifications.notifyStoreOwners([d.storeId], {
      kind: 'billing.issued',
      title: `${KIND_KO[d.kind]} 청구 ${b.no} · ${b.amount.toLocaleString('ko-KR')}원`,
      link: '/settle',
    });
    return this.view(await this.find(b.id));
  }

  // ───────── 청구서 목록 · 입금

  async list(q: BillQueryDto) {
    const where: Prisma.BillingWhereInput = {
      // 폐업 매장 청구서는 받을 돈이 남았을 때만 (매장을 콕 집어 물으면 다 보여 준다)
      ...(q.storeId
        ? { storeId: q.storeId }
        : {
            OR: [
              { store: { status: { not: 'CLOSED' } } },
              { status: { in: ['ISSUED', 'PARTIAL'] } },
            ],
          }),
      ...(q.issued
        ? {
            issuedAt: {
              gte: dbDate(`${q.issued}-01`),
              lt: dbDate(`${nextMonth(q.issued)}-01`),
            },
          }
        : {}),
      ...(q.filter === 'open'
        ? { status: { in: ['ISSUED', 'PARTIAL'] } }
        : q.filter === 'paid'
          ? { status: 'PAID' }
          : {}),
    };
    const rows = await this.prisma.billing.findMany({
      where,
      include: {
        items: true,
        payments: true,
        store: { select: { name: true, ownerName: true } },
      },
      orderBy: [{ issuedAt: 'desc' }, { no: 'desc' }],
      take: 500,
    });
    return rows.map((b) => this.view(b));
  }

  /** 청구서 한 장: 화면 · 인쇄용으로 매장 사업자 · 점주 연락처 · 본사 정보 · 보낸 기록까지 */
  async detail(id: string) {
    const b = await this.find(id);
    const [st, set, sends, owners] = await Promise.all([
      this.prisma.store.findUnique({ where: { id: b.storeId } }),
      this.settings(),
      this.prisma.auditLog.findMany({
        where: { target: 'Billing', targetId: id, action: 'billing.send' },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { createdAt: true },
      }),
      this.prisma.storeMember.count({
        where: { storeId: b.storeId, user: { kind: 'OWNER', active: true } },
      }),
    ]);
    return {
      ...this.view(b),
      doc: {
        bizName: st?.bizName ?? null,
        bizNo: st?.bizNo ? formatBizNo(st.bizNo) : null,
        bizOwner: st?.bizOwner ?? null,
        bizAddress: st?.bizAddress || st?.address || null,
        ownerPhone: decryptForView(st?.ownerPhone ?? null),
        ownerEmail: st?.ownerEmail ?? null,
        hqBizNo: set.hqBizNo ?? null,
        bank: set.bank ?? null,
      },
      ownerAccounts: owners,
      sentAt: sends.map((x) => x.createdAt.toISOString()),
    };
  }

  /** 점주 앱으로 청구서 다시 보내기 (알림함 + 푸시). 발행 때 한 번 가고, 독촉 · 재안내용 */
  async send(actor: AuthUser, id: string) {
    const b = await this.find(id);
    if (b.status === 'CANCELED')
      throw new BadRequestException('취소된 청구서예요.');
    const v = this.view(b);
    const owners = await this.prisma.storeMember.count({
      where: { storeId: b.storeId, user: { kind: 'OWNER', active: true } },
    });
    if (!owners)
      throw new BadRequestException(
        '이 매장에 연결된 점주 계정이 없어요. 문자나 메일로 보내 주세요.',
      );
    await this.notifications.notifyStoreOwners([b.storeId], {
      kind: 'billing.send',
      title: `${v.kindName} 청구 ${b.no} · ${(v.left || b.amount).toLocaleString('ko-KR')}원`,
      body: `${v.status === 'OVERDUE' ? '납부 기한이 지났어요. ' : ''}납부 기한 ${v.dueAt ?? ''}`,
      link: '/settle',
    });
    await this.audit.log({
      actor,
      action: 'billing.send',
      target: 'Billing',
      targetId: id,
      diff: { no: b.no, owners },
    });
    return this.detail(id);
  }

  async pay(actor: AuthUser, id: string, d: PayDto) {
    const b = await this.find(id);
    if (b.status === 'CANCELED')
      throw new BadRequestException('취소된 청구서예요.');
    const left = b.amount - b.payments.reduce((a, p) => a + p.amount, 0);
    if (left <= 0) throw new BadRequestException('이미 다 받은 청구서예요.');
    const amount = d.amount ?? left;
    if (amount > left)
      throw new BadRequestException(
        `남은 금액(${left.toLocaleString('ko-KR')}원)보다 많아요.`,
      );
    await this.prisma.payment.create({
      data: {
        billingId: id,
        amount,
        paidAt: dbDate(d.paidAt.slice(0, 10)),
        memo: d.memo,
        confirmedBy: actor.id,
      },
    });
    const status = paidStatus(b.amount, b.amount - left + amount);
    await this.prisma.billing.update({ where: { id }, data: { status } });
    await this.audit.log({
      actor,
      action: 'billing.pay',
      target: 'Billing',
      targetId: id,
      diff: { amount, paidAt: d.paidAt, status },
    });
    return this.detail(id);
  }

  /** 입금 확인 되돌리기: 입금 기록을 지우고 청구 상태로 */
  async unpay(actor: AuthUser, id: string) {
    const b = await this.find(id);
    await this.prisma.$transaction([
      this.prisma.payment.deleteMany({ where: { billingId: id } }),
      this.prisma.billing.update({ where: { id }, data: { status: 'ISSUED' } }),
    ]);
    await this.audit.log({
      actor,
      action: 'billing.unpay',
      target: 'Billing',
      targetId: id,
      diff: { removed: b.payments.length },
    });
    return this.detail(id);
  }

  /** 취소: 기록은 남고 미수금에서 빠진다. 같은 달 청구서를 다시 만들 수 있다 */
  async cancel(actor: AuthUser, id: string) {
    const b = await this.find(id);
    if (b.payments.length)
      throw new BadRequestException(
        '입금 기록이 있어요. 입금 확인을 먼저 되돌려 주세요.',
      );
    await this.prisma.billing.update({
      where: { id },
      data: { status: 'CANCELED' },
    });
    await this.audit.log({
      actor,
      action: 'billing.cancel',
      target: 'Billing',
      targetId: id,
      diff: { no: b.no },
    });
    return this.detail(id);
  }

  /** 매장별 미수금 */
  async receivables() {
    const bills = await this.prisma.billing.findMany({
      where: { status: { in: ['ISSUED', 'PARTIAL'] } },
      include: { payments: true, store: { select: { name: true } } },
    });
    const today = kstDate();
    const by = new Map<
      string,
      {
        storeId: string;
        name: string;
        amount: number;
        overdue: number;
        count: number;
      }
    >();
    for (const b of bills) {
      const left = b.amount - b.payments.reduce((a, p) => a + p.amount, 0);
      const x = by.get(b.storeId) ?? {
        storeId: b.storeId,
        name: b.store.name,
        amount: 0,
        overdue: 0,
        count: 0,
      };
      x.amount += left;
      x.count++;
      if (b.dueAt && ymdOf(b.dueAt) < today) x.overdue += left;
      by.set(b.storeId, x);
    }
    return [...by.values()].sort((a, b) => b.amount - a.amount);
  }

  /** 세금계산서 엑셀(CSV)용: 그 달 발행분, 보증금 같은 비과세 항목은 뺀다 */
  async taxRows(issued: string) {
    const [bills, s] = await Promise.all([
      this.prisma.billing.findMany({
        where: {
          status: { not: 'CANCELED' },
          issuedAt: {
            gte: dbDate(`${issued}-01`),
            lt: dbDate(`${nextMonth(issued)}-01`),
          },
        },
        include: { items: true, store: true },
        orderBy: { no: 'asc' },
      }),
      this.settings(),
    ]);
    return {
      hqBizNo: s.hqBizNo ?? null,
      rows: bills
        .map((b) => {
          const taxable = b.items
            .filter((i) => i.taxable)
            .reduce((a, i) => a + i.amount, 0);
          const { supply, vat } = splitVat(taxable);
          return {
            no: b.no,
            issuedAt: b.issuedAt ? ymdOf(b.issuedAt) : '',
            storeName: b.store.name,
            bizNo: b.store.bizNo ? formatBizNo(b.store.bizNo) : '',
            bizName: b.store.bizName ?? '',
            bizOwner: b.store.bizOwner ?? b.store.ownerName ?? '',
            bizAddress: b.store.bizAddress ?? b.store.address ?? '',
            bizType: b.store.bizType ?? '',
            bizItem: b.store.bizItem ?? '',
            taxEmail: b.store.taxEmail ?? b.store.ownerEmail ?? '',
            item: `${KIND_KO[b.kind]} ${b.period}`,
            supply,
            vat,
            total: taxable,
            excluded: b.amount - taxable,
          };
        })
        .filter((r) => r.total > 0),
    };
  }

  // ───────── 점주 정산 탭

  /** 점주 정산 탭: 미수금, 이번 달 예상 로열티, 최근 12개월 월별(매출 · 로열티 · 물류 · 기타 청구) */
  async ownerSettle(storeId: string) {
    const today = kstDate();
    const ym = today.slice(0, 7);
    const months = Array.from({ length: 12 }, (_, i) => {
      const [y, m] = ym.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7);
    });
    const [bills, store, s, sales, orders] = await Promise.all([
      this.prisma.billing.findMany({
        where: { storeId, status: { not: 'CANCELED' } },
        include: {
          items: true,
          payments: true,
          store: { select: { name: true, ownerName: true } },
        },
        orderBy: [{ period: 'desc' }, { no: 'desc' }],
        take: 100,
      }),
      this.prisma.store.findUniqueOrThrow({ where: { id: storeId } }),
      this.settings(),
      Promise.all(months.map((m) => this.monthSales(m))),
      this.prisma.order.findMany({
        where: {
          storeId,
          orderDate: { gte: dbDate(`${months[11]}-01`) },
          status: { in: [...LIVE_ORDER] },
        },
        select: { orderDate: true, total: true, source: true },
      }),
    ]);
    const views = bills.map((b) => this.view(b));
    const value =
      store.royaltyValue == null ? null : Number(store.royaltyValue);
    const franchise = store.type === 'FRANCHISE';
    return {
      bank: s.bank ?? null,
      royaltyType: store.royaltyType,
      royaltyValue: value,
      royaltyDueDay: s.royaltyDueDay,
      receivable: views
        .filter((b) => b.left > 0)
        .reduce((a, b) => a + b.left, 0),
      months: months.map((m, i) => {
        const sale = sales[i].get(storeId)?.amount ?? null;
        const os = orders.filter((o) => ymdOf(o.orderDate).startsWith(m));
        return {
          period: m,
          sales: sale,
          /** 청구서가 없을 때 보여 줄 예상 로열티 (매출 × 요율) */
          royaltyEstimate: franchise
            ? royaltyAmount(sale, store.royaltyType, value)
            : null,
          jetteSupply: os
            .filter((o) => o.source === 'JETTE')
            .reduce((a, o) => a + o.total, 0),
          appSupply: os
            .filter((o) => o.source === 'DIRECT')
            .reduce((a, o) => a + o.total, 0),
          bills: views.filter((b) => b.period === m),
        };
      }),
      bills: views,
    };
  }

  // ───────── 내부

  private async find(id: string): Promise<FullBill> {
    const b = await this.prisma.billing.findUnique({
      where: { id },
      include: {
        items: true,
        payments: true,
        store: { select: { name: true, ownerName: true } },
      },
    });
    if (!b) throw new NotFoundException('청구서를 찾을 수 없어요.');
    return b;
  }

  private async create(
    kind: BillingKind,
    storeId: string,
    period: string,
    items: { name: string; amount: number; taxable?: boolean }[],
    due: string,
    basis: Prisma.InputJsonValue,
    memo?: string,
  ) {
    const today = kstDate();
    const prefix = billNoPrefix(kind, today);
    for (let attempt = 0; attempt < 5; attempt++) {
      const n = await this.prisma.billing.count({
        where: { no: { startsWith: prefix } },
      });
      const no = `${prefix}${String(n + 1 + attempt).padStart(3, '0')}`;
      try {
        return await this.prisma.billing.create({
          data: {
            no,
            kind,
            storeId,
            period,
            amount: items.reduce((a, i) => a + i.amount, 0),
            issuedAt: dbDate(today),
            dueAt: dbDate(due),
            status: 'ISSUED',
            memo: memo?.trim() || null,
            basis,
            items: {
              create: items.map((i) => ({
                name: i.name,
                amount: i.amount,
                taxable: i.taxable ?? true,
              })),
            },
          },
        });
      } catch (e) {
        if (!(
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        ))
          throw e;
        // 같은 달 청구서가 동시에 만들어진 경우면 멈추고, 청구번호만 겹친 경우면 다음 번호로
        if ((await this.liveBills(kind, period)).has(storeId))
          throw new BadRequestException(
            '이미 같은 달 청구서가 있어요. 새로고침해 주세요.',
          );
      }
    }
    throw new BadRequestException(
      '청구번호를 만들지 못했어요. 다시 시도해 주세요.',
    );
  }

  /** 그 달 매장별 매출: 월 매출표 값이 있으면 그것, 없으면 일매출 합계 */
  private async monthSales(ym: string) {
    const from = dbDate(`${ym}-01`);
    const to = dbDate(`${nextMonth(ym)}-01`);
    const [monthly, daily] = await Promise.all([
      this.prisma.monthlySales.findMany({ where: { month: from } }),
      this.prisma.dailySales.groupBy({
        by: ['storeId'],
        where: { date: { gte: from, lt: to } },
        _sum: { total: true },
        _count: true,
      }),
    ]);
    const m = new Map<
      string,
      { amount: number; source: 'monthly' | 'daily'; days?: number }
    >();
    for (const d of daily)
      m.set(d.storeId, {
        amount: d._sum.total ?? 0,
        source: 'daily',
        days: d._count,
      });
    for (const x of monthly)
      m.set(x.storeId, { amount: x.amount, source: 'monthly' });
    return m;
  }

  private monthOrders(ym: string) {
    return this.prisma.order.findMany({
      where: {
        orderDate: {
          gte: dbDate(`${ym}-01`),
          lt: dbDate(`${nextMonth(ym)}-01`),
        },
        status: { in: [...LIVE_ORDER] },
      },
      select: {
        id: true,
        no: true,
        storeId: true,
        orderDate: true,
        total: true,
        source: true,
      },
      orderBy: { orderDate: 'asc' },
    });
  }

  private async liveBills(kind: BillingKind, period: string) {
    const rows = await this.prisma.billing.findMany({
      where: { kind, period, status: { not: 'CANCELED' } },
      include: { payments: true },
    });
    return new Map(rows.map((b) => [b.storeId, b]));
  }

  private billBrief(b?: Billing & { payments: Payment[] }) {
    if (!b) return null;
    const paid = b.payments.reduce((a, p) => a + p.amount, 0);
    return {
      id: b.id,
      no: b.no,
      amount: b.amount,
      paid,
      dueAt: b.dueAt ? ymdOf(b.dueAt) : null,
      status: effectiveStatus(
        b.status,
        b.dueAt ? ymdOf(b.dueAt) : null,
        kstDate(),
      ),
    };
  }

  private view(b: FullBill) {
    const paid = b.payments.reduce((a, p) => a + p.amount, 0);
    const dueAt = b.dueAt ? ymdOf(b.dueAt) : null;
    return {
      id: b.id,
      no: b.no,
      kind: b.kind,
      kindName: KIND_KO[b.kind],
      storeId: b.storeId,
      storeName: b.store.name,
      ownerName: b.store.ownerName,
      period: b.period,
      amount: b.amount,
      paid,
      left: b.status === 'CANCELED' ? 0 : b.amount - paid,
      issuedAt: b.issuedAt ? ymdOf(b.issuedAt) : null,
      dueAt,
      status: effectiveStatus(b.status, dueAt, kstDate()),
      memo: b.memo,
      items: b.items.map((i) => ({
        name: i.name,
        amount: i.amount,
        taxable: i.taxable,
      })),
      payments: b.payments
        .sort((x, y) => x.paidAt.getTime() - y.paidAt.getTime())
        .map((p) => ({
          amount: p.amount,
          paidAt: ymdOf(p.paidAt),
          memo: p.memo,
        })),
    };
  }
}
