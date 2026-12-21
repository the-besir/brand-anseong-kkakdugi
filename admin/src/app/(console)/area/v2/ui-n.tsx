'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Area } from '../area-geo';
import { STAGES, STAGE_CLS, STAGE_KO, areaColorN, shapePath } from './lib-n';

/* =====================================================================
 * 상권 분석 2차의 작은 부품: 아이콘 · 가운데 창 · 묻는 창 · 더보기 메뉴 · 패널 제목 줄 · 모양 그림 · 단계 막대
 * ===================================================================== */

/** 작은 선 아이콘 (24 칸 · 선 1.8) */
export function Ico({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
export const IC = {
  x: 'M6 6l12 12M18 6L6 18',
  back: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  chev: 'M6 9l6 6 6-6',
  more: 'M5 11.2a.8.8 0 100 1.6.8.8 0 000-1.6zM12 11.2a.8.8 0 100 1.6.8.8 0 000-1.6zM19 11.2a.8.8 0 100 1.6.8.8 0 000-1.6z',
  pen: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  poly: 'M5 18l2-11 9-2 3 9-8 6z',
  free: 'M4 15c2-6 5-9 8-8s2 6 5 6 3-3 3-3',
  circle: 'M12 3a9 9 0 100 18 9 9 0 000-18z',
  rect: 'M4 6h16v12H4z',
  hand: 'M8 13V5.5a1.5 1.5 0 013 0V11m0-1V4.5a1.5 1.5 0 013 0V11m0-4.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L3.6 14a1.5 1.5 0 012.4-1.8L8 14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.3-4.3',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  down: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14',
  up: 'M12 20V9M7.5 13.5L12 9l4.5 4.5M5 5h14',
};

/** 가운데 창: 본문 쌓임 순서에 갇히지 않게 body 에 붙이고, .tb 를 다시 둘러 2차 모양을 그대로 쓴다 */
export function DlgN({ label, onClose, children, size = 'm' }: { label: string; onClose: () => void; children: ReactNode; size?: 's' | 'm' }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    // 매장 고르기 목록이 열려 있을 때의 Esc 는 목록만 닫는다
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target as HTMLElement | null)?.closest?.('.tb-pop') && close.current();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    const prevPad = document.body.style.paddingRight;
    // 스크롤 막대가 사라지면서 뒤 화면이 옆으로 밀리지 않게 그 폭만큼 채운다
    const bar = window.innerWidth - document.documentElement.clientWidth;
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    document.body.style.overflow = 'hidden';
    // 첫 입력칸(없으면 확인 버튼)에 커서
    const t = setTimeout(() => (box.current?.querySelector<HTMLElement>('input, textarea, button.tb-btn-pri, button.tb-area-dan') ?? box.current)?.focus(), 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      document.body.style.paddingRight = prevPad;
    };
  }, []);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="tb tb-area-dlg" role="dialog" aria-modal="true" aria-label={label} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} className={`tb-area-dlg-box is-${size}`}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** 지우기 · 가져오기처럼 되돌리기 어려운 일을 하기 전에 묻는 창 */
export function ConfirmN({
  title,
  body,
  ok,
  danger,
  onOk,
  onClose,
}: {
  title: string;
  body: ReactNode;
  ok: string;
  danger?: boolean;
  onOk: () => Promise<unknown> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <DlgN label={title} onClose={onClose} size="s">
      <div className="tb-area-body">
        <h2 className="tb-area-dlg-t">{title}</h2>
        <div className="tb-area-dlg-d">{body}</div>
      </div>
      <div className="tb-area-act">
        <button type="button" className="tb-btn" onClick={onClose}>
          취소
        </button>
        <span className="tb-grow" />
        <button
          type="button"
          className={`tb-btn ${danger ? 'tb-area-dan' : 'tb-btn-pri'}`}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onOk();
            } finally {
              setBusy(false);
            }
            onClose();
          }}
        >
          {ok}
        </button>
      </div>
    </DlgN>
  );
}

/** 더보기 메뉴 (⋯, text 를 주면 글자 버튼). up: 위로 펼친다 (패널 아래 버튼 줄에서) */
export function MenuN({
  label,
  items,
  up,
  text,
}: {
  label: string;
  items: { k: string; t: string; on: () => void; dan?: boolean }[];
  up?: boolean;
  text?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', out);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="tb-area-menu" ref={root}>
      {text ? (
        <button type="button" className="tb-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {text}
          <Ico d={IC.chev} />
        </button>
      ) : (
        <button type="button" className="tb-btn tb-area-ib" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Ico d={IC.more} size={18} />
        </button>
      )}
      {open ? (
        <ul role="menu" aria-label={label} className={up ? 'is-up' : ''}>
          {items.map((it) => (
            <li key={it.k} role="none">
              <button
                type="button"
                role="menuitem"
                className={it.dan ? 'is-dan' : ''}
                onClick={() => {
                  setOpen(false);
                  it.on();
                }}
              >
                {it.t}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** 패널 제목 줄: (뒤로) 작은 머리말 · 제목 · 한 줄 설명 (닫기) */
export function PanelHead({
  k,
  title,
  sub,
  onBack,
  backLabel = '뒤로',
  onClose,
  closeLabel = '닫기',
}: {
  k?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  onClose?: () => void;
  closeLabel?: string;
}) {
  return (
    <header className="tb-area-ph">
      {onBack ? (
        <button type="button" className="bk" aria-label={backLabel} title={backLabel} onClick={onBack}>
          <Ico d={IC.back} size={20} />
        </button>
      ) : null}
      <div className="t">
        {k ? <p className="k">{k}</p> : null}
        <h2>{title}</h2>
        {sub ? <p className="s">{sub}</p> : null}
      </div>
      {onClose ? (
        <button type="button" className="x" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
          <Ico d={IC.x} size={20} />
        </button>
      ) : null}
    </header>
  );
}

/** 상권 모양 그림. 같은 scale 을 쓰면 넓이가 그림 크기로 비교된다 */
export function MiniShape({ a, scale, size = 32 }: { a: Area; scale: number; size?: number }) {
  const c = areaColorN(a);
  return (
    <svg className="tb-area-shape" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <path
        d={shapePath(a.shape.pts, size, scale)}
        fill={c}
        fillOpacity={a.status === 'WATCH' ? 0.1 : 0.2}
        stroke={c}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeDasharray={a.status === 'WATCH' ? '2 2' : a.status === 'CANDIDATE' ? '4 2' : undefined}
      />
    </svg>
  );
}

/** 단계 막대: 관심 → 후보 → 확정 → 영업지역 몇 곳씩. pick 을 주면 단계 이름을 눌러 거른다 */
export function StageBar({ areas, cur, pick }: { areas: Area[]; cur?: string; pick?: (s: string) => void }) {
  const cnt = (s: string) => areas.filter((a) => a.status === s).length;
  return (
    <div className="tb-area-stg">
      <div className="tb-area-stgb" role="img" aria-label={`단계별 상권 수: ${STAGES.map((s) => `${STAGE_KO[s]} ${cnt(s)}`).join(', ')}`}>
        {STAGES.map((s) => (cnt(s) ? <i key={s} className={STAGE_CLS[s]} style={{ flexGrow: cnt(s) }} /> : null))}
      </div>
      <p className="tb-area-stgk">
        {STAGES.map((s) =>
          pick ? (
            <button key={s} type="button" aria-pressed={cur === s} onClick={() => pick(cur === s ? '' : s)}>
              <i className={`tb-area-sw ${STAGE_CLS[s]}`} />
              {STAGE_KO[s]}
              <b>{cnt(s)}</b>
            </button>
          ) : (
            <span key={s}>
              <i className={`tb-area-sw ${STAGE_CLS[s]}`} />
              {STAGE_KO[s]}
              <b>{cnt(s)}</b>
            </span>
          ),
        )}
      </p>
    </div>
  );
}
