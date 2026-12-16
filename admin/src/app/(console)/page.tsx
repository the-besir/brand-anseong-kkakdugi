'use client';

import { useState } from 'react';
import { Card, Empty } from '@the-besir/ui';
import { ExportModal } from './sales/export';
import { useKkData } from './_dash/data';
import { DashBase, DashExtra, DashTopM, LiveCard } from './_dash/dashboard';

/**
 * 브랜드 대시보드: 기존 본사앱 홈과 같은 구성
 * (첫 화면 dashTopM → 오늘 실시간 liveCard → 요약 · 추이 · 발주 · 매장별 viewDashBase → 인사이트 dashExtra)
 */
export default function DashboardPage() {
  const k = useKkData();
  const [xls, setXls] = useState(false);

  if (k.error) return <Card><Empty>{k.error}</Empty></Card>;
  if (k.loading) return <Card><Empty>불러오는 중…</Empty></Card>;

  return (
    <>
      <DashTopM k={k} />
      <LiveCard k={k} onReload={k.reload} />
      <DashBase k={k} />
      <DashExtra k={k} />
      <div className="row xlsrow" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
        <button className="btn sm" onClick={() => setXls(true)} title="실시간 · 일매출 · 월매출을 엑셀(.xlsx)로 받기">
          ⬇ 엑셀 다운로드
        </button>
      </div>
      {xls && <ExportModal def="dash" stores={k.stores} onClose={() => setXls(false)} />}
    </>
  );
}
