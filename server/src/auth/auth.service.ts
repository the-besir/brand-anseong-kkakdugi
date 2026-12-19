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
/**
 * 화면은 페이지를 열 때 API 를 동시에 여러 번 부른다. 접근 토큰이 끝난 순간이면 같은 갱신 토큰이 잠깐 사이에 여러 번 온다.
 * 갱신으로 막 바뀐 토큰은 이 시간 동안은 도난이 아니라 동시 요청으로 보고 새 토큰을 준다.
 * 로그아웃 · 강제 종료로 끊긴 토큰은 expiresAt 까지 당겨 두므로 여기에 걸리지 않는다.
 */
const ROTATE_GRACE_MS = 60_000;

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

  /**
   * 갱신 토큰은 한 번만 쓴다. 이미 쓴 토큰이 다시 오면:
   * - 1분 안: 동시 요청 → 새 토큰
   * - 그 뒤 새로 준 토큰이 아직 한 번도 안 쓰였으면: 응답을 못 받은 것(중계 60초 초과 · 앱 전환 · 탭 닫음) → 그 새 토큰을 버리고 다시 준다
   * - 그 밖: 도난으로 보고 그 로그인 묶음(그 기기)만 끊는다. 다른 기기 로그인은 그대로
   */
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
    const now = new Date();
    const family = row.familyId ?? row.id;
    const dev = device ?? row.device ?? undefined;
    const inGrace = (revokedAt: Date) =>
      row.expiresAt > now &&
      now.getTime() - revokedAt.getTime() < ROTATE_GRACE_MS;

    if (row.revokedAt) {
      if (inGrace(row.revokedAt) && row.user.active) {
        return strip(await this.tokensFor(row.user, dev, family));
      }
      const recovered = await this.recoverLost(row, now, family, dev, ip);
      if (recovered) return recovered;
      await this.revokeFamily(family, now);
      await this.audit.log({
        actor: { id: row.userId, kind: row.user.kind },
        action: 'auth.refresh-reuse',
        ip,
      });
      throw new UnauthorizedException('다시 로그인해 주세요.');
    }
    if (row.expiresAt < now || !row.user.active) {
      throw new UnauthorizedException('다시 로그인해 주세요.');
    }
    const next = await this.tokensFor(row.user, dev, family);
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: now, replacedById: next.id },
    });
    return strip(next);
  }

  /** 헌 토큰 다음에 준 토큰이 아직 안 쓰였으면 응답을 못 받은 것으로 보고 새로 준다. 아니면 null */
  private async recoverLost(
    row: {
      id: string;
      userId: string;
      replacedById: string | null;
      expiresAt: Date;
      user: User;
    },
    now: Date,
    family: string,
    device: string | undefined,
    ip: string | undefined,
  ): Promise<Tokens | null> {
    // 로그아웃 · 강제 종료 · 도난 처리로 끊긴 토큰은 만료가 당겨져 있다
    if (!row.replacedById || row.expiresAt <= now || !row.user.active) {
      return null;
    }
    // 다음 토큰이 아직 안 쓰였을 때만, 한 요청만 이긴다(동시에 두 번 오면 진 쪽은 아래에서 유예로)
    const won = await this.prisma.refreshToken.updateMany({
      where: { id: row.replacedById, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now, expiresAt: now },
    });
    if (won.count === 1) {
      const next = await this.tokensFor(row.user, device, family);
      await this.prisma.refreshToken.update({
        where: { id: row.id },
        data: { revokedAt: now, replacedById: next.id },
      });
      await this.audit.log({
        actor: { id: row.userId, kind: row.user.kind },
        action: 'auth.refresh-recover',
        ip,
      });
      return strip(next);
    }
    // 같은 헌 토큰으로 막 되살린 요청이 있었으면(유예 시간 안) 이것도 동시 요청
    const again = await this.prisma.refreshToken.findUnique({
      where: { id: row.id },
    });
    if (
      again?.revokedAt &&
      again.expiresAt > now &&
      now.getTime() - again.revokedAt.getTime() < ROTATE_GRACE_MS
    ) {
      return strip(await this.tokensFor(row.user, device, family));
    }
    return null;
  }

  /** 그 로그인 묶음(기기 하나)의 토큰을 모두 끊는다. 유예 중인 토큰도 만료를 당겨 다시 못 쓰게 한다 */
  private async revokeFamily(family: string, now: Date) {
    const where = { OR: [{ familyId: family }, { id: family }] };
    await this.prisma.refreshToken.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: now },
    });
    await this.prisma.refreshToken.updateMany({
      where: { ...where, expiresAt: { gt: now } },
      data: { expiresAt: now },
    });
  }

  async logout(refreshToken: string) {
    const now = new Date();
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: now },
    });
    // 갱신 유예(ROTATE_GRACE_MS)로 되살아나지 않게 만료도 당긴다
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), expiresAt: { gt: now } },
      data: { expiresAt: now },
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
        full: !!user.full,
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
    return strip(await this.tokensFor(user, device));
  }

  /** familyId 가 없으면 새 로그인(새 묶음, 묶음 = 자기 id) */
  private async tokensFor(
    user: User,
    device?: string,
    familyId?: string,
  ): Promise<Tokens & { id: string }> {
    const payload: JwtPayload = { sub: user.id, kind: user.kind };
    const accessToken = await this.jwt.signAsync(payload);
    const refreshToken = randomToken();
    const row = await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refreshToken),
        device: device?.slice(0, 200),
        familyId,
        expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
      },
    });
    return { accessToken, refreshToken, id: row.id };
  }
}

const strip = ({ accessToken, refreshToken }: Tokens): Tokens => ({
  accessToken,
  refreshToken,
});
