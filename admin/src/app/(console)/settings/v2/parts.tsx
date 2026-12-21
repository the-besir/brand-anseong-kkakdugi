'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Sk, SkWrap, TbPanel } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import type { StoreRow } from './model';

/* =====================================================================
 * 계정 2차 작은 부품: 팝업 · 상태 이름표 · 켜고 끄기 · 매장 고르기 · 뼈대 · 오류
 * ===================================================================== */

/** 상태 이름표. 색은 뜻이 있을 때만 (주의 · 위험 · 좋음), 나머지는 회색 */
export function Lv({ tone, children }: { tone?: '' | 'ok' | 'warn' | 'risk'; children: ReactNode }) {
  return <span className={`tb-lv ${tone ? `is-${tone}` : ''}`}>{children}</span>;
}

/**
 * 2차 팝업 (계정 화면 전용). 공용 Modal 은 옛 모양이라 2차 틀에 맞춰 따로 만든다 (발주 화면 팝업과 같은 구조).
 *  - body 에 붙여 헤더 위로 띄운다. 바깥을 누르거나 Esc 를 누르면 닫힌다 (persist 면 바깥 누름은 무시)
 *  - 제목 줄 · 내용(스크롤) · 버튼 줄(아래 고정)
 */
export function SetDialog({
  title,
  note,
  footer,
  onClose,
  size = 'm',
  persist,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  size?: 's' | 'm' | 'l';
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
    <div className="tb tb-settings-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className={`tb-settings-dlg-box is-${size}`} role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-settings-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-settings-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="tb-settings-dlg-b">{children}</div>
        {footer ? <footer className="tb-settings-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

/** 입력 칸 한 줄: 위에 이름, 아래 설명 */
export function Field({ label, hint, children, wide }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`tb-settings-f ${wide ? 'is-wide' : ''}`}>
      <span className="l">{label}</span>
      {children}
      {hint ? <span className="h">{hint}</span> : null}
    </label>
  );
}

/** 켜고 끄기 스위치 (승인 권한 등). 누르면 바로 바뀐다 */
export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`tb-settings-sw ${on ? 'is-on' : ''}`} onClick={onChange} disabled={disabled}>
      <i aria-hidden="true" />
    </button>
  );
}

/** 매장 고르기 (옛 화면 StorePicker 와 같은 규칙: 폐업 매장은 이미 고른 것만 보인다) */
export function StorePicker({ stores, value, onChange }: { stores: StoreRow[]; value: string[]; onChange: (v: string[]) => void }) {
  const list = stores.filter((s) => s.type !== 'PARTNER' && (s.status !== 'CLOSED' || value.includes(s.id)));
  return (
    <div className="tb-settings-pick" role="group" aria-label="매장">
      {list.map((s) => {
        const on = value.includes(s.id);
        return (
          <button
            key={s.id}
            type="button"
            aria-pressed={on}
            className="tb-settings-pick-b"
            onClick={() => onChange(on ? value.filter((v) => v !== s.id) : [...value, s.id])}
          >
            {on ? <Icon name="check" size={14} /> : null}
            {storeShort(s.name)}
            {s.status === 'PREPARING' ? <span className="s">오픈 준비</span> : s.status === 'CLOSED' ? <span className="s">폐업</span> : null}
          </button>
        );
      })}
      {!list.length ? <span className="tb-settings-mut">매장 목록을 불러오지 못했어요</span> : null}
    </div>
  );
}

/** 이름 앞 글자 동그라미 (사람 줄에서 이름을 빨리 찾게) */
export function Face({ name, off }: { name: string; off?: boolean }) {
  return (
    <span className={`tb-settings-face ${off ? 'is-off' : ''}`} aria-hidden="true">
      {name.replace(/[^가-힣a-zA-Z]/g, '').slice(0, 1) || '?'}
    </span>
  );
}

/* ---------- 불러오는 중: 2차 모양 그대로 회색 막대 ---------- */
export function SettingsSk({ label = '계정을 불러오는 중' }: { label?: string }) {
  return (
    <SkWrap label={label}>
      <div className="tb-stack">
        <TbPanel className="tb-hero">
          <div className="tb-hero-k">
            <Sk w={120} h={14} />
            <Sk w={112} h={40} r={8} style={{ marginTop: 16 }} />
            <Sk w={220} h={12} style={{ marginTop: 16 }} />
            <div className="tb-settings-sk-kv">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i}>
                  <Sk w={[88, 72, 104, 64, 96][i]} h={12} />
                  <Sk w={40} h={12} />
                </div>
              ))}
            </div>
          </div>
          <div className="tb-hero-c">
            <Sk w={104} h={18} />
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="tb-settings-sk-li">
                <Sk w={72} h={14} />
                <div>
                  <Sk w="100%" h={12} r={4} />
                </div>
                <Sk w={64} h={12} />
              </div>
            ))}
          </div>
        </TbPanel>
        <TbPanel>
          <Sk w={120} h={18} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="tb-settings-sk-li">
              <Sk w={32} h={32} r={16} />
              <div>
                <Sk w={[96, 80, 112, 72, 88][i]} h={14} />
                <Sk w={[160, 140, 180, 120, 150][i]} h={12} style={{ marginTop: 8 }} />
              </div>
              <Sk w={88} h={36} r={8} />
            </div>
          ))}
        </TbPanel>
      </div>
    </SkWrap>
  );
}

/** 불러오지 못했을 때 */
export function LoadFail({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  return (
    <TbPanel title="계정을 불러오지 못했어요">
      <p className="tb-settings-fail">
        {msg || '잠시 뒤 다시 해 주세요.'}
        <button type="button" className="tb-btn" onClick={onRetry}>
          <Icon name="refresh" size={16} />
          다시 불러오기
        </button>
      </p>
    </TbPanel>
  );
}

/** 복사 (임시 비밀번호 · 전달 문구) */
export async function copyText(t: string) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
}
