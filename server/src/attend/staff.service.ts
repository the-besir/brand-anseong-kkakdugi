import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ThrottleService } from '../auth/throttle.service';
import {
  hashSecret,
  normalizePhone,
  phoneHash,
  verifySecret,
} from '../common/crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { brandShort, payConfig, siteOf, type Site } from './attend-shared';
import {
  computePay,
  distanceM,
  kstDay,
  payRange,
  workMin,
  type TaxMode,
} from './pay';
import { staffTokens, verifyStaff, type StaffUser } from './staff-auth';
import type { PunchDto } from './attend.dto';

/** GPS 오차가 이보다 크면 받지 않는다(실내 · 와이파이 위치) */
const MAX_ACC = 200;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly throttle: ThrottleService,
    private readonly notifications: NotificationsService,
  ) {}

  /* ---------- 로그인 ---------- */

  async login(phone: string, password: string) {
    const digits = normalizePhone(phone);
    const key = `staff:${digits}`;
    await this.throttle.assertOpen(key);
    const s = /^01\d{8,9}$/.test(digits)
      ? await this.prisma.staff.findUnique({
          where: { phoneHash: phoneHash(digits) },
        })
      : null;
    if (!s || !s.active || !(await verifySecret(password, s.password))) {
      await this.throttle.fail(key);
      throw new UnauthorizedException(
        '휴대폰 번호 또는 비밀번호가 맞지 않아요.',
      );
    }
    await this.throttle.reset(key);
    await this.prisma.staff.update({
      where: { id: s.id },
      data: { lastLoginAt: new Date() },
    });
    return staffTokens(this.jwt, s);
  }

  async refresh(refreshToken: string) {
    const s = await verifyStaff(
      this.jwt,
      this.prisma,
      refreshToken,
      'staff-rt',
    );
    return staffTokens(this.jwt, s);
  }

  async changePassword(me: StaffUser, current: string, next: string) {
    const s = await this.prisma.staff.findUniqueOrThrow({
      where: { id: me.id },
    });
    if (!(await verifySecret(current, s.password)))
      throw new BadRequestException('지금 비밀번호가 맞지 않아요.');
    await this.prisma.staff.update({
      where: { id: me.id },
      data: { password: await hashSecret(next) },
    });
  }

  /* ---------- 홈 ---------- */

  private async sites(me: StaffUser) {
    const stores = await this.prisma.store.findMany({
      where: { id: { in: me.storeIds } },
      include: { attendSite: true },
      orderBy: { code: 'asc' },
    });
    return stores.map((st) => siteOf(st));
  }

  async me(me: StaffUser) {
    const s = await this.prisma.staff.findUniqueOrThrow({
      where: { id: me.id },
    });
    const sites = await this.sites(me);
    const open = await this.prisma.punch.findFirst({
      where: { staffId: me.id, outAt: null },
      orderBy: { inAt: 'desc' },
    });
    const today = kstDay(new Date());
    const todays = await this.prisma.punch.findMany({
      where: { staffId: me.id, day: today },
      orderBy: { inAt: 'asc' },
    });
    return {
      name: s.name,
      wage: s.wage,
      stores: sites.map((x) => ({
        id: x.id,
        name: brandShort(x.name),
        address: x.address,
        lat: x.lat,
        lng: x.lng,
        radiusM: x.radiusM,
      })),
      open: open
        ? { id: open.id, storeId: open.storeId, inAt: open.inAt }
        : null,
      today: todays.map((p) => ({
        id: p.id,
        storeId: p.storeId,
        inAt: p.inAt,
        outAt: p.outAt,
        minutes: workMin(p),
      })),
    };
  }

  /* ---------- 출퇴근 ---------- */

  /** 위치를 확인해 매장과 거리를 잰다. 반경 밖 · 가짜 위치 · 오차가 크면 막는다 */
  private check(site: Site, d: PunchDto) {
    if (d.mock)
      throw new BadRequestException(
        '가짜 위치(위치 조작 앱)가 켜져 있어요. 끄고 다시 해 주세요.',
      );
    if (site.lat == null || site.lng == null)
      throw new BadRequestException(
        '매장 위치가 아직 등록되지 않았어요. 본사에 알려 주세요.',
      );
    const acc = d.acc != null ? Math.round(d.acc) : null;
    if (acc != null && acc > MAX_ACC)
      throw new BadRequestException(
        `위치가 정확하지 않아요 (오차 ${acc}m). 창가나 밖에서 다시 해 주세요.`,
      );
    const dist = distanceM(
      { lat: d.lat, lng: d.lng },
      { lat: site.lat, lng: site.lng },
    );
    return { dist, acc, ok: dist <= site.radiusM };
  }

  async punchIn(me: StaffUser, d: PunchDto) {
    const open = await this.prisma.punch.findFirst({
      where: { staffId: me.id, outAt: null },
    });
    if (open)
      throw new BadRequestException(
        '이미 출근해 있어요. 퇴근을 먼저 눌러 주세요.',
      );
    const sites = (await this.sites(me)).filter(
      (s) => !d.storeId || s.id === d.storeId,
    );
    if (!sites.length)
      throw new BadRequestException(
        '일하는 매장이 없어요. 본사에 알려 주세요.',
      );
    // 여러 매장이면 가장 가까운 매장
    const tried = sites.map((s) => ({ s, ...this.safeCheck(s, d) }));
    const hit = tried
      .filter((x) => x.r?.ok)
      .sort((a, b) => a.r!.dist - b.r!.dist)[0];
    if (!hit) {
      const err = tried.find((x) => x.err)?.err;
      if (err && !tried.some((x) => x.r)) throw err;
      const near = tried
        .filter((x) => x.r)
        .sort((a, b) => a.r!.dist - b.r!.dist)[0];
      throw new BadRequestException(
        `${brandShort(near.s.name)}에서 ${near.r!.dist.toLocaleString('ko-KR')}m 떨어져 있어요. 매장 ${near.s.radiusM}m 안에서 눌러 주세요.`,
      );
    }
    const now = new Date();
    const p = await this.prisma.punch.create({
      data: {
        staffId: me.id,
        storeId: hit.s.id,
        day: kstDay(now),
        inAt: now,
        inLat: d.lat,
        inLng: d.lng,
        inDist: hit.r!.dist,
        inAcc: hit.r!.acc,
      },
    });
    return {
      id: p.id,
      storeId: p.storeId,
      storeName: brandShort(hit.s.name),
      at: p.inAt,
      dist: hit.r!.dist,
    };
  }

  private safeCheck(
    s: Site,
    d: PunchDto,
  ): { r?: ReturnType<StaffService['check']>; err?: Error } {
    try {
      return { r: this.check(s, d) };
    } catch (e) {
      return { err: e as Error };
    }
  }

  async punchOut(me: StaffUser, d: PunchDto) {
    const open = await this.prisma.punch.findFirst({
      where: { staffId: me.id, outAt: null },
      orderBy: { inAt: 'desc' },
    });
    if (!open)
      throw new BadRequestException(
        '출근 기록이 없어요. 출근부터 눌러 주세요.',
      );
    const st = await this.prisma.store.findUniqueOrThrow({
      where: { id: open.storeId },
      include: { attendSite: true },
    });
    const site = siteOf(st);
    const r = this.check(site, d);
    if (!r.ok)
      throw new BadRequestException(
        `${brandShort(site.name)}에서 ${r.dist.toLocaleString('ko-KR')}m 떨어져 있어요. 매장 ${site.radiusM}m 안에서 눌러 주세요.`,
      );
    const now = new Date();
    const p = await this.prisma.punch.update({
      where: { id: open.id },
      data: {
        outAt: now,
        outLat: d.lat,
        outLng: d.lng,
        outDist: r.dist,
        outAcc: r.acc,
      },
    });
    return { id: p.id, at: now, minutes: workMin(p) };
  }

  /* ---------- 내 기록 · 예상 급여 ---------- */

  async history(me: StaffUser, month: string) {
    const s = await this.prisma.staff.findUniqueOrThrow({
      where: { id: me.id },
    });
    const { from, to } = payRange(month);
    const punches = await this.prisma.punch.findMany({
      where: { staffId: me.id, day: { gte: from, lte: to } },
      orderBy: { inAt: 'asc' },
    });
    const stores = await this.prisma.store.findMany({
      where: {
        id: {
          in: [...new Set([...punches.map((p) => p.storeId), ...me.storeIds])],
        },
      },
      include: { attendSite: true },
    });
    const config = await payConfig(this.prisma);
    const today = kstDay(new Date());
    const pays = stores
      .map((st) => {
        const ps = punches.filter((p) => p.storeId === st.id);
        if (!ps.some((p) => p.day.startsWith(month))) return null;
        const line = computePay({
          month,
          punches: ps,
          wage: s.wage,
          tax: s.tax as TaxMode,
          fivePlus: st.attendSite?.fivePlus ?? false,
          today,
          config,
        });
        return { storeId: st.id, storeName: brandShort(st.name), ...line };
      })
      .filter((x) => !!x);
    const names = new Map(stores.map((st) => [st.id, brandShort(st.name)]));
    return {
      month,
      wage: s.wage,
      tax: s.tax,
      rows: punches
        .filter((p) => p.day.startsWith(month))
        .reverse()
        .map((p) => ({
          id: p.id,
          day: p.day,
          storeName: names.get(p.storeId) ?? '',
          inAt: p.inAt,
          outAt: p.outAt,
          minutes: workMin(p),
          edited: !!p.editedAt || p.source === 'hq',
        })),
      pays,
    };
  }

  async request(me: StaffUser, day: string, text: string, storeId?: string) {
    const sid =
      storeId && me.storeIds.includes(storeId) ? storeId : me.storeIds[0];
    if (!sid) throw new BadRequestException('일하는 매장이 없어요.');
    const open = await this.prisma.punchRequest.count({
      where: { staffId: me.id, status: 'open' },
    });
    if (open >= 10)
      throw new BadRequestException(
        '처리 안 된 요청이 많아요. 본사가 확인할 때까지 기다려 주세요.',
      );
    await this.prisma.punchRequest.create({
      data: { staffId: me.id, storeId: sid, day, text: text.trim() },
    });
    const st = await this.prisma.store.findUnique({ where: { id: sid } });
    await this.notifications.notifyHqAdmins({
      kind: 'attend.request',
      title: `${brandShort(st?.name ?? '')} ${me.name} 출퇴근 기록 요청`,
      body: `${day} · ${text.trim().slice(0, 80)}`,
      link: '/attend?tab=log',
    });
  }

  async myRequests(me: StaffUser) {
    return this.prisma.punchRequest.findMany({
      where: { staffId: me.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        day: true,
        text: true,
        status: true,
        createdAt: true,
      },
    });
  }
}
