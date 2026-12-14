import { notFound } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';

/** 탭별 화면 자리. 내용은 기존 점주앱 기능을 그대로 옮긴다(docs/PLAN.md 5장). */
/** 발주(order) · 현황(status)은 각자 폴더에 실제 화면이 있다 */
const DESC: Partial<Record<OwnerTabKey, string>> = {
  settle: '월별 로열티 · 물류비 · 기타 청구와 입금 상태',
  notice: '본사 공지 · 필수품목 협의 · 동의서 서명',
  request: '본사에 요청 보내기',
};

export default async function OwnerTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!(tab in OWNER_TABS)) notFound();
  return <div className="card mut">{DESC[tab as OwnerTabKey] ?? ''}</div>;
}
