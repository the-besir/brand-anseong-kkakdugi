import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { RULE_KEY, type Rule } from './auth.decorators';
import type { AuthUser, JwtPayload } from './auth.types';
import { ACCESS_RANK as RANK, loadAuthUser } from './load-user';

/** 전역 가드. 컨트롤러별 규칙은 auth.decorators.ts 참고. */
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
    // 직원(알바) 토큰은 본사 · 점주 API 를 열지 못한다 (src/attend/staff-auth.ts)
    if (payload.typ)
      throw new UnauthorizedException('사용할 수 없는 계정이에요.');
    const user = await loadAuthUser(this.prisma, payload.sub);
    if (!user) throw new UnauthorizedException('사용할 수 없는 계정이에요.');
    return user;
  }

  private allowed(u: AuthUser, rule: Rule | undefined): boolean {
    const isOwner = u.kind === 'OWNER';
    const isAdmin = !!u.full || u.kind === 'OPERATOR' || u.hqRole === 'ADMIN';
    switch (rule?.type) {
      case 'any':
        return true;
      case 'owner':
        return isOwner;
      case 'operator':
        return u.kind === 'OPERATOR';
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
