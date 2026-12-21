'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Sk, SkWrap, TbPanel } from '@the-besir/ui';

/* =====================================================================
 * 경쟁 · 배달 2차 작은 부품: 불러오는 중 뼈대 · 오류 · 팝업 · 제목 줄 오른쪽 자리
 * ===================================================================== */

/** 윗부분(큰 숫자 | 그림) + 패널 하나 모양의 뼈대 */
export function CompSk({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <SkWrap label={label}>
      <div className="tb-stack">
        <section className="tb-panel tb-hero">
          <div className="tb-hero-k">
            <Sk w={160} h={14} />
            <Sk w={180} h={44} r={8} style={{ marginTop: 16 }} />
            <Sk w={200} h={14} style={{ marginTop: 16 }} />
            <div className="tb-comp-sk-kv">
              {Array.from({ length: 4 }, (_, i) => (
                <Sk key={i} w={i % 2 ? '72%' : '88%'} h={12} />
              ))}
            </div>
          </div>
          <div className="tb-hero-c">
            <Sk w={140} h={16} />
            <div className="tb-comp-sk-rows">
              {Array.from({ length: rows }, (_, i) => (
                <Sk key={i} w={['92%', '78%', '86%', '64%', '82%', '70%', '88%'][i % 7]} h={16} r={4} />
              ))}
            </div>
          </div>
        </section>
        <section className="tb-panel">
          <Sk w={160} h={16} />
          <div className="tb-comp-sk-rows">
            {Array.from({ length: 5 }, (_, i) => (
              <Sk key={i} w="100%" h={20} r={4} />
            ))}
          </div>
        </section>
      </div>
    </SkWrap>
  );
}

/** 불러오지 못했을 때: 이유와 다시 시도 */
export function CompErr({ title, msg, onRetry }: { title: string; msg: string; onRetry: () => void }) {
  return (
    <TbPanel title={title}>
      <div className="tb-comp-err">
        <p>{msg}</p>
        <button type="button" className="tb-btn" onClick={onRetry}>
          다시 불러오기
        </button>
      </div>
    </TbPanel>
  );
}

/** 제목 줄 오른쪽 자리(틀이 만든 #top-acts)에 버튼을 넣는다 */
export function TopActs({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById('top-acts')), []);
  return el ? createPortal(children, el) : null;
}

/**
 * 2차 팝업. 공용 Modal 은 옛 모양이라 2차 틀에 맞춰 이 화면 안에 따로 둔다 (발주 2차 팝업과 같은 짜임).
 * 바깥을 누르거나 Esc 를 누르면 닫힌다. 제목 줄 · 내용(스크롤) · 버튼 줄.
 */
export function CompDialog({
  title,
  note,
  footer,
  onClose,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const tid = useId();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted) box.current?.focus();
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-comp-dlg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="tb-comp-dlg-box" role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-comp-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-comp-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="tb-comp-dlg-b">{children}</div>
        {footer ? <footer className="tb-comp-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
