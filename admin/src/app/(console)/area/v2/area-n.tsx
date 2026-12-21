'use client';

import './area-n.css';
import { useCallback, useEffect, useState } from 'react';
import { TbTabs, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import type { Area, AreaStore } from '../area-geo';
import { MapN, type DrawReq, type ShowReq } from './map-n';
import { ManageN } from './manage-n';

/* =====================================================================
 * 상권 분석 2차 (skin=n)
 *  - 탭: 지도 · 상권 그리기(?tab=map) | 저장한 상권 관리(?tab=manage). 탭 이름은 옛 화면 그대로
 *  - 지도는 한 번 만들면 관리 탭으로 가도 지우지 않는다 (돌아왔을 때 보던 자리 그대로)
 *  - 데이터 · API 는 옛 화면(page.tsx)과 같다: stores · areas
 * ===================================================================== */

const TABS = [
  ['map', '지도 · 상권 그리기'],
  ['manage', '저장한 상권 관리'],
] as const;
type Tab = (typeof TABS)[number][0];

export function AreaN() {
  const raw = useUrlParam('tab');
  const tab: Tab = raw === 'manage' ? 'manage' : 'map';
  // 주소에 탭이 없으면 기본 탭을 적어 둔다 (주소를 먼저 읽고 나서만 쓴다)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t !== 'map' && t !== 'manage') setUrlParam('tab', 'map');
  }, []);
  const go = (k: Tab) => setUrlParam('tab', k);

  const [stores, setStores] = useState<AreaStore[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [ready, setReady] = useState(false);
  const [showReq, setShowReq] = useState<ShowReq | null>(null);
  const [drawReq, setDrawReq] = useState<DrawReq | null>(null);
  // 지도는 처음 지도 탭을 열 때 만든다
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (tab === 'map') setSeen(true);
  }, [tab]);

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
      <TbTabs label="상권 분석 보기" items={TABS} value={tab} onChange={go} />
      <div className={`tb-stack tb-area-n is-${tab}`}>
        {seen ? (
          <MapN
            active={tab === 'map'}
            stores={stores}
            areas={areas}
            ready={ready}
            showReq={showReq}
            drawReq={drawReq}
            onUpsert={upsert}
            onDrop={drop}
            onManage={() => go('manage')}
          />
        ) : null}
        {tab === 'manage' ? (
          <ManageN
            areas={areas}
            stores={stores}
            ready={ready}
            onUpsert={upsert}
            onDrop={drop}
            onReload={loadAreas}
            onDraw={(store) => {
              setDrawReq((r) => ({ n: (r?.n ?? 0) + 1, store }));
              go('map');
            }}
            onShow={(id) => {
              setShowReq((r) => ({ n: (r?.n ?? 0) + 1, id }));
              go('map');
            }}
          />
        ) : null}
      </div>
    </>
  );
}
