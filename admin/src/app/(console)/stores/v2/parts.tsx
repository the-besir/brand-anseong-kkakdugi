'use client';

import type { ReactNode } from 'react';
import { Icon, Sk, SkWrap, TbPanel, type IconName } from '@the-besir/ui';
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

/** 작은 선 아이콘: 공용 아이콘에서 이 화면이 쓰는 것 */
const P = { search: 'ask', phone: 'tel', pin: 'area', link: 'conn', plus: 'plus', pen: 'pen', x: 'x', arrow: 'arrowR' } as const satisfies Record<string, IconName>;
export function Ico({ n, size = 16 }: { n: keyof typeof P; size?: number }) {
  return <Icon name={P[n]} size={size} />;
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
