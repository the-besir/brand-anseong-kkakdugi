import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Access } from '@prisma/client';
import type { HqMenuKey } from '@the-besir/shared';
import type { AuthUser } from './auth.types';

/**
 * 접근 규칙 (기본: 본사·운영자만, 점주는 막힘)
 * - @Public()    로그인 없이
 * - @Menu(k, l)  본사 직원은 그 메뉴 권한이 l 이상이어야 함 (대표·운영자는 통과)
 * - @AdminOnly() 대표·운영자만 (계정·권한 관리처럼 권한을 바꾸는 일)
 * - @Approver()  승인 권한(canApprove)이 있거나 대표·운영자
 * - @OwnerOnly() 점주만
 * - @AnyUser()   본사·점주 모두
 */
export const RULE_KEY = 'auth:rule';
export type Rule =
  | { type: 'public' }
  | { type: 'menu'; menu: HqMenuKey; level: Access }
  | { type: 'admin' }
  | { type: 'approver' }
  | { type: 'owner' }
  | { type: 'any' };

export const Public = () => SetMetadata(RULE_KEY, { type: 'public' });
export const Menu = (menu: HqMenuKey, level: Access = 'READ') =>
  SetMetadata(RULE_KEY, { type: 'menu', menu, level });
export const AdminOnly = () => SetMetadata(RULE_KEY, { type: 'admin' });
export const Approver = () => SetMetadata(RULE_KEY, { type: 'approver' });
export const OwnerOnly = () => SetMetadata(RULE_KEY, { type: 'owner' });
export const AnyUser = () => SetMetadata(RULE_KEY, { type: 'any' });

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser =>
    ctx.switchToHttp().getRequest<{ user: AuthUser }>().user,
);
