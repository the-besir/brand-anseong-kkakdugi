import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import {
  decryptForView,
  encryptField,
  hashSecret,
  normalizePhone,
  phoneHash,
} from '../common/crypto';
import { GeoSearch } from '../geo/geo-search';
import { PrismaService } from '../prisma/prisma.service';
import {
  ATTEND_KEY,
  brandShort,
  payConfig,
  siteOf,
  STAFF_DEFAULT_PASSWORD,
} from './attend-shared';
import type {
  PayConfigDto,
  PunchQueryDto,
  PunchSaveDto,
  SiteDto,
  StaffLeaveDto,
  StaffSaveDto,
} from './attend.dto';
import { computePay, kstDay, payRange, workMin, type TaxMode } from './pay';

/** 퇴근을 안 찍고 이만큼 지나면 '퇴근 안 찍음'으로 본다 */
const STALE_MS = 16 * 3600_000;
const STORE_WHERE: Prisma.StoreWhereInput = {
  status: { in: ['OPEN', 'PREPARING'] },
  type: { not: 'PARTNER' },
};

@Injectable()
export class AttendService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly geo: GeoSearch,
  ) {}

  /* ---------- 매장 출근 위치 ---------- */

  async sites() {
    const stores = await this.prisma.store.findMany({
      where: STORE_WHERE,
      include: { attendSite: true, _count: { select: { staffs: true } } },
      orderBy: { code: 'asc' },
    });
    const active = await this.prisma.staffStore.groupBy({
      by: ['storeId'],
      where: { staff: { active: true } },
      _count: { _all: true },
    });
    const n = new Map(active.map((a) => [a.storeId, a._count._all]));
    return stores.map((st) => ({
      ...siteOf(st),
      short: brandShort(st.name),
      staff: n.get(st.id) ?? 0,
    }));
  }

  async saveSite(actor: AuthUser, storeId: string, d: SiteDto) {
    const st = await this.prisma.store.findUnique({ where: { id: storeId } });
    if (!st) throw new NotFoundException('매장을 찾을 수 없어요.');
    if ((d.lat == null) !== (d.lng == null))
      throw new BadRequestException('위도와 경도를 같이 넣어 주세요.');
    const data = {
      ...(d.lat !== undefined
        ? { lat: d.lat, lng: d.lng, address: d.address ?? null }
        : {}),
      ...(d.radiusM !== undefined ? { radiusM: d.radiusM } : {}),
      ...(d.fivePlus !== undefined ? { fivePlus: d.fivePlus } : {}),
    };
    await this.prisma.attendSite.upsert({
      where: { storeId },
      create: { storeId, ...data },
      update: data,
    });
    await this.audit.log({
      actor,
      action: 'attend.site',
      target: 'Store',
      targetId: storeId,
      diff: data,
    });
    const fresh = await this.prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      include: { attendSite: true },
    });
    return siteOf(fresh);
  }

  geocode(q: string) {
    return this.geo.search(q);
  }
  reverse(lat: number, lng: number) {
    return this.geo.reverse(lat, lng);
  }

  /* ---------- 직원 계정 ---------- */

  async staffList(storeId?: string) {
    const rows = await this.prisma.staff.findMany({
      where: storeId ? { stores: { some: { storeId } } } : {},
      include: {
        stores: { include: { store: { select: { id: true, name: true } } } },
      },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    const open = await this.prisma.punch.findMany({
      where: { staffId: { in: rows.map((r) => r.id) }, outAt: null },
      select: { staffId: true, inAt: true },
    });
    const working = new Map(
      open
        .filter((o) => Date.now() - o.inAt.getTime() < STALE_MS)
        .map((o) => [o.staffId, o.inAt]),
    );
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      phone: decryptForView(s.phone),
      wage: s.wage,
      tax: s.tax,
      joinedOn: s.joinedOn,
      leftOn: s.leftOn,
      active: s.active,
      memo: s.memo,
      lastLoginAt: s.lastLoginAt,
      stores: s.stores.map((x) => ({
        id: x.store.id,
        name: brandShort(x.store.name),
      })),
      workingSince: working.get(s.id) ?? null,
    }));
  }

  private async checkStaff(d: StaffSaveDto, id?: string) {
    const digits = normalizePhone(d.phone);
    if (!/^01\d{8,9}$/.test(digits))
      throw new BadRequestException('휴대폰 번호를 확인해 주세요.');
    const hash = phoneHash(digits);
    const dup = await this.prisma.staff.findUnique({
      where: { phoneHash: hash },
    });
    if (dup && dup.id !== id)
      throw new BadRequestException(`이미 ${dup.name} 직원이 쓰는 번호예요.`);
    const ids = [...new Set(d.storeIds)];
    if (!ids.length) throw new BadRequestException('일할 매장을 골라 주세요.');
    const n = await this.prisma.store.count({ where: { id: { in: ids } } });
    if (n !== ids.length)
      throw new BadRequestException('매장을 다시 골라 주세요.');
    return { digits, hash, ids };
  }

  async createStaff(actor: AuthUser, d: StaffSaveDto) {
    const { digits, hash, ids } = await this.checkStaff(d);
    const s = await this.prisma.staff.create({
      data: {
        name: d.name.trim(),
        phone: encryptField(digits),
        phoneHash: hash,
        password: await hashSecret(STAFF_DEFAULT_PASSWORD),
        wage: d.wage,
        tax: d.tax,
        joinedOn: d.joinedOn ?? kstDay(new Date()),
        memo: d.memo?.trim() || null,
        stores: { create: ids.map((storeId) => ({ storeId })) },
      },
    });
    await this.audit.log({
      actor,
      action: 'attend.staff-create',
      target: 'Staff',
      targetId: s.id,
      diff: { stores: ids },
    });
    return { id: s.id, login: digits, password: STAFF_DEFAULT_PASSWORD };
  }

  async updateStaff(actor: AuthUser, id: string, d: StaffSaveDto) {
    const cur = await this.prisma.staff.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('직원을 찾을 수 없어요.');
    const { digits, hash, ids } = await this.checkStaff(d, id);
    await this.prisma.$transaction([
      this.prisma.staffStore.deleteMany({
        where: { staffId: id, storeId: { notIn: ids } },
      }),
      this.prisma.staffStore.createMany({
        data: ids.map((storeId) => ({ staffId: id, storeId })),
        skipDuplicates: true,
      }),
      this.prisma.staff.update({
        where: { id },
        data: {
          name: d.name.trim(),
          ...(hash !== cur.phoneHash
            ? { phone: encryptField(digits), phoneHash: hash }
            : {}),
          wage: d.wage,
          tax: d.tax,
          joinedOn: d.joinedOn ?? cur.joinedOn,
          memo: d.memo?.trim() || null,
        },
      }),
    ]);
    await this.audit.log({
      actor,
      action: 'attend.staff-update',
      target: 'Staff',
      targetId: id,
      diff: { wage: [cur.wage, d.wage], tax: [cur.tax, d.tax], stores: ids },
    });
  }

  async resetPassword(actor: AuthUser, id: string) {
    const s = await this.prisma.staff.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('직원을 찾을 수 없어요.');
    await this.prisma.staff.update({
      where: { id },
      data: {
        password: await hashSecret(STAFF_DEFAULT_PASSWORD),
        tokenVersion: { increment: 1 },
      },
    });
    await this.audit.log({
      actor,
      action: 'attend.staff-reset',
      target: 'Staff',
      targetId: id,
    });
    return { password: STAFF_DEFAULT_PASSWORD };
  }

  async leave(actor: AuthUser, id: string, d: StaffLeaveDto) {
    const s = await this.prisma.staff.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('직원을 찾을 수 없어요.');
    const left = d.left !== false;
    await this.prisma.staff.update({
      where: { id },
      data: left
        ? {
            active: false,
            leftOn: d.leftOn ?? kstDay(new Date()),
            tokenVersion: { increment: 1 },
          }
        : { active: true, leftOn: null },
    });
    await this.audit.log({
      actor,
      action: left ? 'attend.staff-leave' : 'attend.staff-return',
      target: 'Staff',
      targetId: id,
    });
  }

  /* ---------- 기록 ---------- */

  async overview() {
    const today = kstDay(new Date());
    const [open, todays, reqs] = await Promise.all([
      this.prisma.punch.findMany({
        where: { outAt: null },
        include: {
          staff: { select: { name: true } },
          store: { select: { name: true } },
        },
        orderBy: { inAt: 'asc' },
      }),
      this.prisma.punch.findMany({
        where: { day: today },
        select: { staffId: true },
      }),
      this.prisma.punchRequest.count({ where: { status: 'open' } }),
    ]);
    const now = Date.now();
    return {
      today,
      working: open
        .filter((p) => now - p.inAt.getTime() < STALE_MS)
        .map((p) => ({
          id: p.id,
          staffName: p.staff.name,
          storeId: p.storeId,
          storeName: brandShort(p.store.name),
          inAt: p.inAt,
        })),
      missedOut: open.filter((p) => now - p.inAt.getTime() >= STALE_MS).length,
      todayStaff: new Set(todays.map((p) => p.staffId)).size,
      openRequests: reqs,
    };
  }

  async punches(q: PunchQueryDto) {
    if (q.from > q.to) throw new BadRequestException('기간을 확인해 주세요.');
    const rows = await this.prisma.punch.findMany({
      where: {
        day: { gte: q.from, lte: q.to },
        ...(q.storeId ? { storeId: q.storeId } : {}),
        ...(q.staffId ? { staffId: q.staffId } : {}),
      },
      include: {
        staff: { select: { name: true } },
        store: { select: { name: true } },
      },
      orderBy: { inAt: 'desc' },
      take: 2000,
    });
    const now = Date.now();
    return rows.map((p) => ({
      id: p.id,
      day: p.day,
      staffId: p.staffId,
      staffName: p.staff.name,
      storeId: p.storeId,
      storeName: brandShort(p.store.name),
      inAt: p.inAt,
      outAt: p.outAt,
      breakMin: p.breakMin,
      minutes: workMin(p),
      inDist: p.inDist,
      outDist: p.outDist,
      source: p.source,
      note: p.note,
      edited: !!p.editedAt,
      status: p.outAt
        ? 'done'
        : now - p.inAt.getTime() >= STALE_MS
          ? 'missed'
          : 'working',
    }));
  }

  private times(inAt: Date, outAt: Date | null) {
    if (outAt && outAt <= inAt)
      throw new BadRequestException('퇴근 시간이 출근 시간보다 늦어야 해요.');
    if (outAt && outAt.getTime() - inAt.getTime() > 24 * 3600_000)
      throw new BadRequestException('한 번 근무가 24시간을 넘을 수 없어요.');
    if (inAt.getTime() > Date.now() + 5 * 60_000)
      throw new BadRequestException('앞으로의 시간은 넣을 수 없어요.');
  }

  async addPunch(actor: AuthUser, d: PunchSaveDto) {
    if (!d.staffId || !d.storeId || !d.inAt)
      throw new BadRequestException('직원 · 매장 · 출근 시간을 넣어 주세요.');
    const link = await this.prisma.staffStore.findUnique({
      where: { staffId_storeId: { staffId: d.staffId, storeId: d.storeId } },
    });
    if (!link)
      throw new BadRequestException(
        '그 매장 직원이 아니에요. 계정 탭에서 매장을 먼저 넣어 주세요.',
      );
    const inAt = new Date(d.inAt);
    const outAt = d.outAt ? new Date(d.outAt) : null;
    this.times(inAt, outAt);
    const p = await this.prisma.punch.create({
      data: {
        staffId: d.staffId,
        storeId: d.storeId,
        day: kstDay(inAt),
        inAt,
        outAt,
        breakMin: d.breakMin ?? null,
        note: d.note?.trim() || null,
        source: 'hq',
        editedBy: actor.id,
        editedAt: new Date(),
      },
    });
    await this.audit.log({
      actor,
      action: 'attend.punch-add',
      target: 'Punch',
      targetId: p.id,
    });
    return { id: p.id };
  }

  async updatePunch(actor: AuthUser, id: string, d: PunchSaveDto) {
    const cur = await this.prisma.punch.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('기록을 찾을 수 없어요.');
    const inAt = d.inAt ? new Date(d.inAt) : cur.inAt;
    const outAt =
      d.outAt === undefined ? cur.outAt : d.outAt ? new Date(d.outAt) : null;
    this.times(inAt, outAt);
    if (!outAt) {
      const other = await this.prisma.punch.findFirst({
        where: { staffId: cur.staffId, outAt: null, id: { not: id } },
      });
      if (other)
        throw new BadRequestException(
          '이 직원은 이미 퇴근 전 기록이 있어요. 퇴근 시간을 넣어 주세요.',
        );
    }
    await this.prisma.punch.update({
      where: { id },
      data: {
        inAt,
        outAt,
        day: kstDay(inAt),
        ...(d.breakMin !== undefined ? { breakMin: d.breakMin } : {}),
        ...(d.note !== undefined ? { note: d.note?.trim() || null } : {}),
        editedBy: actor.id,
        editedAt: new Date(),
      },
    });
    await this.audit.log({
      actor,
      action: 'attend.punch-edit',
      target: 'Punch',
      targetId: id,
      diff: {
        inAt: [cur.inAt.toISOString(), inAt.toISOString()],
        outAt: [cur.outAt?.toISOString() ?? null, outAt?.toISOString() ?? null],
      },
    });
  }

  async deletePunch(actor: AuthUser, id: string) {
    const cur = await this.prisma.punch.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('기록을 찾을 수 없어요.');
    await this.prisma.punch.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'attend.punch-delete',
      target: 'Punch',
      targetId: id,
      diff: {
        staffId: cur.staffId,
        inAt: cur.inAt.toISOString(),
        outAt: cur.outAt?.toISOString() ?? null,
      },
    });
  }

  async requests(status: string = 'open') {
    const rows = await this.prisma.punchRequest.findMany({
      where: status === 'all' ? {} : { status },
      include: {
        staff: { select: { name: true } },
        store: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => ({
      id: r.id,
      day: r.day,
      text: r.text,
      status: r.status,
      createdAt: r.createdAt,
      staffId: r.staffId,
      staffName: r.staff.name,
      storeId: r.storeId,
      storeName: brandShort(r.store.name),
    }));
  }

  async doneRequest(actor: AuthUser, id: string) {
    const r = await this.prisma.punchRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('요청을 찾을 수 없어요.');
    await this.prisma.punchRequest.update({
      where: { id },
      data: { status: 'done', doneBy: actor.id, doneAt: new Date() },
    });
  }

  /* ---------- 분석 (월급) ---------- */

  async pay(month: string) {
    const { from, to } = payRange(month);
    const [stores, punches, payrolls, config] = await Promise.all([
      this.prisma.store.findMany({
        where: { type: { not: 'PARTNER' } },
        include: { attendSite: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.punch.findMany({
        where: { day: { gte: from, lte: to } },
        include: { staff: true },
      }),
      this.prisma.payroll.findMany({ where: { month } }),
      payConfig(this.prisma),
    ]);
    const today = kstDay(new Date());
    const [y, m] = month.split('-').map(Number);
    const sales = await this.prisma.dailySales.groupBy({
      by: ['storeId'],
      where: {
        date: {
          gte: new Date(Date.UTC(y, m - 1, 1)),
          lt: new Date(Date.UTC(y, m, 1)),
        },
      },
      _sum: { total: true },
    });
    const saleOf = new Map(sales.map((s) => [s.storeId, s._sum.total ?? 0]));

    const out = stores
      .map((st) => {
        const ps = punches.filter((p) => p.storeId === st.id);
        if (!ps.some((p) => p.day.startsWith(month))) return null;
        const staffIds = [...new Set(ps.map((p) => p.staffId))];
        const lines = staffIds
          .map((sid) => {
            const mine = ps.filter((p) => p.staffId === sid);
            if (!mine.some((p) => p.day.startsWith(month))) return null;
            const s = mine[0].staff;
            const line = computePay({
              month,
              punches: mine,
              wage: s.wage,
              tax: s.tax as TaxMode,
              fivePlus: st.attendSite?.fivePlus ?? false,
              today,
              config,
            });
            const open = mine.filter(
              (p) => !p.outAt && p.day.startsWith(month),
            ).length;
            return {
              staffId: sid,
              name: s.name,
              wage: s.wage,
              tax: s.tax,
              active: s.active,
              open,
              ...line,
            };
          })
          .filter((x) => !!x)
          .sort((a, b) => b.gross - a.gross);
        const pr = payrolls.find((p) => p.storeId === st.id);
        const sum = (
          k:
            | 'minutes'
            | 'base'
            | 'juhu'
            | 'overtime'
            | 'night'
            | 'gross'
            | 'net',
        ) => lines.reduce((t, l) => t + l[k], 0);
        return {
          storeId: st.id,
          storeName: brandShort(st.name),
          type: st.type,
          fivePlus: st.attendSite?.fivePlus ?? false,
          sales: saleOf.get(st.id) ?? 0,
          lines,
          total: {
            minutes: sum('minutes'),
            base: sum('base'),
            juhu: sum('juhu'),
            overtime: sum('overtime'),
            night: sum('night'),
            gross: sum('gross'),
            net: sum('net'),
            deduct: lines.reduce((t, l) => t + l.deduct.total, 0),
            open: lines.reduce((t, l) => t + l.open, 0),
            pending: lines.some((l) => l.weeks.some((w) => w.pending)),
          },
          confirmed: pr
            ? {
                at: pr.confirmedAt,
                gross: pr.gross,
                net: pr.net,
                expense: !!pr.expenseId,
              }
            : null,
        };
      })
      .filter((x) => !!x);

    // 지난달 확정 합계 (비교용)
    const pm =
      m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    const prev = await this.prisma.payroll.aggregate({
      where: { month: pm },
      _sum: { gross: true },
    });
    return {
      month,
      today,
      config,
      stores: out,
      prevGross: prev._sum.gross ?? null,
    };
  }

  async confirm(actor: AuthUser, month: string, storeId: string) {
    const r = await this.pay(month);
    const st = r.stores.find((s) => s.storeId === storeId);
    if (!st)
      throw new BadRequestException('이 달 이 매장 출퇴근 기록이 없어요.');
    if (st.total.open)
      throw new BadRequestException(
        `퇴근을 안 찍은 기록이 ${st.total.open}건 있어요. 기록 탭에서 먼저 고쳐 주세요.`,
      );
    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: storeId },
    });
    const lines = st.lines.map((l) => ({
      staffId: l.staffId,
      name: l.name,
      wage: l.wage,
      minutes: l.minutes,
      base: l.base,
      juhu: l.juhu,
      overtime: l.overtime,
      night: l.night,
      gross: l.gross,
      deduct: l.deduct,
      net: l.net,
    }));
    const prev = await this.prisma.payroll.findUnique({
      where: { month_storeId: { month, storeId } },
    });
    // 직영만 본사 비용(인건비)에 넣는다. 가맹점 알바 인건비는 점주 몫이라 계산만
    let expenseId: string | null = prev?.expenseId ?? null;
    if (store.type === 'DIRECT') {
      const memo = `${brandShort(store.name)} 알바 ${lines.length}명 (출퇴근 관리 확정)`;
      if (
        expenseId &&
        (await this.prisma.expense.findUnique({ where: { id: expenseId } }))
      ) {
        await this.prisma.expense.update({
          where: { id: expenseId },
          data: { amount: st.total.gross, memo },
        });
      } else {
        const e = await this.prisma.expense.create({
          data: {
            period: month,
            category: '인건비',
            amount: st.total.gross,
            memo,
            createdBy: actor.id,
          },
        });
        expenseId = e.id;
      }
    }
    await this.prisma.payroll.upsert({
      where: { month_storeId: { month, storeId } },
      create: {
        month,
        storeId,
        gross: st.total.gross,
        net: st.total.net,
        lines,
        expenseId,
        confirmedBy: actor.id,
      },
      update: {
        gross: st.total.gross,
        net: st.total.net,
        lines,
        expenseId,
        confirmedBy: actor.id,
        confirmedAt: new Date(),
      },
    });
    await this.audit.log({
      actor,
      action: 'attend.pay-confirm',
      target: 'Store',
      targetId: storeId,
      diff: { month, gross: st.total.gross },
    });
    return { gross: st.total.gross, expense: !!expenseId };
  }

  async unconfirm(actor: AuthUser, month: string, storeId: string) {
    const pr = await this.prisma.payroll.findUnique({
      where: { month_storeId: { month, storeId } },
    });
    if (!pr) return;
    if (pr.expenseId)
      await this.prisma.expense.deleteMany({ where: { id: pr.expenseId } });
    await this.prisma.payroll.delete({ where: { id: pr.id } });
    await this.audit.log({
      actor,
      action: 'attend.pay-unconfirm',
      target: 'Store',
      targetId: storeId,
      diff: { month },
    });
  }

  getConfig() {
    return payConfig(this.prisma);
  }

  async setConfig(actor: AuthUser, d: PayConfigDto) {
    const value = { minWage: d.minWage, rates: { ...d.rates } };
    await this.prisma.setting.upsert({
      where: { key: ATTEND_KEY },
      create: { key: ATTEND_KEY, value, updatedBy: actor.id },
      update: { value, updatedBy: actor.id },
    });
    await this.audit.log({ actor, action: 'attend.config', diff: value });
    return value;
  }
}
