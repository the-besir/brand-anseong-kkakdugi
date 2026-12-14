import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import {
  encryptField,
  hashSecret,
  normalizePhone,
  randomToken,
  sha256,
  verifySecret,
} from '../common/crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { byStoreCode } from '../common/sort';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser, JwtPayload } from './auth.types';
import { ThrottleService } from './throttle.service';

const REFRESH_DAYS = 30;

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly throttle: ThrottleService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** 본사·운영자: 이메일 + 비밀번호 */
  async loginWithPassword(
    email: string,
    password: string,
    ip?: string,
    device?: string,
  ) {
    const key = `pw:${email.toLowerCase()}`;
    await this.throttle.assertOpen(key);
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    const ok =
      !!user &&
      user.active &&
      user.kind !== 'OWNER' &&
      (await verifySecret(password, user.password));
    if (!ok) {
      await this.throttle.fail(key);
      throw new UnauthorizedException('이메일 또는 비밀번호가 맞지 않아요.');
    }
    await this.throttle.reset(key);
    return this.issue(user, ip, device, 'auth.login');
  }

  /** 점주: 아이디 + 비밀번호 (본사가 만들어 준 계정) */
  async loginOwner(
    username: string,
    password: string,
    ip?: string,
    device?: string,
  ) {
    const id = username.trim().toLowerCase();
    const key = `owner:${id}`;
    await this.throttle.assertOpen(key);
    const user = await this.prisma.user.findUnique({
      where: { username: id },
    });
    const ok =
      !!user &&
      user.active &&
      user.kind === 'OWNER' &&
      (await verifySecret(password, user.password));
    if (!ok) {
      await this.throttle.fail(key);
      throw new UnauthorizedException('아이디 또는 비밀번호가 맞지 않아요.');
    }
    await this.throttle.reset(key);
    return this.issue(user, ip, device, 'auth.owner-login');
  }

  /** 갱신 토큰은 한 번만 쓴다. 이미 쓴 토큰이 다시 오면 도난으로 보고 그 사용자의 모든 로그인을 끊는다 */
  async refresh(
    refreshToken: string,
    ip?: string,
    device?: string,
  ): Promise<Tokens> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!row) throw new UnauthorizedException('다시 로그인해 주세요.');
    if (row.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: row.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log({
        actor: { id: row.userId, kind: row.user.kind },
        action: 'auth.refresh-reuse',
        ip,
      });
      throw new UnauthorizedException('다시 로그인해 주세요.');
    }
    if (row.expiresAt < new Date() || !row.user.active) {
      throw new UnauthorizedException('다시 로그인해 주세요.');
    }
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date() },
    });
    return this.tokensFor(row.user, device ?? row.device ?? undefined);
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(user: AuthUser, current: string, next: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    if (!(await verifySecret(current, u.password))) {
      throw new BadRequestException('지금 비밀번호가 맞지 않아요.');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { password: await hashSecret(next) },
    });
    await this.audit.log({
      actor: user,
      action: 'auth.password-change',
      target: 'User',
      targetId: user.id,
    });
  }

  /** 로그인 화면 계정 요청의 매장 목록 (운영·오픈 준비 중인 브랜드 매장만, 이름만. 거래처는 뺀다) */
  async loginStores() {
    const rows = await this.prisma.store.findMany({
      where: {
        status: { in: ['OPEN', 'PREPARING'] },
        type: { not: 'PARTNER' },
      },
      select: { id: true, code: true, name: true },
    });
    return rows.sort(byStoreCode).map(({ id, name }) => ({ id, name }));
  }

  /** 계정이 없거나 비밀번호를 잊은 점주가 로그인 화면에서 남기는 요청. 매장당 열린 요청은 3개까지 */
  async requestAccount(storeId: string, name: string, phone: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
    });
    if (!store) throw new BadRequestException('매장을 골라 주세요.');
    const digits = normalizePhone(phone);
    if (!/^01\d{8,9}$/.test(digits)) {
      throw new BadRequestException('휴대폰 번호를 확인해 주세요.');
    }
    const open = await this.prisma.accountRequest.count({
      where: { storeId, status: 'open' },
    });
    if (open >= 3) {
      throw new BadRequestException(
        '이미 요청이 접수돼 있어요. 본사에서 연락드릴게요.',
      );
    }
    await this.prisma.accountRequest.create({
      data: { storeId, name: name.trim(), phone: encryptField(digits) },
    });
    await this.notifications.notifyHqAdmins({
      kind: 'account.request',
      title: `${store.name} 점주 계정 요청`,
      body: `${name.trim()} 점주님이 계정(아이디 · 비밀번호)을 요청했어요.`,
      link: '/settings?tab=request',
    });
  }

  async me(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: {
        stores: {
          include: { store: { select: { id: true, code: true, name: true } } },
        },
      },
    });
    return {
      user: {
        id: u.id,
        kind: u.kind,
        name: u.name,
        email: u.email,
        username: u.username,
        hqRole: u.hqRole,
        canApprove: user.canApprove,
      },
      access: user.access,
      stores: u.stores.map((s) => s.store),
    };
  }

  private async issue(
    user: User,
    ip: string | undefined,
    device: string | undefined,
    action: string,
  ) {
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await this.audit.log({ actor: user, action, ip });
    return this.tokensFor(user, device);
  }

  private async tokensFor(user: User, device?: string): Promise<Tokens> {
    const payload: JwtPayload = { sub: user.id, kind: user.kind };
    const accessToken = await this.jwt.signAsync(payload);
    const refreshToken = randomToken();
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        device: device?.slice(0, 200),
        expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
      },
    });
    return { accessToken, refreshToken };
  }
}
