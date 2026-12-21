'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMe } from '@the-besir/web/client';
import { canSeeMenu, firstMenu, menuHref } from '@/lib/menus';
import { Card, Empty, SkPage } from '@the-besir/ui';
import { ExportModal } from './sales/export';
import { useSkin } from '@/design/skin';
import { useKkData } from './_dash/data';
import { DashBase, DashExtra, DashTopM, LiveCard } from './_dash/dashboard';
import { DashN } from './_dash/v2/dash-n';

/**
 * 브랜드 대시보드: 기존 본사앱 홈과 같은 구성
 * (첫 화면 dashTopM → 오늘 실시간 liveCard → 요약 · 추이 · 발주 · 매장별 viewDashBase → 인사이트 dashExtra)
 * 2차 시안(skin=n)은 _dash/v2/dash-n.tsx: 오늘 처리할 일 → 매출 흐름 → 매장 판 순서로 다시 짠 화면
 */
export default function DashboardPage() {
  const skin = useSkin();
  const { me } = useMe();
  const router = useRouter();
  // 대시보드 권한이 없는 계정(앱 심사 계정 등)은 대시보드 API 를 부르지 않고, 처음 보이는 메뉴로 보낸다
  const noDash = !!me && !canSeeMenu(me.access, 'dash');
  const first = noDash ? firstMenu(me.access) : null;
  useEffect(() => {
    if (first) router.replace(menuHref(first));
  }, [first, router]);

  if (!me) return <SkPage kind="dash" />;
  if (noDash) return <Card><Empty>{first ? '이동하는 중…' : '볼 수 있는 메뉴가 없어요. 대표에게 권한을 요청해 주세요.'}</Empty></Card>;
  return skin === 'n' ? <DashN /> : <DashboardLegacy />;
}

function DashboardLegacy() {
  const k = useKkData();
  const [xls, setXls] = useState(false);

  if (k.error) return <Card><Empty>{k.error}</Empty></Card>;
  if (k.loading) return <SkPage kind="dash" />;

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
