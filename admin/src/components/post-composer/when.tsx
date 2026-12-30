'use client';

import type { KeyboardEvent, ReactNode } from 'react';

/** 날짜 · 시간 고르기 (우리 달력). 값은 'YYYY-MM-DDTHH:mm' 기기 시각 */

const Z = (n: number) => String(n).padStart(2, '0');
const WD = '일월화수목금토';
export const dayStr = (d: Date) => `${d.getFullYear()}-${Z(d.getMonth() + 1)}-${Z(d.getDate())}`;
export const atStr = (d: Date) => `${dayStr(d)}T${Z(d.getHours())}:${Z(d.getMinutes())}`;
export const timeKo = (h: number, m: number) => `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${Z(m)}`;
export const atKo = (v: string, week = false) => {
  const d = new Date(v);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${week ? `(${WD[d.getDay()]}) ` : ''}${timeKo(d.getHours(), d.getMinutes())}`;
};
/** 다가오는 그 시각 (지났으면 내일) */
export function nextAt(h: number, m: number, now = new Date()) {
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d <= now) d.setDate(d.getDate() + 1);
  return d;
}
export const nearKo = (d: Date, now = new Date()) => `${dayStr(d) === dayStr(now) ? '오늘' : '내일'} ${timeKo(d.getHours(), d.getMinutes())}`;
/** 지난 시각이면 고를 수 있는 가장 이른 10분으로 */
export function okAt(v: string, now = new Date()) {
  if (v && v > atStr(now)) return v;
  const d = new Date(now);
  d.setMinutes(Math.floor(d.getMinutes() / 10) * 10 + 10, 0, 0);
  return atStr(d);
}

export function WhenPicker({ value, month, onChange, onMonth, icon }: { value: string; month: string; onChange: (v: string) => void; onMonth: (ym: string) => void; icon: (n: 'chevL' | 'chevR') => ReactNode }) {
  const now = new Date();
  const NOW = atStr(now);
  const td = NOW.slice(0, 10);
  const day = value.slice(0, 10);
  const H = Number(value.slice(11, 13));
  const M = value.slice(14, 16);
  const pm = H >= 12;
  const [y, m] = month.split('-').map(Number);
  const lead = new Date(y, m - 1, 1).getDay();
  const n = new Date(y, m, 0).getDate();
  const set = (v: string) => onChange(okAt(v));
  const move = (d: number) => {
    const t = new Date(y, m - 1 + d, 1);
    onMonth(`${t.getFullYear()}-${Z(t.getMonth() + 1)}`);
  };
  const pickDay = (d: string) => {
    set(d + value.slice(10));
    onMonth(d.slice(0, 7));
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>, d: string) => {
    const k = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (!k) return;
    e.preventDefault();
    const t = new Date(`${d}T12:00`);
    t.setDate(t.getDate() + k);
    const v = dayStr(t);
    if (v < td) return;
    const box = e.currentTarget.closest('.pc-dg');
    pickDay(v);
    requestAnimationFrame(() => box?.querySelector<HTMLElement>(`[data-d="${v}"]`)?.focus());
  };
  const cell = (d: string, i: number, next: boolean) => {
    const x = new Date(`${d}T12:00`);
    const w = x.getDay();
    const off = d < td;
    return (
      <button
        key={d}
        type="button"
        data-d={d}
        aria-pressed={d === day}
        disabled={off}
        className={next ? 'pc-nx' : d === td ? 'pc-today' : w === 0 && !off ? 'pc-sun' : undefined}
        aria-label={`${x.getMonth() + 1}월 ${x.getDate()}일 ${WD[w]}요일${d === td ? ', 오늘' : ''}`}
        onClick={() => pickDay(d)}
        onKeyDown={(e) => key(e, d)}
      >
        {next && i === 0 ? `${x.getMonth() + 1}/1` : x.getDate()}
      </button>
    );
  };
  const nx = new Date(y, m, 1);
  return (
    <div className="pc-dt">
      <div>
        <div className="pc-mh">
          <button type="button" aria-label="지난달" disabled={month <= td.slice(0, 7)} onClick={() => move(-1)}>
            {icon('chevL')}
          </button>
          <b aria-live="polite">
            {y}년 {m}월
          </b>
          <button type="button" aria-label="다음 달" onClick={() => move(1)}>
            {icon('chevR')}
          </button>
        </div>
        <div className="pc-dg">
          {[...WD].map((w, i) => (
            <span key={w} className={i ? undefined : 'pc-sun'}>
              {w}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <i key={`e${i}`} />
          ))}
          {Array.from({ length: n }, (_, i) => cell(`${month}-${Z(i + 1)}`, i, false))}
          {Array.from({ length: 42 - lead - n }, (_, i) => cell(`${nx.getFullYear()}-${Z(nx.getMonth() + 1)}-${Z(i + 1)}`, i, true))}
        </div>
      </div>
      <div>
        <div className="pc-seg" role="group" aria-label="오전 오후">
          {[false, true].map((p) => (
            <button
              key={String(p)}
              type="button"
              aria-pressed={p === pm}
              aria-selected={p === pm}
              disabled={!p && `${day}T11:50` <= NOW}
              onClick={() => set(`${day}T${Z((H % 12) + (p ? 12 : 0))}:${M}`)}
            >
              {p ? '오후' : '오전'}
            </button>
          ))}
        </div>
        <p className="pc-tl">시</p>
        <div className="pc-tg">
          {Array.from({ length: 12 }, (_, i) => {
            const h = i + (pm ? 12 : 0);
            return (
              <button key={h} type="button" aria-pressed={h === H} disabled={`${day}T${Z(h)}:50` <= NOW} aria-label={`${pm ? '오후' : '오전'} ${i || 12}시`} onClick={() => set(`${day}T${Z(h)}:${M}`)}>
                {i || 12}
              </button>
            );
          })}
        </div>
        <p className="pc-tl">분</p>
        <div className="pc-tg pc-m">
          {['00', '10', '20', '30', '40', '50'].map((x) => (
            <button key={x} type="button" aria-pressed={x === M} disabled={`${day}T${Z(H)}:${x}` <= NOW} aria-label={`${x}분`} onClick={() => set(`${day}T${Z(H)}:${x}`)}>
              {x}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
