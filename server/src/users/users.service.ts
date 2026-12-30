import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Access, Prisma } from '@prisma/client';
import { HQ_MENUS, isOperatorMenu } from '@the-besir/shared';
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
  randomPassword,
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
    include: {
      store: { select: { id: true, code: true, name: true, status: true } },
    },
  },
} satisfies Prisma.UserInclude;

type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

/** 응답용: 비밀번호 해시는 빼고, 전화번호는 가린다 */
function view(u: UserRow) {
  return {
    id: u.id,
    kind: u.kind,
    name: u.name,
    email: u.email,
    username: u.username,
    phone: maskPhone(decryptForView(u.phone)),
    hqRole: u.hqRole,
    canApprove: u.canApprove,
    active: u.active,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    permissions: Object.fromEntries(
      u.permissions.map((p) => [p.menu, p.access]),
    ),
    stores: u.stores.map(({ store: { status: _status, ...s } }) => s),
  };
}

/** 폐업 매장만 가진 점주 (계정 목록에서 뺀다. 매장 메뉴에서 다룬다) */
const onlyClosed = (u: UserRow) =>
  u.kind === 'OWNER' &&
  u.stores.length > 0 &&
  u.stores.every((s) => s.store.status === 'CLOSED');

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
    return rows.filter((u) => !onlyClosed(u)).map(view);
  }

  async createHq(actor: AuthUser, d: CreateHqUserDto) {
    const email = d.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('이미 쓰고 있는 이메일이에요.');
    }
    const op = d.hqRole === 'OPERATOR';
    if (op && actor.kind !== 'OPERATOR')
      throw new ForbiddenException('관리자 계정은 관리자만 만들 수 있어요.');
    const u = await this.prisma.user.create({
      data: {
        kind: op ? 'OPERATOR' : 'HQ',
        name: d.name.trim(),
        email,
        password: await hashSecret(d.password),
        hqRole: op ? null : (d.hqRole as 'ADMIN' | 'STAFF'),
        canApprove: op || (d.canApprove ?? d.hqRole === 'ADMIN'),
      },
      include: userInclude,
    });
    await this.audit.log({
      actor,
      action: 'user.create',
      target: 'User',
      targetId: u.id,
      diff: { kind: op ? 'OPERATOR' : 'HQ', email, hqRole: d.hqRole },
    });
    return view(u);
  }

  async createOwner(actor: AuthUser, d: CreateOwnerDto) {
    await this.assertStores(d.storeIds);
    await this.assertUsernameFree(d.username);
    const phoneData = d.phone ? await this.phoneData(d.phone) : {};
    const u = await this.prisma.user.create({
      data: {
        kind: 'OWNER',
        name: d.name.trim(),
        username: d.username,
        password: await hashSecret(d.password),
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
      diff: { kind: 'OWNER', username: d.username, storeIds: d.storeIds },
    });
    return view(u);
  }

  async update(actor: AuthUser, id: string, d: UpdateUserDto) {
    const u = await this.get(id);
    this.assertCanManage(actor, u);
    const cur = u.kind === 'OPERATOR' ? 'OPERATOR' : u.hqRole;
    const roleChange = !!d.hqRole && d.hqRole !== cur;
    if (id === actor.id && (d.active === false || roleChange)) {
      throw new BadRequestException(
        '내 계정을 끄거나 내 역할을 낮출 수는 없어요.',
      );
    }
    if (u.kind === 'OWNER' && (d.hqRole || d.canApprove !== undefined)) {
      throw new BadRequestException('점주 계정에는 본사 역할을 줄 수 없어요.');
    }
    // 관리자(OPERATOR)로 올리거나 관리자를 대표 · 직원으로 바꾸는 건 관리자만
    if (
      roleChange &&
      (d.hqRole === 'OPERATOR' || cur === 'OPERATOR') &&
      actor.kind !== 'OPERATOR'
    )
      throw new ForbiddenException('관리자 역할은 관리자만 바꿀 수 있어요.');
    const roleData = !roleChange
      ? {}
      : d.hqRole === 'OPERATOR'
        ? { kind: 'OPERATOR' as const, hqRole: null, canApprove: true }
        : { kind: 'HQ' as const, hqRole: d.hqRole as 'ADMIN' | 'STAFF' };
    if (d.username && d.username !== u.username) {
      if (u.kind !== 'OWNER')
        throw new BadRequestException('아이디는 점주 계정에만 있어요.');
      await this.assertUsernameFree(d.username);
    }
    const phoneData = d.phone ? await this.phoneData(d.phone, id) : {};
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        name: d.name?.trim(),
        canApprove: d.canApprove,
        ...roleData,
        active: d.active,
        username: d.username,
        ...phoneData,
      },
      include: userInclude,
    });
    // 아이디가 바뀌면 점주가 새 아이디로 다시 들어오게 한다
    if (d.active === false || (d.username && d.username !== u.username))
      await this.revokeSessions(id);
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
        menu in HQ_MENUS &&
        !isOperatorMenu(menu) &&
        ['NONE', 'READ', 'WRITE'].includes(access),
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

  async accountRequests() {
    const rows = await this.prisma.accountRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const stores = await this.prisma.store.findMany({
      where: { id: { in: rows.map((r) => r.storeId) } },
      select: { id: true, name: true, status: true },
    });
    // 폐업 매장에서 온 계정 요청은 뺀다
    const closed = new Set(
      stores.filter((s) => s.status === 'CLOSED').map((s) => s.id),
    );
    return rows
      .filter((r) => !closed.has(r.storeId))
      .map((r) => ({
        id: r.id,
        store: stores.find((s) => s.id === r.storeId) ?? null,
        name: r.name,
        phone: decryptForView(r.phone),
        status: r.status,
        handledAt: r.handledAt,
        createdAt: r.createdAt,
      }));
  }

  async setAccountRequestStatus(actor: AuthUser, id: string, status: string) {
    await this.prisma.accountRequest.update({
      where: { id },
      data: { status, handledBy: actor.id, handledAt: new Date() },
    });
    await this.audit.log({
      actor,
      action: 'account-request.status',
      target: 'AccountRequest',
      targetId: id,
      diff: { status },
    });
  }

  /**
   * 계정 요청 한 번에 처리: 요청한 번호의 점주 계정이 있으면 그 매장을 붙이고 비밀번호를 새로 만들고,
   * 없으면 받은 아이디로 계정을 만든 뒤 요청을 처리 완료로 바꾼다. 임시 비밀번호는 이 응답에서 한 번만 보인다.
   */
  async issueFromRequest(actor: AuthUser, id: string, username?: string) {
    const r = await this.prisma.accountRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('요청을 찾을 수 없어요.');
    const digits = decryptField(r.phone);
    if (!digits)
      throw new BadRequestException('요청의 휴대폰 번호를 읽지 못했어요.');
    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: r.storeId },
      select: { name: true },
    });

    const password = randomPassword();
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
      if (!username)
        throw new BadRequestException('새 점주 계정의 아이디를 넣어 주세요.');
      const u = await this.createOwner(actor, {
        name: r.name,
        username,
        password,
        phone: digits,
        storeIds: [r.storeId],
      });
      user = await this.prisma.user.findUniqueOrThrow({
        where: { id: u.id },
        include: { stores: true },
      });
    } else {
      // 아이디가 아직 없는 기존 점주(PIN 시절 계정)는 받은 아이디를 붙인다
      if (!user.username) {
        if (!username)
          throw new BadRequestException(
            '이 점주는 아직 아이디가 없어요. 아이디를 넣어 주세요.',
          );
        await this.update(actor, user.id, { username });
      }
      if (!user.stores.some((s) => s.storeId === r.storeId)) {
        await this.prisma.storeMember.create({
          data: { userId: user.id, storeId: r.storeId },
        });
      }
      await this.resetPassword(actor, user.id, password);
    }

    await this.setAccountRequestStatus(actor, id, 'done');
    return {
      username: user.username ?? username!,
      password,
      name: user.name,
      storeName: store.name,
      created,
    };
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
      throw new ForbiddenException('관리자 계정은 바꿀 수 없어요.');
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

  private async assertUsernameFree(username: string) {
    if (await this.prisma.user.findUnique({ where: { username } }))
      throw new ConflictException('이미 쓰고 있는 아이디예요.');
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
    const now = new Date();
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    // 막 갱신돼 유예 중인 토큰(auth.service ROTATE_GRACE_MS)도 다시 못 쓰게 만료를 당긴다
    await this.prisma.refreshToken.updateMany({
      where: { userId, expiresAt: { gt: now } },
      data: { expiresAt: now },
    });
  }
}
