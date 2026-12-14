import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Access, Prisma } from '@prisma/client';
import { HQ_MENUS } from '@the-besir/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import {
  decryptField,
  decryptForView,
  encryptField,
  hashSecret,
  maskPhone,
  normalizePhone,
  phoneHash,
  randomPin,
  verifySecret,
} from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateHqUserDto,
  CreateOwnerDto,
  UpdateUserDto,
} from './users.dto';

const userInclude = {
  permissions: true,
  stores: {
    include: { store: { select: { id: true, code: true, name: true } } },
  },
} satisfies Prisma.UserInclude;

type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

/** 응답용: 비밀번호·PIN 해시는 빼고, 전화번호는 가린다 */
function view(u: UserRow) {
  return {
    id: u.id,
    kind: u.kind,
    name: u.name,
    email: u.email,
    phone: maskPhone(decryptForView(u.phone)),
    hqRole: u.hqRole,
    canApprove: u.canApprove,
    active: u.active,
    hasPin: !!u.pinHash,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    permissions: Object.fromEntries(
      u.permissions.map((p) => [p.menu, p.access]),
    ),
    stores: u.stores.map((s) => s.store),
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(kind?: 'HQ' | 'OWNER' | 'OPERATOR') {
    const rows = await this.prisma.user.findMany({
      where: kind ? { kind } : {},
      include: userInclude,
      orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(view);
  }

  async createHq(actor: AuthUser, d: CreateHqUserDto) {
    const email = d.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('이미 쓰고 있는 이메일이에요.');
    }
    const u = await this.prisma.user.create({
      data: {
        kind: 'HQ',
        name: d.name.trim(),
        email,
        password: await hashSecret(d.password),
        hqRole: d.hqRole,
        canApprove: d.canApprove ?? d.hqRole === 'ADMIN',
      },
      include: userInclude,
    });
    await this.audit.log({
      actor,
      action: 'user.create',
      target: 'User',
      targetId: u.id,
      diff: { kind: 'HQ', email, hqRole: d.hqRole },
    });
    return view(u);
  }

  async createOwner(actor: AuthUser, d: CreateOwnerDto) {
    await this.assertStores(d.storeIds);
    const phoneData = d.phone ? await this.phoneData(d.phone) : {};
    const u = await this.prisma.user.create({
      data: {
        kind: 'OWNER',
        name: d.name.trim(),
        ...phoneData,
        stores: { create: d.storeIds.map((storeId) => ({ storeId })) },
      },
      include: userInclude,
    });
    await this.audit.log({
      actor,
      action: 'user.create',
      target: 'User',
      targetId: u.id,
      diff: { kind: 'OWNER', storeIds: d.storeIds },
    });
    return view(u);
  }

  async update(actor: AuthUser, id: string, d: UpdateUserDto) {
    const u = await this.get(id);
    this.assertCanManage(actor, u);
    if (id === actor.id && (d.active === false || d.hqRole === 'STAFF')) {
      throw new BadRequestException(
        '내 계정을 끄거나 내 역할을 낮출 수는 없어요.',
      );
    }
    if (u.kind === 'OWNER' && (d.hqRole || d.canApprove !== undefined)) {
      throw new BadRequestException('점주 계정에는 본사 역할을 줄 수 없어요.');
    }
    const phoneData = d.phone ? await this.phoneData(d.phone, id) : {};
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        name: d.name?.trim(),
        hqRole: d.hqRole,
        canApprove: d.canApprove,
        active: d.active,
        ...phoneData,
      },
      include: userInclude,
    });
    if (d.active === false) await this.revokeSessions(id);
    await this.audit.log({
      actor,
      action: 'user.update',
      target: 'User',
      targetId: id,
      diff: { ...d, phone: d.phone ? '(변경)' : undefined },
    });
    return view(updated);
  }

  async setPermissions(
    actor: AuthUser,
    id: string,
    perms: Record<string, Access>,
  ) {
    const u = await this.get(id);
    if (u.kind !== 'HQ')
      throw new BadRequestException('본사 계정만 메뉴 권한이 있어요.');
    const valid = Object.entries(perms).filter(
      ([menu, access]) =>
        menu in HQ_MENUS && ['NONE', 'READ', 'WRITE'].includes(access),
    );
    await this.prisma.$transaction([
      this.prisma.menuPermission.deleteMany({ where: { userId: id } }),
      this.prisma.menuPermission.createMany({
        data: valid
          .filter(([, a]) => a !== 'NONE')
          .map(([menu, access]) => ({ userId: id, menu, access })),
      }),
    ]);
    await this.audit.log({
      actor,
      action: 'user.permissions',
      target: 'User',
      targetId: id,
      diff: Object.fromEntries(valid),
    });
    return view(await this.get(id));
  }

  async setStores(actor: AuthUser, id: string, storeIds: string[]) {
    const u = await this.get(id);
    if (u.kind !== 'OWNER')
      throw new BadRequestException('점주 계정만 매장을 연결해요.');
    await this.assertStores(storeIds);
    await this.prisma.$transaction([
      this.prisma.storeMember.deleteMany({ where: { userId: id } }),
      this.prisma.storeMember.createMany({
        data: storeIds.map((storeId) => ({ userId: id, storeId })),
      }),
    ]);
    await this.audit.log({
      actor,
      action: 'user.stores',
      target: 'User',
      targetId: id,
      diff: { storeIds },
    });
    return view(await this.get(id));
  }

  async resetPassword(actor: AuthUser, id: string, password: string) {
    const u = await this.get(id);
    this.assertCanManage(actor, u);
    if (u.kind === 'OWNER')
      throw new BadRequestException('점주는 PIN으로 로그인해요.');
    await this.prisma.user.update({
      where: { id },
      data: { password: await hashSecret(password) },
    });
    await this.revokeSessions(id);
    await this.audit.log({
      actor,
      action: 'user.password-reset',
      target: 'User',
      targetId: id,
    });
  }

  /**
   * 점주 PIN 을 새로 만든다. 응답으로 한 번만 보여 주고 서버에는 해시만 남는다.
   * 같은 매장의 다른 점주와 PIN 이 겹치지 않게 한다.
   */
  async issuePin(actor: AuthUser, id: string) {
    const u = await this.get(id);
    if (u.kind !== 'OWNER')
      throw new BadRequestException('점주 계정만 PIN이 있어요.');
    const others = await this.prisma.user.findMany({
      where: {
        id: { not: id },
        kind: 'OWNER',
        pinHash: { not: null },
        stores: { some: { storeId: { in: u.stores.map((s) => s.storeId) } } },
      },
      select: { pinHash: true },
    });
    let pin = randomPin();
    for (let i = 0; i < 20; i++) {
      const clash = await Promise.all(
        others.map((o) => verifySecret(pin, o.pinHash)),
      );
      if (!clash.some(Boolean)) break;
      pin = randomPin();
    }
    await this.prisma.user.update({
      where: { id },
      data: { pinHash: await hashSecret(pin) },
    });
    await this.revokeSessions(id);
    await this.audit.log({
      actor,
      action: 'user.pin-issue',
      target: 'User',
      targetId: id,
    });
    return { pin };
  }

  async pinRequests() {
    const rows = await this.prisma.pinRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const stores = await this.prisma.store.findMany({
      where: { id: { in: rows.map((r) => r.storeId) } },
      select: { id: true, name: true },
    });
    return rows.map((r) => ({
      id: r.id,
      store: stores.find((s) => s.id === r.storeId) ?? null,
      name: r.name,
      phone: decryptForView(r.phone),
      status: r.status,
      handledAt: r.handledAt,
      createdAt: r.createdAt,
    }));
  }

  async setPinRequestStatus(actor: AuthUser, id: string, status: string) {
    await this.prisma.pinRequest.update({
      where: { id },
      data: { status, handledBy: actor.id, handledAt: new Date() },
    });
    await this.audit.log({
      actor,
      action: 'pin-request.status',
      target: 'PinRequest',
      targetId: id,
      diff: { status },
    });
  }

  /**
   * PIN 요청 한 번에 처리: 요청한 번호의 점주 계정이 있으면 그 매장을 붙이고, 없으면 만든 뒤
   * PIN 을 발급하고 요청을 처리 완료로 바꾼다. PIN 은 이 응답에서 한 번만 보인다.
   */
  async issueFromRequest(actor: AuthUser, id: string) {
    const r = await this.prisma.pinRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('요청을 찾을 수 없어요.');
    const digits = decryptField(r.phone);
    if (!digits)
      throw new BadRequestException('요청의 휴대폰 번호를 읽지 못했어요.');
    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: r.storeId },
      select: { name: true },
    });

    let user = await this.prisma.user.findUnique({
      where: { phoneHash: phoneHash(digits) },
      include: { stores: true },
    });
    const created = !user;
    if (user && user.kind !== 'OWNER')
      throw new ConflictException(
        '이 번호는 본사 계정에 등록돼 있어요. 점주 계정 탭에서 직접 만들어 주세요.',
      );
    if (!user) {
      const u = await this.createOwner(actor, {
        name: r.name,
        phone: digits,
        storeIds: [r.storeId],
      });
      user = await this.prisma.user.findUniqueOrThrow({
        where: { id: u.id },
        include: { stores: true },
      });
    } else if (!user.stores.some((s) => s.storeId === r.storeId)) {
      await this.prisma.storeMember.create({
        data: { userId: user.id, storeId: r.storeId },
      });
    }

    const { pin } = await this.issuePin(actor, user.id);
    await this.setPinRequestStatus(actor, id, 'done');
    return { pin, name: user.name, storeName: store.name, created };
  }

  private async get(id: string) {
    const u = await this.prisma.user.findUnique({
      where: { id },
      include: userInclude,
    });
    if (!u) throw new NotFoundException('계정을 찾을 수 없어요.');
    return u;
  }

  /** 운영자 계정은 운영자만 바꾼다 */
  private assertCanManage(actor: AuthUser, target: { kind: string }) {
    if (target.kind === 'OPERATOR' && actor.kind !== 'OPERATOR') {
      throw new ForbiddenException('운영자 계정은 바꿀 수 없어요.');
    }
  }

  private async assertStores(storeIds: string[]) {
    if (!storeIds.length)
      throw new BadRequestException('매장을 하나 이상 골라 주세요.');
    const n = await this.prisma.store.count({
      where: { id: { in: storeIds } },
    });
    if (n !== storeIds.length)
      throw new BadRequestException('없는 매장이 있어요.');
  }

  private async phoneData(raw: string, exceptUserId?: string) {
    const digits = normalizePhone(raw);
    if (!/^01\d{8,9}$/.test(digits))
      throw new BadRequestException('휴대폰 번호를 확인해 주세요.');
    const hash = phoneHash(digits);
    const dup = await this.prisma.user.findUnique({
      where: { phoneHash: hash },
    });
    if (dup && dup.id !== exceptUserId)
      throw new ConflictException('이미 등록된 휴대폰 번호예요.');
    return { phone: encryptField(digits), phoneHash: hash };
  }

  private async revokeSessions(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
