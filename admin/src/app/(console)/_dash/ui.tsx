'use client';

import { ICONS, toast } from '@the-besir/ui';
import { XICON } from './kk';

/** 기존 svg(k, s) — 공용 아이콘 + 대시보드에서만 쓰는 몇 개 */
export function Svg({ k, s = 18 }: { k: string; s?: number }) {
  const body = (ICONS as Record<string, string>)[k] ?? XICON[k] ?? '';
  return (
    <svg
      viewBox="0 0 24 24"
      width={s}
      height={s}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}

/** 기존 문자열 HTML(차트 등)을 그대로 넣는다 */
export function Html({ html, as: Tag = 'div', className, style }: { html: string; as?: 'div' | 'span' | 'td'; className?: string; style?: React.CSSProperties }) {
  return <Tag className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}

export const soon = () => toast('준비 중이에요');

/** 기존 앱의 go(view, sub) → 새 주소 */
export const goHref = (view: string, sub?: string) => (view === 'dash' ? '/' : `/${view}`) + (sub ? `?tab=${sub}` : '');

/** 비교 퍼센트 (▲12%) — 기존 대시보드 첫 줄 pc() */
export function Pc({ v, cls = 'm2-d' }: { v: number | null | undefined; cls?: 'm2-d' | 'b' }) {
  if (v == null || !isFinite(v)) return null;
  if (cls === 'b')
    return (
      <b className={v >= 0 ? 'grn' : 'red'}>
        {v >= 0 ? '▲' : '▼'}
        {Math.abs(v * 100).toFixed(0)}%
      </b>
    );
  return (
    <span className={`m2-d ${v >= 0 ? 'up' : 'dn'}`}>
      {v >= 0 ? '▲' : '▼'}
      {Math.abs(v * 100).toFixed(0)}%
    </span>
  );
}

/** 기존 dl(): <span class="delta up">▲ 1.2%</span> */
export function Delta({ v }: { v: number | null | undefined }) {
  if (v == null || !isFinite(v)) return null;
  return (
    <span className={`delta ${v >= 0 ? 'up' : 'dn'}`}>
      {v >= 0 ? '▲' : '▼'} {Math.abs(v * 100).toFixed(1)}%
    </span>
  );
}
