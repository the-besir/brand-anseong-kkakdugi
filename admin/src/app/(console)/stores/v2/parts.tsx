'use client';

import type { ReactNode } from 'react';
import { Icon, Sk, SkWrap, TbPanel } from '@the-besir/ui';
import { STATUS_LABEL, STATUS_TONE, type StoreStatus } from './model';

/* =====================================================================
 * 매장 2차 작은 부품: 이름표 · 선 아이콘 · 뼈대 · 오류
 * ===================================================================== */

export function Lv({ tone, children }: { tone: '' | 'ok' | 'warn' | 'risk'; children: ReactNode }) {
  return <span className={`tb-lv ${tone ? `is-${tone}` : ''}`}>{children}</span>;
}
/** 상태 이름표. 운영은 평소 값이라 quiet 이면 그리지 않는다 */
export function StLv({ st, quiet }: { st: StoreStatus; quiet?: boolean }) {
  if (quiet && st === 'OPEN') return null;
  return <Lv tone={STATUS_TONE[st]}>{STATUS_LABEL[st]}</Lv>;
}

/** 선 아이콘 (16px, 공용 아이콘에 없는 것만) */
const P = {
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.3-4.3',
  phone: 'M5 4h3.5l1.5 4-2 1.5a11 11 0 006.5 6.5l1.5-2 4 1.5V19a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z',
  pin: 'M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  plus: 'M12 5v14M5 12h14',
  pen: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  x: 'M6 6l12 12M18 6L6 18',
  arrow: 'M5 12h14M13 6l6 6-6 6',
} as const;
export function Ico({ n, size = 16 }: { n: keyof typeof P; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[n]} />
    </svg>
  );
}

/* ---------- 불러오는 중: 2차 모양 그대로 회색 막대 ---------- */
export function StoresSk({ label = '매장을 불러오는 중', hero = true }: { label?: string; hero?: boolean }) {
  return (
    <SkWrap label={label}>
      <div className="tb-stack">
        {hero ? (
          <TbPanel className="tb-hero">
            <div className="tb-hero-k">
              <Sk w={120} h={14} />
              <Sk w={96} h={40} r={8} style={{ marginTop: 16 }} />
              <Sk w={200} h={12} style={{ marginTop: 16 }} />
              <Sk w="100%" h={8} r={4} style={{ marginTop: 20 }} />
              <div className="tb-stores-sk-kv">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i}>
                    <Sk w={[64, 64, 88, 72][i]} h={12} />
                    <Sk w={40} h={12} />
                  </div>
                ))}
              </div>
            </div>
            <div className="tb-hero-c">
              <Sk w={96} h={18} />
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="tb-stores-sk-li">
                  <Sk w={56} h={18} r={4} />
                  <div>
                    <Sk w={[220, 180, 240, 160][i]} h={14} />
                    <Sk w={[300, 260, 280, 220][i]} h={12} style={{ marginTop: 8 }} />
                  </div>
                  <Sk w={80} h={36} r={8} />
                </div>
              ))}
            </div>
          </TbPanel>
        ) : null}
        <TbPanel>
          <Sk w={120} h={18} />
          <Sk w={280} h={36} r={8} style={{ marginTop: 16 }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="tb-stores-sk-li">
              <Sk w={40} h={18} r={4} />
              <div>
                <Sk w={[160, 120, 180, 140, 150][i]} h={14} />
                <Sk w={200} h={12} style={{ marginTop: 8 }} />
              </div>
              <Sk w={96} h={12} />
            </div>
          ))}
        </TbPanel>
      </div>
    </SkWrap>
  );
}

/** 불러오지 못했을 때 */
export function LoadFail({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  return (
    <TbPanel title="매장을 불러오지 못했어요">
      <p className="tb-stores-fail">
        {msg || '잠시 뒤 다시 해 주세요.'}
        <button type="button" className="tb-btn" onClick={onRetry}>
          <Icon name="refresh" size={16} />
          다시 불러오기
        </button>
      </p>
    </TbPanel>
  );
}
