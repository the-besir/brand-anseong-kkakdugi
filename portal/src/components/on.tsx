'use client';

import type { ReactNode } from 'react';

/* =====================================================================
 * 점주 앱 2차 공용 조각 (본사 2차 디자인 체계를 점주 앱에 옮긴 것, 2026-12-21)
 * 모양은 app/owner-n.css. 색 · 글자 · 여백은 tb-tokens 의 뜻 이름만 쓴다.
 * ===================================================================== */

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** 상태 칩: 점 + 말. 색만으로 뜻을 전하지 않는다 */
export function St({ tone = 'neutral', children, dot = true }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`on-st is-${tone}`}>
      {dot && <i aria-hidden="true" />}
      {children}
    </span>
  );
}

/** 화면 제목 (아래 탭 이름과 같은 말) */
export function PageH({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="on-page-h">
      <div className="on-page-hx">
        <h1>{title}</h1>
        {sub ? <p>{sub}</p> : null}
      </div>
      {actions ? <div className="on-page-a">{actions}</div> : null}
    </header>
  );
}

/** 덩어리: 화면 폭 그대로, 덩어리 사이는 끝까지 닿는 회색 띠 8 */
export function Sec({
  title,
  note,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`on-sec ${className ?? ''}`}>
      {title ? (
        <header className="on-sec-h">
          <h2>{title}</h2>
          {actions ? <div className="on-sec-a">{actions}</div> : null}
          {note ? <p>{note}</p> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

/** 불러오기 실패 */
export function LoadFail({ msg, retry }: { msg: string; retry?: () => void }) {
  return (
    <div className="on-fail" role="alert">
      <St tone="danger">불러오지 못했어요</St>
      <p>{msg}</p>
      {retry && (
        <button type="button" className="tb-btn is-s" onClick={retry}>
          다시 불러오기
        </button>
      )}
    </div>
  );
}

/** 빈 목록 */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="on-empty">{children}</p>;
}
