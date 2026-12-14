'use client';

import { Card, Empty } from '@the-besir/ui';
import { useKkData } from './_dash/data';
import { DashBase, DashExtra, DashTopM, LiveCard } from './_dash/dashboard';

/**
 * 브랜드 대시보드: 기존 본사앱 홈과 같은 구성
 * (첫 화면 dashTopM → 오늘 실시간 liveCard → 요약 · 추이 · 발주 · 매장별 viewDashBase → 인사이트 dashExtra)
 */
export default function DashboardPage() {
  const k = useKkData();

  if (k.error) return <Card><Empty>{k.error}</Empty></Card>;
  if (k.loading) return <Card><Empty>불러오는 중…</Empty></Card>;

  return (
    <>
      <DashTopM k={k} />
      <LiveCard k={k} onReload={k.reload} />
      <DashBase k={k} />
      <DashExtra k={k} />
    </>
  );
}
