'use client';

import { useCallback, useEffect, useState } from 'react';
import { SkKpis, SkTable, SkWrap, toast, ChipBar } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import type { Area, AreaStore } from './area-geo';
import { AreaMap } from './area-map';
import { AreaManage } from './area-manage';
import { useSkin } from '@/design/skin';
import { AreaN } from './v2/area-n';

/** 상권 분석: 2차 시안(skin=n)은 v2 폴더, 그 밖에는 기존 화면 */
export default function AreaPage() {
  const skin = useSkin();
  return skin === 'n' ? <AreaN /> : <AreaLegacy />;
}

/** 기존 화면: 본사앱 viewArea (지도 · 상권 그리기) + viewAreaManage (저장한 상권 관리) */
function AreaLegacy() {
  const [tab, setTab] = useState<'map' | 'manage'>('map');
  const [stores, setStores] = useState<AreaStore[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [ready, setReady] = useState(false); // 저장한 상권 첫 불러오기가 끝났는지 (실패해도 끝)
  // 상권 그리기를 바로 시작하라는 요청 (관리 탭의 "+ 새 상권 그리기")
  const [drawReq, setDrawReq] = useState(0);
  // 관리 탭에서 "지도에서 보기"를 누른 상권
  const [showId, setShowId] = useState<string | null>(null);

  const loadAreas = useCallback(() => {
    api<Area[]>('areas')
      .then(setAreas)
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    api<AreaStore[]>('stores')
      .then((r) => setStores(r.filter((s) => s.type !== 'PARTNER')))
      .catch((e: Error) => toast(e.message));
    loadAreas();
  }, [loadAreas]);

  const upsert = (a: Area) => setAreas((L) => [a, ...L.filter((x) => x.id !== a.id)]);
  const drop = (id: string) => setAreas((L) => L.filter((x) => x.id !== id));

  return (
    <>
      <div className="row wrap" style={{ gap: 10, marginBottom: 14 }}>
        <ChipBar
          label="상권"
          items={[
            ['map', '🗺 지도 · 상권 그리기'],
            ['manage', <>📁 저장한 상권 관리 <span className="cs-cn" style={{ marginLeft: 4 }}>{areas.length}</span></>],
          ] as const}
          value={tab}
          onChange={setTab}
        />
      </div>
      {tab === 'manage' && !ready ? (
        // 저장한 상권을 받기 전: 요약 칸 + 상권 표 모양
        <SkWrap className="sk-page">
          <SkKpis n={4} />
          <SkTable rows={6} cols={5} />
        </SkWrap>
      ) : tab === 'manage' ? (
        <AreaManage
          areas={areas}
          stores={stores}
          onUpsert={upsert}
          onDrop={drop}
          onReload={loadAreas}
          onDraw={() => {
            setTab('map');
            setDrawReq((n) => n + 1);
          }}
          onShow={(id) => {
            setShowId(id);
            setTab('map');
          }}
        />
      ) : (
        <AreaMap
          stores={stores}
          areas={areas}
          showId={showId}
          drawReq={drawReq}
          onUpsert={upsert}
          onManage={() => setTab('manage')}
        />
      )}
    </>
  );
}
