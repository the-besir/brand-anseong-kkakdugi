'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, PasswordInput, ThemeToggle, toast } from '@the-besir/ui';
import { api, logout, useMe } from '@the-besir/web/client';

const ROLE: Record<string, string> = { OPERATOR: '운영자', ADMIN: '대표', STAFF: '본사 직원' };

/** 헤더 우측 프로필 버튼. 누르면 내 정보 · 다크 모드 · 비밀번호 변경 · 로그아웃 레이어가 열린다 */
export function ProfileMenu() {
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!me) return null;
  const role = me.user.kind === 'OPERATOR' ? ROLE.OPERATOR : ROLE[me.user.hqRole ?? ''];

  return (
    <div className="profile" ref={ref}>
      <button className="avatar" aria-label="내 계정" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="user" size={18} />
      </button>
      {open && (
        <div className="profile-pop" role="menu">
          <div className="profile-who">
            <b>{me.user.name}</b>
            <small className="mut">
              {[role, me.user.email].filter(Boolean).join(' · ')}
            </small>
          </div>
          <ThemeToggle />
          <button
            className="profile-item"
            onClick={() => {
              setOpen(false);
              setPwOpen(true);
            }}
          >
            <Icon name="lock" size={16} />
            비밀번호 변경
          </button>
          <button className="profile-item" onClick={() => void logout()}>
            <Icon name="logout" size={16} />
            로그아웃
          </button>
        </div>
      )}
      {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.next !== f.again) return toast('새 비밀번호가 서로 달라요.');
    setBusy(true);
    try {
      await api('auth/password', { body: { current: f.current, next: f.next } });
      toast('비밀번호를 바꿨어요.');
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="modal show" onClick={(e) => e.target === e.currentTarget && onClose()} style={{ display: 'flex' }}>
      <form className="box" style={{ maxWidth: 420 }} onSubmit={save}>
        <h2>비밀번호 변경</h2>
        <div className="col" style={{ gap: 10 }}>
          <label htmlFor="pw-cur">지금 비밀번호</label>
          <PasswordInput id="pw-cur" autoFocus autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
          <label htmlFor="pw-next">새 비밀번호 (8자 이상)</label>
          <PasswordInput id="pw-next" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
          <label htmlFor="pw-again">새 비밀번호 한 번 더</label>
          <PasswordInput id="pw-again" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} />
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" className="btn ghost" onClick={onClose}>
              취소
            </button>
            <button type="submit" className="btn pri" disabled={busy || !f.current || f.next.length < 8}>
              {busy ? '바꾸는 중…' : '바꾸기'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
