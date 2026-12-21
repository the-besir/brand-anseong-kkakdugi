'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * 2차 팝업 (매장 점검 전용). 공용 Modal 은 옛 모양이라 2차 틀에 맞춰 따로 만든다 (발주 화면 LogiDialog 와 같은 생김새).
 *  - body 에 붙여 헤더 위로 띄운다. 바깥을 누르거나 Esc 를 누르면 닫힌다
 *  - 제목 줄 · (고정 윗줄) · 내용(스크롤) · 버튼 줄(아래 고정)
 *  - persist: 적던 내용이 있으면 바깥을 누르거나 Esc 를 눌러도 닫지 않는다 (닫기 · X 로만)
 */
export function SvDialog({
  title,
  note,
  top,
  footer,
  onClose,
  wide,
  persist,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  top?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  persist?: boolean;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const keep = useRef(persist);
  const tid = useId();
  useEffect(() => {
    close.current = onClose;
    keep.current = persist;
  });
  useEffect(() => {
    setMounted(true);
    // 안의 선택 상자가 열려 있으면 Esc 는 그 상자만 닫는다
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || keep.current || box.current?.querySelector('.tb-pop')) return;
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    // 뒤 화면 스크롤을 잠그되, 스크롤 막대가 사라진 만큼 오른쪽을 채워 뒤 화면이 흔들리지 않게 한다
    const bs = document.body.style;
    const prev = [bs.overflow, bs.paddingRight];
    const bar = window.innerWidth - document.documentElement.clientWidth;
    bs.overflow = 'hidden';
    if (bar > 0) bs.paddingRight = `${bar}px`;
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey, true);
      [bs.overflow, bs.paddingRight] = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted) box.current?.focus();
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-sv-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className={`tb-sv-dlg-box ${wide ? 'is-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-sv-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-sv-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {top ? <div className="tb-sv-dlg-top">{top}</div> : null}
        <div className="tb-sv-dlg-b">{children}</div>
        {footer ? <footer className="tb-sv-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
