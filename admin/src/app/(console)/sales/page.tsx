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

const TABS: [string, string][] = [
  ['daily', '일매출'],
  ['month', '월매출'],
  ['year', '연매출'],
  ['rank', '매출 순위'],
  ['health', '매장 진단'],
  ['menu', '메뉴 판매'],
  ['cust', '고객 분석'],
  ['pos', 'POS 연동'],
];
const KEYS = TABS.map((t) => t[0]);

/** 매출 (기존 viewSales): 일 · 월 · 연매출, 순위, 매장 진단, 메뉴 판매, 고객 분석, POS 연동 */
export default function SalesPage() {
  // 기존 앱의 ST.sub 처럼 탭 · 연 · 월 · 매장 필터를 한 곳에 둔다 (sales = 지금 탭)
  const [sub, setSub] = useState<Sub>({ sales: 'month' });
  const set = useCallback((patch: Sub) => setSub((s) => ({ ...s, ...patch })), []);
  const data = useSalesData();

  // ?tab= 와 맞추기
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t && KEYS.includes(t)) set({ sales: t });
  }, [set]);
  const tab = KEYS.includes(sub.sales as string) ? (sub.sales as string) : 'month';
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get('tab') === tab) return;
    u.searchParams.set('tab', tab);
    window.history.replaceState(null, '', u.toString());
  }, [tab]);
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
