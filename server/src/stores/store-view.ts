import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';

/** 매장 메뉴 수정 권한이 없으면 가려 두는 칸: 점주 연락처 · 사업자 정보 */
export const OWNER_INFO_FIELDS = [
  'ownerName',
  'ownerPhone',
  'ownerEmail',
  'bizNo',
  'bizName',
  'bizOwner',
  'bizType',
  'bizItem',
  'bizAddress',
  'taxEmail',
] as const;

/** 점주 연락처 · 사업자 정보를 볼 수 있는지: 매장 메뉴 수정 권한 (대표 · 운영자는 전부 수정) */
export function canSeeOwnerInfo(u: Pick<AuthUser, 'access'>): boolean {
  return u.access.stores === 'WRITE';
}

/**
 * 매장 목록은 매출 · 마케팅 · 캘린더 등 다른 화면도 쓰므로, 매장 메뉴가 아니어도
 * 어느 메뉴든 보기 권한이 하나라도 있는 본사 계정에만 연다. 권한이 전부 없음이면 막는다.
 */
export function assertCanListStores(u: Pick<AuthUser, 'access'>) {
  if (!Object.values(u.access).some((a) => a !== 'NONE'))
    throw new ForbiddenException('권한이 없어요.');
}

/** 점주 연락처 · 사업자 정보를 비워서 돌려준다 */
export function maskOwnerInfo<T extends object>(s: T): T {
  const out = { ...s } as Record<string, unknown>;
  for (const k of OWNER_INFO_FIELDS) if (k in out) out[k] = null;
  return out as T;
}
