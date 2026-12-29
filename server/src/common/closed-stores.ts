import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * 폐업 매장은 매장 메뉴에서만 보인다. 다른 메뉴의 매장별 자료(매출 · 리뷰 · 점검 등)는 이 조건으로 뺀다.
 * 매출 · 리뷰처럼 매장 관계가 없는 표는 storeId 로 거른다
 */
export const NOT_CLOSED: Prisma.StoreWhereInput = { status: { not: 'CLOSED' } };

export async function closedStoreIds(prisma: Pick<PrismaClient, 'store'>) {
  const L = await prisma.store.findMany({
    where: { status: 'CLOSED' },
    select: { id: true },
  });
  return L.map((s) => s.id);
}

/** where 에 펼쳐 넣는다: { ...(await notClosedStoreId(prisma)) } */
export async function notClosedStoreId(prisma: Pick<PrismaClient, 'store'>) {
  const ids = await closedStoreIds(prisma);
  return ids.length ? { storeId: { notIn: ids } } : {};
}
