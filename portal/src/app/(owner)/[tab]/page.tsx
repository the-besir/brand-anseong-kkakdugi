import { notFound } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';

/** 탭별 화면 자리. 내용은 기존 점주앱 기능을 그대로 옮긴다(docs/PLAN.md 5장). */
/** 발주 · 현황 · 공지 · 요청은 각자 폴더에 실제 화면이 있다 */
const DESC: Partial<Record<OwnerTabKey, string>> = {
  settle: '월별 로열티 · 물류비 · 기타 청구와 입금 상태',
};

export default async function OwnerTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!(tab in OWNER_TABS)) notFound();
  return <div className="card mut">{DESC[tab as OwnerTabKey] ?? ''}</div>;
}
