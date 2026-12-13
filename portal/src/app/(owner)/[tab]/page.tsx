import { notFound } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';

/** 탭별 화면 자리. 내용은 기존 점주앱 기능을 그대로 옮긴다(docs/PLAN.md 5장). */
const DESC: Record<OwnerTabKey, string> = {
  order: '오후 3시까지 발주 · 취소. 우리 매장 자주 시키는 품목이 위에 나와요.',
  status: '발주 기록 · 일별 · 월별 합계 · 엑셀 받기',
  settle: '월별 로열티 · 물류비 · 기타 청구와 입금 상태',
  notice: '본사 공지 · 필수품목 협의 · 동의서 서명',
  request: '본사에 요청 보내기',
};

export default async function OwnerTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!(tab in OWNER_TABS)) notFound();
  return <div className="card mut">{DESC[tab as OwnerTabKey]}</div>;
}
