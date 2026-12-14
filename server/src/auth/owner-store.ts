import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from './auth.types';

/** 점주가 볼 매장: 지정한 매장이 내 매장인지 확인, 없으면 첫 매장 */
export function ownerStore(actor: AuthUser, storeId?: string) {
  const id = storeId ?? actor.storeIds[0];
  if (!id || !actor.storeIds.includes(id))
    throw new ForbiddenException('연결된 매장이 없어요.');
  return id;
}
