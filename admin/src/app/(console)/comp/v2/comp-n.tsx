'use client';

import './comp-n.css';
import { useCallback, useEffect, useState } from 'react';
import { TbTabs, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import type { Store } from './lib';
import { BrandN } from './brand-n';
import { NearN } from './near-n';
import { DlvN } from './dlv-n';

/* =====================================================================
 * 경쟁 · 배달 2차 (?skin=n)
 *  - 탭 세 개는 옛 화면과 같은 이름 · 순서 · 키: 경쟁 브랜드(brand) · 우리 매장 주변 경쟁점(near) · 배달(dlv)
 *  - 지금 탭은 주소 ?tab= 에서 바로 읽는다 (상태를 따로 두지 않아 링크로 연 탭이 그대로 열린다)
 *  - 배달 탭은 매장별 매출 금액이 나오므로 매출 보기 권한이 있어야 보인다 (옛 화면 · 서버와 같은 규칙)
 *  - 어느 탭이든 "우리가 어디서 이기고 지나"를 윗부분에 먼저 둔다
 * ===================================================================== */

const TABS = [
  ['brand', '경쟁 브랜드'],
  ['near', '우리 매장 주변 경쟁점'],
  ['dlv', '배달'],
] as const;
type Tab = (typeof TABS)[number][0];
const isTab = (v: string): v is Tab => TABS.some((t) => t[0] === v);

export function CompN() {
  const { me } = useMe();
  // 권한을 아직 못 읽었으면 null (그동안 우리 매출을 '권한 없음'으로 보이지 않게)
  const canSales = me ? (me.access.sales ?? 'NONE') !== 'NONE' : null;
  const tabs = TABS.filter(([k]) => k !== 'dlv' || canSales);
  const raw = useUrlParam('tab');
  const tab: Tab = isTab(raw) && tabs.some(([k]) => k === raw) ? raw : 'brand';
  // 주소에 탭이 없거나 틀리면 기본 탭을 적는다. 주소를 직접 읽고 쓰니 링크로 연 탭(권한을 읽기 전의 배달 탭 포함)을 덮지 않는다
  useEffect(() => {
    if (!isTab(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', 'brand');
  }, [raw]);
  const go = useCallback((k: Tab) => setUrlParam('tab', k), []);

  // 매장 목록 (세 탭이 같이 쓴다). 실패해도 끝난 것으로 본다
  const [stores, setStores] = useState<Store[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const loadStores = useCallback(() => {
    setErr(null);
    api<Store[]>('stores')
      .then((r) => setStores(r))
      .catch((e: Error) => {
        toast(e.message);
        setErr(e.message);
        setStores([]);
      });
  }, []);
  useEffect(loadStores, [loadStores]);

  return (
    <>
      <TbTabs label="경쟁 · 배달 보기" items={tabs} value={tab} onChange={go} />
      {tab === 'brand' ? (
        <BrandN stores={stores} canSales={canSales} />
      ) : tab === 'near' ? (
        <NearN stores={stores} storesErr={err} onRetryStores={loadStores} />
      ) : (
        <DlvN stores={stores} storesErr={err} onRetryStores={loadStores} />
      )}
    </>
  );
}
