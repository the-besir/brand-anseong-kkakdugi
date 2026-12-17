'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icon';
import { Modal } from './modal';
import { PasswordInput } from './password-input';
import { ThemeToggle } from './theme';
import { toast } from './toast';

/**
 * 헤더 우측 프로필 버튼. 누르면 내 정보 · 다크 모드 · 비밀번호 변경 · 로그아웃 · 계정 삭제 요청 레이어가 열린다.
 * 서버 호출은 앱이 넘겨준다(admin · portal 공용).
 * onSettings 를 주면(본사 앱) 레이어는 이름 · 다크 모드 · 설정 · 로그아웃만 두고, 나머지는 그 앱의 설정 화면에서 한다.
 */
export function ProfileMenu({
  name,
  sub,
  items,
  onChangePassword,
  onLogout,
  onDeleteAccount,
  onSettings,
}: {
  name: string;
  sub?: string;
  /** 비밀번호 변경 위에 더 넣을 항목 (예: 새로고침) */
  items?: { icon: Parameters<typeof Icon>[0]['name']; label: string; onClick: () => void }[];
  /** 비밀번호 변경. onSettings 를 쓰는 앱은 설정 화면에서 바꾸므로 안 줘도 된다 */
  onChangePassword?: (current: string, next: string) => Promise<void>;
  onLogout: () => void;
  /** 계정 삭제 요청 (앱 스토어 정책). 본사가 승인하면 지워진다 */
  onDeleteAccount?: (reason: string) => Promise<void>;
  /** 개인 설정 화면으로 가기. 주면 레이어가 간단해진다(다크 모드 · 설정 · 로그아웃) */
  onSettings?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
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

  const item = (icon: Parameters<typeof Icon>[0]['name'], label: ReactNode, onClick: () => void) => (
    <button
      key={String(label)}
      className="profile-item"
      onClick={() => {
        setOpen(false);
        onClick();
      }}
    >
      <Icon name={icon} size={16} />
      {label}
    </button>
  );

  return (
    <div className="profile" ref={ref}>
      <button className="avatar" aria-label="내 계정" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="user" size={18} />
      </button>
      {open && (
        <div className="profile-pop" role="menu">
          <div className="profile-who">
            <b>{name}</b>
            {sub && <small className="mut">{sub}</small>}
          </div>
          {onSettings ? (
            <>
              <ThemeToggle />
              {item('settings', '설정', onSettings)}
              {item('logout', '로그아웃', onLogout)}
            </>
          ) : (
            <>
              <ThemeToggle />
              {items?.map((i) => item(i.icon, i.label, i.onClick))}
              {onChangePassword && item('lock', '비밀번호 변경', () => setPwOpen(true))}
              {item('logout', '로그아웃', onLogout)}
            </>
          )}
          {!onSettings && onDeleteAccount && (
            <button
              className="profile-item mut"
              style={{ fontSize: 12 }}
              onClick={() => {
                setOpen(false);
                setDelOpen(true);
              }}
            >
              계정 삭제 요청
            </button>
          )}
        </div>
      )}
      {pwOpen && onChangePassword && <PasswordModal onSave={onChangePassword} onClose={() => setPwOpen(false)} />}
      {delOpen && onDeleteAccount && <DeleteAccountModal onSend={onDeleteAccount} onClose={() => setDelOpen(false)} />}
    </div>
  );
}

export function PasswordModal({
  onSave,
  onClose,
}: {
  onSave: (current: string, next: string) => Promise<void>;
  onClose: () => void;
}) {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.next !== f.again) return toast('새 비밀번호가 서로 달라요.');
    setBusy(true);
    try {
      await onSave(f.current, f.next);
      toast('비밀번호를 바꿨어요.');
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="비밀번호 변경"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            취소
          </button>
          <button type="submit" form="pw-form" className="btn pri" disabled={busy || !f.current || f.next.length < 6}>
            {busy ? '바꾸는 중…' : '바꾸기'}
          </button>
        </>
      }
    >
      <form id="pw-form" className="col" style={{ gap: 10 }} onSubmit={save}>
        <label htmlFor="pw-cur">지금 비밀번호</label>
        <PasswordInput id="pw-cur" autoFocus autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
        <label htmlFor="pw-next">새 비밀번호 (6자 이상)</label>
        <PasswordInput id="pw-next" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
        <label htmlFor="pw-again">새 비밀번호 한 번 더</label>
        <PasswordInput id="pw-again" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} />
      </form>
    </Modal>
  );
}

export function DeleteAccountModal({ onSend, onClose }: { onSend: (reason: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    try {
      await onSend(reason);
      toast('삭제 요청을 보냈어요. 본사가 확인하면 계정이 지워집니다.');
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="계정 삭제 요청"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn pri" disabled={busy} onClick={() => void send()}>
            {busy ? '보내는 중…' : '삭제 요청'}
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 10 }}>
        <p className="sm">
          본사가 확인하면 계정이 지워집니다. 이름 · 아이디 · 이메일 · 연락처가 지워지고 다시 로그인할 수 없습니다.
        </p>
        <p className="sm mut">매장의 발주 · 정산 · 계약 기록은 법에서 정한 기간 동안 매장 기록으로 남습니다.</p>
        <label htmlFor="del-reason">이유 (선택)</label>
        <textarea id="del-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}
