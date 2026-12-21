'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** 열린 팝업 순서. Esc 는 맨 위 팝업 하나만 닫는다 (상세 위에 본사 서명이 뜨는 경우) */
const STACK: symbol[] = [];

/**
 * 계약서 2차 팝업 틀. 공용 Modal 은 옛 모양이라 2차 틀(점주 소통 · 발주 팝업과 같은 구조)에 맞춰 따로 만든다.
 *  - body 에 붙여 헤더 위로 띄운다. 쌓임 순서는 200: 상단 헤더(60) · 옛 팝업(100) 위, 개발용 선택지 막대(300) 아래
 *    → 팝업을 연 채로 선택지 막대에서 시안을 바꿔 볼 수 있다
 *  - 바깥을 누르거나 Esc 를 누르면 닫힌다. 적던 내용이 있으면(persist) 바깥 누르기로는 안 닫힌다
 *  - 제목 줄 · (고정 윗줄) · 내용 · 버튼 줄(아래 고정)
 *  - size: s 560 · m 760 · xl 1200(창 높이를 거의 다 쓰는 문서 팝업). flush: 내용 칸에 여백을 두지 않는다 (안에서 칸을 나눌 때)
 */
export function ContractDialog({
  title,
  note,
  top,
  footer,
  onClose,
  size = 'm',
  flush,
  persist,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  top?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  size?: 's' | 'm' | 'xl';
  flush?: boolean;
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
      // 안의 선택 상자가 열려 있으면 Esc 는 그 상자만 닫는다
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
    <div className="tb tb-contract-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className={`tb-contract-dlg-box is-${size}`} role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-contract-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-contract-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {top ? <div className="tb-contract-dlg-top">{top}</div> : null}
        <div className={`tb-contract-dlg-b ${flush ? 'is-flush' : ''}`}>{children}</div>
        {footer ? <footer className="tb-contract-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

/**
 * 되돌리기 어려운 일을 하기 전에 버튼 줄에서 한 번 더 묻는다 (옛 화면의 confirm · prompt 대신).
 * 왼쪽에 무슨 일이 생기는지 한 문장, (필요하면) 사유 칸, 오른쪽에 취소 · 실행.
 */
export function Ask({
  text,
  tone = 'warn',
  go,
  onGo,
  onBack,
  busy,
  input,
}: {
  text: ReactNode;
  tone?: 'warn' | 'risk';
  go: string;
  onGo: () => void;
  onBack: () => void;
  busy?: boolean;
  /** 사유 같은 한 줄 입력 */
  input?: { label: string; value: string; onChange: (v: string) => void; placeholder?: string };
}) {
  return (
    <div className={`tb-contract-ask is-${tone}`} role="alert">
      <div className="q">
        <p>{text}</p>
        {input ? (
          <label className="in">
            <span>{input.label}</span>
            <input
              className="tb-in"
              value={input.value}
              placeholder={input.placeholder}
              autoFocus
              onChange={(e) => input.onChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onGo()}
            />
          </label>
        ) : null}
      </div>
      <div className="b">
        <button type="button" className="tb-btn" onClick={onBack} disabled={busy}>
          취소
        </button>
        <button type="button" className={`tb-btn ${tone === 'risk' ? 'tb-contract-danger' : 'tb-btn-pri'}`} onClick={onGo} disabled={busy}>
          {busy ? '하는 중…' : go}
        </button>
      </div>
    </div>
  );
}
