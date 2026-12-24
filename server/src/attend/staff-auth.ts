import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';

/**
 * 직원(알바) 로그인. 본사 · 점주 계정(User)과 따로다.
 * - 접근 토큰 { sub, typ: 'staff', v } 1시간, 갱신 토큰 { typ: 'staff-rt' } 180일
 * - v = Staff.tokenVersion. 비밀번호 초기화 · 퇴사 때 올려서 그 전 로그인을 모두 끊는다
 * - 본사 가드(AuthGuard)는 typ 이 있는 토큰을 받지 않는다. 직원 API 는 @Public() + StaffGuard
 */
export interface StaffUser {
  id: string;
  name: string;
  storeIds: string[];
}

export interface StaffJwt {
  sub: string;
  typ: 'staff' | 'staff-rt';
  v: number;
}

const ACCESS = '1h';
const REFRESH = '180d';

export async function staffTokens(
  jwt: JwtService,
  s: { id: string; tokenVersion: number },
) {
  const accessToken = await jwt.signAsync(
    { sub: s.id, typ: 'staff', v: s.tokenVersion } satisfies StaffJwt,
    { expiresIn: ACCESS },
  );
  const refreshToken = await jwt.signAsync(
    { sub: s.id, typ: 'staff-rt', v: s.tokenVersion } satisfies StaffJwt,
    {
      expiresIn: REFRESH,
    },
  );
  return { accessToken, refreshToken };
}

/** 토큰을 풀어 쓸 수 있는 직원이면 돌려준다 (typ · 버전 · 재직 확인) */
export async function verifyStaff(
  jwt: JwtService,
  prisma: PrismaService,
  token: string,
  typ: StaffJwt['typ'],
) {
  let p: StaffJwt;
  try {
    p = await jwt.verifyAsync<StaffJwt>(token);
  } catch {
    throw new UnauthorizedException('로그인이 만료됐어요.');
  }
  if (p.typ !== typ) throw new UnauthorizedException('다시 로그인해 주세요.');
  const s = await prisma.staff.findUnique({
    where: { id: p.sub },
    include: { stores: true },
  });
  if (!s || !s.active || s.tokenVersion !== p.v)
    throw new UnauthorizedException('다시 로그인해 주세요.');
  return s;
}

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx
      .switchToHttp()
      .getRequest<Request & { staff?: StaffUser }>();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('로그인이 필요해요.');
    const s = await verifyStaff(this.jwt, this.prisma, token, 'staff');
    req.staff = {
      id: s.id,
      name: s.name,
      storeIds: s.stores.map((x) => x.storeId),
    };
    return true;
  }
}

export const CurrentStaff = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): StaffUser =>
    ctx.switchToHttp().getRequest<{ staff: StaffUser }>().staff,
);
