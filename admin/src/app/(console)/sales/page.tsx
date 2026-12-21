'use client';

import { useCallback, useEffect, useState } from 'react';
import { ymNow, useSalesData, type Sub } from './sales-data';
import { LdCard, LiveCard, SalesDayView } from './day';
import { SalesMonthTable, SalesMonthView, SalesYear, SalesYearView } from './month';
import { SalesRank } from './rank';
import { SalesHealth } from './health';
import { SalesCust, SalesPos } from './other';
import { SalesMenu } from './menu';
import { ExportModal } from './export';
import { SALES_TABS, SALES_TAB_KEYS } from './tabs';
import { SalesV2 } from './v2/sales-v2';
import { useSkin } from '@/design/skin';
import { setUrlParam } from '@/design/url-param';

const TABS = SALES_TABS;
const KEYS = SALES_TAB_KEYS;

/** 매출 (기존 viewSales): 일 · 월 · 연매출, 순위, 매장 진단, 메뉴 판매, 고객 분석, POS 연동 */
export default function SalesPage() {
  // 기존 앱의 ST.sub 처럼 탭 · 연 · 월 · 매장 필터를 한 곳에 둔다 (sales = 지금 탭)
  const [sub, setSub] = useState<Sub>({ sales: 'month' });
  const [synced, setSynced] = useState(false);
  const set = useCallback((patch: Sub) => setSub((s) => ({ ...s, ...patch })), []);
  const data = useSalesData();

  // ?tab= 와 맞추기
  useEffect(() => {
    const read = () => {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t && KEYS.includes(t)) set({ sales: t });
    };
    read();
    setSynced(true);
    // 사이드 메뉴(시안 C)에서 탭을 바꾸면 따라간다
    window.addEventListener('tb:url', read);
    window.addEventListener('popstate', read);
    return () => {
      window.removeEventListener('tb:url', read);
      window.removeEventListener('popstate', read);
    };
  }, [set]);
  const tab = KEYS.includes(sub.sales as string) ? (sub.sales as string) : 'month';
  // 주소의 ?tab= 를 먼저 읽은 뒤에만 주소를 고친다 (개발 모드는 효과를 두 번 돌려서, 읽기 전에 쓰면 링크로 연 탭이 월매출로 덮인다)
  useEffect(() => {
    if (!synced) return;
    if (new URLSearchParams(window.location.search).get('tab') === tab) return;
    setUrlParam('tab', tab);
  }, [tab, synced]);
  const skin = useSkin();
  const go = (k: string) => set({ sales: k });
  const [xls, setXls] = useState(false);
  const closeXls = useCallback(() => setXls(false), []);

  let body;
  if (tab === 'daily')
    body = (
      <>
        {((sub.dsYm as string) || ymNow()) === ymNow() ? <LiveCard data={data} /> : null}
        <SalesDayView data={data} sub={sub} set={set} />
        <LdCard kind="d" data={data} sub={sub} set={set} />
      </>
    );
  else if (tab === 'month')
    body = (
      <>
        <SalesMonthView data={data} sub={sub} set={set} />
        <LdCard kind="m" data={data} sub={sub} set={set} />
        <SalesMonthTable data={data} sub={sub} />
      </>
    );
  else if (tab === 'year')
    body = (
      <>
        <SalesYearView data={data} sub={sub} set={set} />
        <LdCard kind="y" data={data} sub={sub} set={set} />
        <div style={{ marginTop: 16 }}>
          <SalesYear data={data} />
        </div>
      </>
    );
  else if (tab === 'rank') body = <SalesRank data={data} sub={sub} set={set} />;
  else if (tab === 'health') body = <SalesHealth data={data} />;
  else if (tab === 'cust') body = <SalesCust sub={sub} set={set} />;
  else if (tab === 'pos') body = <SalesPos data={data} go={go} />;
  else body = <SalesMenu data={data} sub={sub} set={set} />;

  if (skin !== 'orig')
    return (
      <>
        <SalesV2 skin={skin} tab={tab} go={go} data={data} sub={sub} set={set} legacy={body} onExport={() => setXls(true)} />
        {xls ? <ExportModal def="sales" stores={data.stores || []} onClose={closeXls} /> : null}
      </>
    );

  return (
    <>
      <div className="row xlsrow" style={{ justifyContent: 'flex-end', margin: '-4px 0 10px' }}>
        <button className="btn sm" onClick={() => setXls(true)} title="엑셀(.xlsx)로 받기">⬇ 엑셀 다운로드</button>
      </div>
      <div className="tabs">
        {TABS.map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => go(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="sales-v">{body}</div>
      {xls ? <ExportModal def="sales" stores={data.stores || []} onClose={closeXls} /> : null}
    </>
  );
}
