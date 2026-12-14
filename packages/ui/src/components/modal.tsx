'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * 모달: 제목 · 내용은 스크롤되고, 닫기 · 저장 같은 버튼(footer)은 아래에 붙어 있다.
 * 바깥을 누르거나 Esc 를 누르면 닫힌다. 본문 쌓임 순서에 갇히지 않게 body 에 붙여 상단 헤더 위로 띄운다.
 */
export function Modal({
  title,
  footer,
  onClose,
  wide,
  children,
}: {
  title?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  if (!mounted) return null;
  return createPortal(
    <div
      className="modal show mx"
      role="dialog"
      aria-modal="true"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={`box${wide ? ' wide' : ''}`}>
        {title && <h2 className="mx-head">{title}</h2>}
        <div className="mx-body">{children}</div>
        {footer && <div className="mx-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
