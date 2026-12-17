'use client';

import type { ReactNode } from 'react';
import { dailyOf, storeOrder, ymNow, addYm, type SalesData, type SetSub } from './sales-data';
import { SkChart, SkKpis, SkTable, SkWrap } from '@the-besir/ui';

/** 기존 앱 kpi(): 카드 한 칸 */
export function K({ l, v, s, cls }: { l: ReactNode; v: ReactNode; s?: ReactNode; cls?: string }) {
  return (
    <div className="card kpi">
      <div className="l">{l}</div>
      <div className={`v ${cls || ''}`}>{v}</div>
      {s ? <div className="s">{s}</div> : null}
    </div>
  );
}

/** 기존 앱 typeTag() */
export function TypeTag({ type }: { type?: string }) {
  return type === 'DIRECT' ? <span className="tag blu">직영</span> : <span className="tag">가맹</span>;
}

/** 기존 salesStoresAll(): 월매출 표에 있는 매장 + 일매출 매장 (매장 목록 순서, 폐업은 뒤로) */
export function salesStoresAll(data: SalesData) {
  const ys = data.monthly(Number(ymNow().slice(0, 4)))?.years || [];
  const names: string[] = [];
  ys.forEach((y) => (data.monthly(y)?.rows || []).forEach((r) => names.push(r.name)));
  [addYm(ymNow(), -1), ymNow()].forEach((ym) => dailyOf(data, ym).forEach((r) => names.push(r.store)));
  return storeOrder(data.stores, names);
}

/** 기존 앱 salesStoreChips(): 전체 + 매장 버튼 */
export function StoreChips({ k, val, names, set }: { k: string; val: string; names: string[]; set: SetSub }) {
  return (
    <div className="seg seg-scroll">
      {[['', '전체'] as const, ...names.map((s) => [s, s] as const)].map(([v, n]) => (
        <button key={v || '__all'} className={val === v ? 'on' : ''} onClick={() => set({ [k]: v })}>
          {n}
        </button>
      ))}
    </div>
  );
}

/** 기존 앱 rkSeg() */
export function Seg({ k, opts, cur, set, scroll }: { k: string; opts: [string, string][]; cur: string; set: SetSub; scroll?: boolean }) {
  return (
    <div className={scroll ? 'seg seg-scroll' : 'seg'} style={scroll ? undefined : { flexWrap: 'wrap' }}>
      {opts.map(([v, n]) => (
        <button key={v || '__'} className={cur === v ? 'on' : ''} onClick={() => set({ [k]: v })}>
          {n}
        </button>
      ))}
    </div>
  );
}

/** 매출 화면 첫 불러오기 뼈대: 숫자 칸 + 그래프 (+ 표) */
export function SalesSk({ table = false, label = '매출을 불러오는 중' }: { table?: boolean; label?: string }) {
  return (
    <SkWrap label={label} className="sk-page">
      <SkKpis n={4} />
      <SkChart h={220} bars={12} />
      {table && <SkTable rows={7} cols={5} />}
    </SkWrap>
  );
}
