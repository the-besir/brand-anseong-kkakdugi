import type { Access } from '@prisma/client';
import { HQ_MENUS, isHqFull, isOperatorMenu } from '@the-besir/shared';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from './auth.types';

/** 계정 id 로 로그인 사용자(메뉴 권한 · 매장)를 만든다. 없거나 정지된 계정이면 null */
export async function loadAuthUser(
  prisma: PrismaService,
  id: string,
): Promise<AuthUser | null> {
  const u = await prisma.user.findUnique({
    where: { id },
    include: { permissions: true, stores: true },
  });
  if (!u || !u.active) return null;
  const full = isHqFull(u);
  const access: Record<string, Access> = {};
  for (const k of Object.keys(HQ_MENUS)) {
    access[k] = isOperatorMenu(k)
      ? u.kind === 'OPERATOR'
        ? 'WRITE'
        : 'NONE'
      : full
        ? 'WRITE'
        : (u.permissions.find((p) => p.menu === k)?.access ?? 'NONE');
  }
  return {
    id: u.id,
    kind: u.kind,
    name: u.name,
    hqRole: u.hqRole,
    full,
    canApprove: full || u.canApprove,
    access: u.kind === 'OWNER' ? {} : access,
    storeIds: u.stores.map((s) => s.storeId),
  };
}

export const ACCESS_RANK: Record<Access, number> = {
  NONE: 0,
  READ: 1,
  WRITE: 2,
};
