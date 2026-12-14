'use client';

import type { ReactNode } from 'react';
import type { SetSub, StoreLite } from './sales-data';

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

/** 매장 순서: 운영 매장 먼저(코드순), 폐업은 뒤로 */
export function storeNames(stores: StoreLite[] | undefined) {
  if (!stores) return [];
  return [...stores]
    .sort((a, b) => (a.status === 'CLOSED' ? 1 : 0) - (b.status === 'CLOSED' ? 1 : 0))
    .map((s) => s.name);
}

/** 기존 앱 salesStoreChips(): 전체 + 매장 버튼 */
export function StoreChips({ k, val, names, set }: { k: string; val: string; names: string[]; set: SetSub }) {
  return (
    <div className="seg" style={{ flexWrap: 'wrap' }}>
      {[['', '전체'] as const, ...names.map((s) => [s, s] as const)].map(([v, n]) => (
        <button key={v || '__all'} className={val === v ? 'on' : ''} onClick={() => set({ [k]: v })}>
          {n}
        </button>
      ))}
    </div>
  );
}

/** 기존 앱 rkSeg() */
export function Seg({ k, opts, cur, set }: { k: string; opts: [string, string][]; cur: string; set: SetSub }) {
  return (
    <div className="seg" style={{ flexWrap: 'wrap' }}>
      {opts.map(([v, n]) => (
        <button key={v || '__'} className={cur === v ? 'on' : ''} onClick={() => set({ [k]: v })}>
          {n}
        </button>
      ))}
    </div>
  );
}
