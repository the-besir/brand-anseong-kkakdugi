import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Access } from '@prisma/client';
import { HQ_MENUS } from '@the-besir/shared';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { RULE_KEY, type Rule } from './auth.decorators';
import type { AuthUser, JwtPayload } from './auth.types';

const RANK: Record<Access, number> = { NONE: 0, READ: 1, WRITE: 2 };

/** 전역 가드. 컨트롤러별 규칙은 auth.decorators.ts 참고. 실행기(/agent)는 따로 토큰을 쓴다. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (
      req.path.startsWith('/agent/') ||
      req.path === '/' ||
      req.path === '/health'
    ) {
      return true;
    }
    const rule = this.reflector.getAllAndOverride<Rule | undefined>(RULE_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (rule?.type === 'public') return true;

    const user = await this.authenticate(req);
    req.user = user;
    if (!this.allowed(user, rule)) {
      throw new ForbiddenException('권한이 없어요.');
    }
    return true;
  }

  private async authenticate(req: Request): Promise<AuthUser> {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('로그인이 필요해요.');
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('로그인이 만료됐어요.');
    }
    const u = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { permissions: true, stores: true },
    });
    if (!u || !u.active)
      throw new UnauthorizedException('사용할 수 없는 계정이에요.');
    const full = u.kind === 'OPERATOR' || u.hqRole === 'ADMIN';
    const access: Record<string, Access> = {};
    for (const k of Object.keys(HQ_MENUS)) {
      access[k] = full
        ? 'WRITE'
        : (u.permissions.find((p) => p.menu === k)?.access ?? 'NONE');
    }
    return {
      id: u.id,
      kind: u.kind,
      name: u.name,
      hqRole: u.hqRole,
      canApprove: full || u.canApprove,
      access: u.kind === 'OWNER' ? {} : access,
      storeIds: u.stores.map((s) => s.storeId),
    };
  }

  private allowed(u: AuthUser, rule: Rule | undefined): boolean {
    const isOwner = u.kind === 'OWNER';
    const isAdmin = u.kind === 'OPERATOR' || u.hqRole === 'ADMIN';
    switch (rule?.type) {
      case 'any':
        return true;
      case 'owner':
        return isOwner;
      case 'admin':
        return isAdmin;
      case 'approver':
        return !isOwner && u.canApprove;
      case 'menu':
        return (
          !isOwner && RANK[u.access[rule.menu] ?? 'NONE'] >= RANK[rule.level]
        );
      default:
        return !isOwner;
    }
  }
}
