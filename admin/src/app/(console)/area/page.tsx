'use client';

import { useEffect, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import type { AreaStore } from './area-geo';
import { AreaMap } from './area-map';
import { AreaManage } from './area-manage';

/** 상권 분석: 기존 본사앱 viewArea (지도 · 상권 그리기) + viewAreaManage (저장한 상권 관리) */
export default function AreaPage() {
  const [tab, setTab] = useState<'map' | 'manage'>('map');
  const [stores, setStores] = useState<AreaStore[]>([]);
  // 상권 그리기를 바로 시작하라는 요청 (관리 탭의 "+ 새 상권 그리기")
  const [drawReq, setDrawReq] = useState(0);

  useEffect(() => {
    api<AreaStore[]>('stores')
      .then((r) => setStores(r.filter((s) => s.type !== 'PARTNER')))
      .catch((e: Error) => toast(e.message));
  }, []);

  // 상권 저장 API 가 없어 지금은 저장한 상권이 없다
  const areaCount = 0;

  return (
    <>
      <div className="row wrap" style={{ gap: 10, marginBottom: 14 }}>
        <div className="seg">
          <button className={tab === 'map' ? 'on' : ''} onClick={() => setTab('map')}>
            🗺 지도 · 상권 그리기
          </button>
          <button className={tab === 'manage' ? 'on' : ''} onClick={() => setTab('manage')}>
            📁 저장한 상권 관리{' '}
            <span className="cs-cn" style={{ marginLeft: 4 }}>
              {areaCount}
            </span>
          </button>
        </div>
      </div>
      {tab === 'manage' ? (
        <AreaManage
          onDraw={() => {
            setTab('map');
            setDrawReq((n) => n + 1);
          }}
        />
      ) : (
        <AreaMap stores={stores} drawReq={drawReq} onManage={() => setTab('manage')} />
      )}
    </>
  );
}
