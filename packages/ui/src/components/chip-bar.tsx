'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

/**
 * 가로 스크롤 칩 줄: 매장 · 카테고리 · 단계처럼 고를 것이 많을 때.
 * 한 줄로 두고 옆으로 밀어 본다(줄바꿈 안 함). 모양은 화면 위 탭(알약 칩)과 같다. 스타일: kk-ext.css .chipbar
 * 고른 칩이 화면 밖에 있으면 보이게 옆으로 당겨 준다.
 *
 *   <ChipBar items={[['', '전체'], ...stores.map((s) => [s.id, s.name])]} value={cur} onChange={setCur} />
 */
export function ChipBar<V extends string | number>({
  items,
  value,
  onChange,
  className,
  style,
  label,
}: {
  items: readonly (readonly [V, ReactNode])[];
  value: V;
  onChange: (v: V) => void;
  className?: string;
  style?: CSSProperties;
  /** 화면 읽기 프로그램용 이름 (예: '매장') */
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    const on = box?.querySelector<HTMLElement>('button.on');
    if (!box || !on) return;
    const l = on.offsetLeft - box.offsetLeft;
    if (l < box.scrollLeft || l + on.offsetWidth > box.scrollLeft + box.clientWidth)
      box.scrollTo({ left: Math.max(0, l - 16), behavior: 'smooth' });
  }, [value]);
  return (
    <div ref={ref} className={`chipbar${className ? ` ${className}` : ''}`} style={style} role="tablist" aria-label={label}>
      {items.map(([v, l]) => (
        <button
          key={String(v) || '__all'}
          type="button"
          role="tab"
          aria-selected={v === value}
          className={v === value ? 'on' : ''}
          onClick={() => onChange(v)}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
