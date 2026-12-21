'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * 2차 팝업 (발주 화면 전용). 공용 Modal 은 옛 모양(여백 22 · 모서리 24 · 흐림)이라 2차 틀에 맞춰 따로 만든다.
 *  - body 에 붙여 헤더 위로 띄운다. 바깥을 누르거나 Esc 를 누르면 닫힌다
 *  - 제목 줄 · (고정 윗줄) · 내용(스크롤) · 버튼 줄(아래 고정)
 * 다른 화면도 쓸 만하면 공용 부품(TbDialog)으로 올리자고 기록 '제안'에 적었다.
 */
export function LogiDialog({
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
  /** 제목 아래 한 줄 설명 */
  note?: ReactNode;
  /** 스크롤되지 않는 윗줄 (선택 상자처럼 아래로 펼쳐지는 것은 여기에 둔다: 스크롤 칸에 가려지지 않게) */
  top?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  /** 적던 내용이 있으면 바깥을 눌러도 닫지 않는다 (닫기 · Esc 로만) */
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
    // 캡처 단계에서 본다: 안의 선택 상자가 열려 있으면 Esc 는 그 상자만 닫고 창은 그대로 (적던 수량이 날아가지 않게)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || box.current?.querySelector('.tb-pop')) return;
      close.current();
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted) box.current?.focus();
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-logi-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className={`tb-logi-dlg-box ${wide ? 'is-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-logi-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-logi-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {top ? <div className="tb-logi-dlg-top">{top}</div> : null}
        <div className="tb-logi-dlg-b">{children}</div>
        {footer ? <footer className="tb-logi-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
