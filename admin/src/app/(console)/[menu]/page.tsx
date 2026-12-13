import { notFound } from 'next/navigation';
import { HQ_MENUS, type HqMenuKey } from '@the-besir/shared';
import { Card, Empty } from '@the-besir/ui';

/** 메뉴별 화면 자리. 단계마다 실제 화면으로 바꾼다(docs/PLAN.md 9장). */
export default async function MenuPage({ params }: { params: Promise<{ menu: string }> }) {
  const { menu } = await params;
  if (!(menu in HQ_MENUS) || menu === 'dash') notFound();
  const m = HQ_MENUS[menu as HqMenuKey];
  return (
    <Card title={m.title}>
      <Empty>{m.sub}</Empty>
    </Card>
  );
}
