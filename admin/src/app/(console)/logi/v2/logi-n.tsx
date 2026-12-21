'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, TbTabs, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { hourL, kstNowYm, remainOf, remainText, useTick, type Cutoff, type Order, type Product, type Store } from './data';
import { HistN } from './hist-n';
import { JetteN } from './jette-n';
import { PortalN } from './portal-n';
import { ProdN } from './prod-n';
import { MonthN } from './month-n';
import { ExportDialog, ProxyDialog } from './proxy-n';
import { TodayN } from './today-n';
import './logi-n.css';
import './tabs-n.css';

/* =====================================================================
 * 물류 · 발주 2차 (?skin=n) 뼈대.
 *  - 탭 6개는 옛 화면과 같은 이름 · 순서 · 키. 지금 탭은 주소 ?tab= 에서 바로 읽는다 (상태를 따로 두지 않는다)
 *  - 옛 화면 맨 위 '발주 가능 · 남은 시간' 띠는
 *      오늘 발주 탭: 윗부분 왼쪽 큰 숫자로
 *      다른 탭: 제목 줄 오른쪽 작은 버튼(받는 중 · 마감까지 N시간 M분 → 누르면 오늘 발주)으로 옮겼다
 *  - 엑셀 다운로드: 제목 줄 오른쪽. 옛 '달 적기' 창 대신 달을 넘겨 고르는 작은 창
 *  - 새로 만든 탭(1부분, 2026-12-19): 월 발주 현황 · 오늘 발주 · 발주 내역 + 본사 대리 발주 창
 *  - 2부분(2026-12-20): 품목 관리(prod-n) · 점주 포털(portal-n) · 제때 연동(jette-n). 모양은 tabs-n.css
 * ===================================================================== */

export const LOGI_TABS = [
  ['month', '월 발주 현황'],
  ['today', '오늘 발주'],
  ['hist', '발주 내역'],
  ['prod', '품목 관리'],
  ['portal', '점주 포털'],
  ['api', '제때 연동'],
] as const;
export type LogiTab = (typeof LOGI_TABS)[number][0];
const isTab = (v: string): v is LogiTab => LOGI_TABS.some((t) => t[0] === v);

export function LogiN() {
  const { me } = useMe();
  const canWrite = me?.access.logi === 'WRITE';
  const raw = useUrlParam('tab');
  const tab: LogiTab = isTab(raw) ? raw : 'month';
  // 주소에 탭이 없거나 틀리면 기본 탭을 적는다. 주소를 직접 읽고 쓰니 링크로 연 탭을 덮지 않는다
  useEffect(() => {
    if (!isTab(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', 'month');
  }, [raw]);
  const go = useCallback((k: LogiTab) => setUrlParam('tab', k), []);

  /* ----- 데이터 (옛 화면과 같은 API) ----- */
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [cutoff, setCutoff] = useState<Cutoff | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [stores, setStores] = useState<Store[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [rev, setRev] = useState(0);
  const load = useCallback(async (show = false) => {
    try {
      const r = await api<{ cutoff: Cutoff; orders: Order[] }>('orders');
      setOrders(r.orders);
      setCutoff(r.cutoff);
      setErr(null);
      setAt(Date.now());
      if (show) toast('새로 불러왔어요');
    } catch (e) {
      setErr((e as Error).message);
      toast((e as Error).message);
    }
  }, []);
  const loadProducts = useCallback(() => {
    api<Product[]>('products')
      .then(setProducts)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(() => {
    void load();
    loadProducts();
    api<Store[]>('stores')
      .then(setStores)
      .catch((e: Error) => {
        toast(e.message);
        setStores([]);
      });
  }, [load, loadProducts]);
  /** 발주 하나가 바뀌면 첫 화면 목록(60일)과 월 현황을 같이 다시 읽는다 */
  const changed = useCallback(() => {
    void load();
    setRev((n) => n + 1);
  }, [load]);

  /* ----- 창 ----- */
  const [ym, setYm] = useState(kstNowYm);
  const [proxy, setProxy] = useState<{ storeId?: string } | null>(null);
  const [xls, setXls] = useState(false);
  const now = useTick(30_000);
  const r = remainOf(cutoff?.closeAt, now);
  const open = !!cutoff?.open && !!r;
  const onProxy = useCallback(
    (storeId?: string) => {
      if (!open) return toast('마감 시각이 지나 발주할 수 없어요');
      setProxy({ storeId });
    },
    [open],
  );

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  let body: ReactNode;
  if (tab === 'month') body = <MonthN ym={ym} setYm={setYm} stores={stores} rev={rev} />;
  else if (tab === 'today')
    body = <TodayN orders={orders} cutoff={cutoff} stores={stores} canWrite={canWrite} err={err} at={at} onChanged={changed} onRefresh={() => void load(true)} onProxy={onProxy} />;
  else if (tab === 'hist') body = <HistN orders={orders} cutoff={cutoff} stores={stores} canWrite={canWrite} at={at} onChanged={changed} onRefresh={() => void load(true)} />;
  else if (tab === 'prod') body = <ProdN products={products} canWrite={canWrite} onChanged={loadProducts} />;
  else if (tab === 'portal') body = <PortalN canWrite={canWrite} stores={stores} cutoffHour={cutoff?.cutoffHour ?? 15} />;
  else body = <JetteN orders={orders} cutoff={cutoff} stores={stores} />;

  return (
    <>
      {acts
        ? createPortal(
            <>
              {cutoff && tab !== 'today' ? (
                <button type="button" className="tb-btn tb-logi-cut" onClick={() => go('today')} title={`${hourL(cutoff.cutoffHour)} 마감 · 오늘 발주 보기`}>
                  {open ? <span className="tb-lv is-ok">받는 중</span> : <span className="tb-lv">마감</span>}
                  {open ? `마감까지 ${remainText(r)}` : '내일 0시에 다시 열려요'}
                </button>
              ) : null}
              <button type="button" className="tb-btn" onClick={() => setXls(true)} title="한 달 발주를 엑셀(CSV)로 받기">
                <Icon name="download" size={16} />
                엑셀 다운로드
              </button>
            </>,
            acts,
          )
        : null}
      <TbTabs label="발주 보기" items={LOGI_TABS} value={tab} onChange={go} />
      {body}
      {proxy ? (
        <ProxyDialog
          stores={stores ?? []}
          products={products}
          orders={orders}
          cutoff={cutoff}
          storeId={proxy.storeId}
          onClose={() => setProxy(null)}
          onDone={() => {
            setProxy(null);
            changed();
          }}
        />
      ) : null}
      {xls ? <ExportDialog ym={ym} stores={stores ?? []} onClose={() => setXls(false)} /> : null}
    </>
  );
}
