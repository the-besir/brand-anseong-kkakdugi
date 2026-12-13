import { notFound } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';
import { Card, Empty } from '@the-besir/ui';

const DESC: Record<Exclude<OwnerTabKey, 'home'>, string> = {
  order: '품목 선택 → 수량 → 제출. 오후 3시 전까지 수정·취소할 수 있어요.',
  sales: '내 매장 일매출 · 월매출 · 채널 비중',
  news: '공지 확인 · 동의, 계약서 서명',
  more: '정산 내역 · 점검 결과 · 요청 보내기 · 계정 연결 동의',
};

export default async function OwnerTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!(tab in OWNER_TABS) || tab === 'home') notFound();
  const k = tab as Exclude<OwnerTabKey, 'home'>;
  return (
    <Card title={OWNER_TABS[k]}>
      <Empty>{DESC[k]}</Empty>
    </Card>
  );
}
