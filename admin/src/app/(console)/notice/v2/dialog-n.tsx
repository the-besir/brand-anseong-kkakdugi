'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** 열린 팝업 순서. Esc 는 맨 위 팝업 하나만 닫는다 (요청 팝업 위에 공지 상세가 뜨는 경우) */
const STACK: symbol[] = [];

/**
 * 점주 소통 2차 팝업. 공용 Modal 은 옛 모양(여백 22 · 모서리 24 · 흐림)이라 2차 틀에 맞춰 따로 만든다.
 * (발주 화면 LogiDialog 와 같은 구조. 공용 TbDialog 로 올리자고 기록 '제안'에 적음)
 *  - body 에 붙여 헤더 위로 띄운다. 바깥을 누르거나 Esc 를 누르면 닫힌다 (적던 내용이 있으면 바깥 누르기로는 안 닫힘)
 *  - 제목 줄 · (고정 윗줄) · 내용(스크롤) · 버튼 줄(아래 고정)
 */
export function NoticeDialog({
  title,
  note,
  top,
  footer,
  onClose,
  size,
  persist,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  top?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  size?: 'm' | 'l';
  persist?: boolean;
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
    const me = Symbol('dlg');
    STACK.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || STACK[STACK.length - 1] !== me || box.current?.querySelector('.tb-pop')) return;
      e.stopPropagation();
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey, true);
      STACK.splice(STACK.indexOf(me), 1);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted) box.current?.focus();
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-notice-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className={`tb-notice-dlg-box is-${size ?? 'm'}`} role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-notice-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-notice-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {top ? <div className="tb-notice-dlg-top">{top}</div> : null}
        <div className="tb-notice-dlg-b">{children}</div>
        {footer ? <footer className="tb-notice-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
