'use client';

import { useState } from 'react';
import { DeleteAccountModal, DevicePerms, Icon, PasswordModal, ThemeToggle, toast } from '@the-besir/ui';
import { api, inApp, logout, testPush, useMe } from '@the-besir/web/client';

/**
 * 마이: 휴대폰 하단 탭 '마이'. 위 프로필 레이어에 있던 것(내 정보 · 다크 모드 · 새로고침 · 알림 시험 · 비밀번호 변경 · 로그아웃 · 계정 삭제 요청)과 휴대폰 권한(알림)을 한 화면에 나열한다.
 */
export default function MyPage() {
  const { me } = useMe();
  const [pw, setPw] = useState(false);
  const [del, setDel] = useState(false);
  if (!me) return null;
  const storeName = me.stores.map((s) => s.name).join(' · ');

  return (
    <div className="col my-page" style={{ gap: 12 }}>
      <div className="card my-who">
        <span className="avatar">
          <Icon name="user" size={22} />
        </span>
        <div style={{ minWidth: 0 }}>
          <b>{me.user.name}</b>
          <small className="mut">{[storeName, me.user.username].filter(Boolean).join(' · ')}</small>
        </div>
      </div>

      <div className="card my-list">
        <ThemeToggle />
        <button className="profile-item" onClick={() => location.reload()}>
          <Icon name="refresh" size={16} />
          새로고침
        </button>
        {inApp() && (
          <button className="profile-item" onClick={() => void testPush().then(toast)}>
            <Icon name="bell" size={16} />
            알림 시험
          </button>
        )}
        <button className="profile-item" onClick={() => setPw(true)}>
          <Icon name="lock" size={16} />
          비밀번호 변경
        </button>
      </div>

      <div className="card">
        <h3>휴대폰 권한</h3>
        <DevicePerms />
      </div>

      <div className="card my-list">
        <button className="profile-item" onClick={() => confirm('로그아웃할까요?') && void logout()}>
          <Icon name="logout" size={16} />
          로그아웃
        </button>
      </div>

      <button className="btn sm ghost mut" style={{ alignSelf: 'center' }} onClick={() => setDel(true)}>
        계정 삭제 요청
      </button>

      {pw && (
        <PasswordModal
          onSave={(current, next) => api('auth/password', { body: { current, next } }).then(() => undefined)}
          onClose={() => setPw(false)}
        />
      )}
      {del && (
        <DeleteAccountModal
          onSend={(reason) => api('account/delete-request', { body: { reason } }).then(() => undefined)}
          onClose={() => setDel(false)}
        />
      )}
    </div>
  );
}
