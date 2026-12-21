'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SkChart, SkKpis, SkTable, SkWrap } from '@the-besir/ui';

/* =====================================================================
 * 회계 2차가 같이 쓰는 작은 도구: 금액 표기 · 큰 숫자 · 넓이 재기 · 대화 상자 · 뼈대 화면.
 * 금액은 만원 단위 값을 받는다 (회계 옛 화면과 같은 단위). 원 단위는 manW 로.
 * ===================================================================== */

/** 만원 단위 값 → "1억 3,342만" · "8,336만" · "−520만" */
export function man(v: number | null | undefined) {
  if (v == null || !Number.isFinite(v)) return '—';
  // 부호와 상관없이 같은 값으로 반올림한다 (−2,564.5 와 2,564.5 가 다르게 보이지 않게)
  const a = Math.round(Math.abs(v));
  const sg = v < 0 && a > 0 ? '−' : '';
  if (a >= 10000) {
    const e = Math.floor(a / 10000);
    const rest = a - e * 10000;
    return `${sg}${e}억${rest ? ` ${rest.toLocaleString('ko-KR')}만` : ''}`;
  }
  return `${sg}${a.toLocaleString('ko-KR')}만`;
}
/** 원 단위 값 → 만원 표기 */
export const manW = (won: number | null | undefined) => (won == null ? '—' : man(won / 1e4));
/** 원 그대로: 1,234,000원 */
export const wonS = (won: number | null | undefined) => (won == null ? '—' : `${Math.round(won).toLocaleString('ko-KR')}원`);
/** 부호 붙인 만원: +3,977 · −2,590 */
export const signedMan = (v: number) => {
  const a = Math.round(Math.abs(v));
  return `${a === 0 ? '' : v > 0 ? '+' : '−'}${a.toLocaleString('ko-KR')}`;
};
/** 좁은 칸용: 1.3억 · 8,336만 */
export const shortMan = (v: number) => (Math.abs(v) >= 10000 ? `${v < 0 ? '−' : ''}${(Math.abs(v) / 10000).toFixed(1)}억` : `${v < 0 && Math.round(Math.abs(v)) > 0 ? '−' : ''}${Math.round(Math.abs(v)).toLocaleString('ko-KR')}만`);
export const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
export const mLabel = (ym: string) => `${Number(ym.slice(5))}월`;
/** 지난달 대비 % (기준이 0 이하이면 비교하지 않는다) */
export const changePct = (now: number, before: number | null | undefined) => (before && before > 0 ? ((now - before) / before) * 100 : null);

/** "1억 3,342만" 에서 단위 글자(억 · 만)만 한 단계 작게 */
export function Won({ v }: { v: number | null | undefined }) {
  if (v == null || !Number.isFinite(v)) return <>—</>;
  return (
    <>
      {man(v)
        .split(/(억|만)/)
        .map((s, i) => (s === '억' || s === '만' ? <span key={i} className="tb-u">{s}</span> : s))}
    </>
  );
}

/** 그림을 실제 px 로 그리려고 칸 넓이를 잰다 (글자가 늘었다 줄었다 하지 않게) */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    setW(Math.round(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * 대화 상자. 틀(.tb) 안에 붙여서 2차 버튼 · 입력 모양이 그대로 먹는다.
 * 바깥을 누르거나 Esc 를 누르면 닫힌다. 열리면 첫 입력칸에 커서가 간다.
 */
export function AcctDialog({ title, sub, onClose, children, foot }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const box = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  const tid = useId();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    // 휴대폰 폭: 첫 .tb 는 위 줄(sticky · z 60)이라 그 안에 붙으면 아래 탭(z 70)에 가린다 → 본문 틀(.tb-app)에 붙인다
    const phone = window.matchMedia('(max-width: 860px)').matches;
    setHost(((phone ? document.querySelector('.tb-app') : null) ?? document.querySelector('.tb')) as HTMLElement | null ?? document.body);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    // 뒤 화면 스크롤을 막는다. 스크롤 막대가 사라진 만큼 오른쪽을 채워 화면이 옆으로 밀리지 않게
    const prev = document.body.style.overflow;
    const prevPad = document.body.style.paddingRight;
    const bar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      document.body.style.paddingRight = prevPad;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (host) (box.current?.querySelector('input, button:not(.tb-acct-dlg-x)') as HTMLElement | null)?.focus();
  }, [host]);
  if (!host) return null;
  return createPortal(
    <div className="tb-acct-dlg" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="tb-acct-dlg-b" role="dialog" aria-modal="true" aria-labelledby={tid} ref={box}>
        <header className="tb-acct-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {sub ? <p>{sub}</p> : null}
          </div>
          {/* 닫기: 다른 창(계약서 · 청구서 · 비용)과 같은 X 칸 (2026-12-19 사용자 요청) */}
          <button type="button" className="tb-acct-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="tb-acct-dlg-c">{children}</div>
        {foot ? <footer className="tb-acct-dlg-f">{foot}</footer> : null}
      </section>
    </div>,
    host,
  );
}

/** 불러오는 중: 윗부분(숫자 + 그림) 자리와 아래 패널 자리 */
export function AcctSk({ label, table = true }: { label: string; table?: boolean }) {
  return (
    <SkWrap label={label} className="sk-page">
      <SkKpis n={4} />
      <SkChart h={220} bars={12} />
      {table ? <SkTable rows={6} cols={5} /> : null}
    </SkWrap>
  );
}

/** 불러오지 못했을 때: 이유와 다시 불러오기 */
export function AcctErr({ what, msg, retry }: { what: string; msg: string; retry: () => void }) {
  return (
    <section className="tb-panel tb-acct-err" role="alert">
      <p className="t">{what}을 불러오지 못했어요</p>
      <p className="d">{msg}</p>
      <button type="button" className="tb-btn" onClick={retry}>
        다시 불러오기
      </button>
    </section>
  );
}

/** 금액 입력: 숫자만 받는다 (빈칸 = 모름) */
export const digits = (v: string) => v.replace(/[^\d]/g, '');

/** 거르기를 푸는 × (아이콘 묶음에 없어 창 닫기와 같은 모양으로 그린다) */
export function XMark() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
