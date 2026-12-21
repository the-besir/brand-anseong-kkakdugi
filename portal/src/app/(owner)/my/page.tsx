'use client';

import { useState } from 'react';
import { DeleteAccountModal, DevicePerms, Icon, PasswordModal, toast, type IconName } from '@the-besir/ui';
import { api, inApp, logout, testPush, useMe } from '@the-besir/web/client';
import { PageH } from '@/components/on';
import { storeShort } from '@/lib/brand';

/** 한 줄 메뉴: 아이콘 · 이름 · 오른쪽 화살표 (본사 마이와 같은 줄) */
function Row({ icon, label, onClick, dan }: { icon: IconName; label: string; onClick: () => void; dan?: boolean }) {
  return (
    <button type="button" className={`on-menu-i ${dan ? 'is-dan' : ''}`} onClick={onClick}>
      <Icon name={icon} size={20} />
      <span>{label}</span>
      {!dan && <Icon name="chevR" size={16} />}
    </button>
  );
}

/**
 * 마이: 휴대폰 아래 탭 '마이'. 내 정보 · 새로고침 · 알림 시험 · 비밀번호 변경 · 휴대폰 권한 · 로그아웃 · 계정 삭제 요청.
 * 2차(2026-12-21): 다크 모드는 2차 체계에 없어 뺐다.
 */
export default function MyPage() {
  const { me } = useMe();
  const [pw, setPw] = useState(false);
  const [del, setDel] = useState(false);
  if (!me) return null;
  const storeName = me.stores.map((s) => storeShort(s.name)).join(' · ');

  return (
    <div className="on-pg">
      <PageH title="마이" />
      <div className="on-hero on-who">
        <span className="on-ava">
          <Icon name="user" size={24} />
        </span>
        <div style={{ minWidth: 0 }}>
          <b>{me.user.name} 점주님</b>
          <small>{[storeName, me.user.username].filter(Boolean).join(' · ')}</small>
        </div>
      </div>

      {/* B안(2026-12-21 사용자 고름): 그룹마다 회색 카드. 휴대폰 권한은 앱에서만, 로그아웃은 따로 한 장 */}
      <div className="on-cards on-my">
        <div className="on-card is-menu">
          <Row icon="lock" label="비밀번호 변경" onClick={() => setPw(true)} />
          <Row icon="refresh" label="새로고침" onClick={() => location.reload()} />
          {inApp() && <Row icon="bell" label="알림 시험" onClick={() => void testPush().then(toast)} />}
        </div>
        {inApp() && (
          <div className="on-card">
            <h2 className="on-card-t">휴대폰 권한</h2>
            <div className="on-perms">
              <DevicePerms />
            </div>
          </div>
        )}
        <div className="on-card is-menu">
          <Row icon="logout" label="로그아웃" onClick={() => confirm('로그아웃할까요?') && void logout()} />
        </div>
        <button type="button" className="tb-btn tb-btn-text is-u on-my-del" onClick={() => setDel(true)}>
          계정 삭제 요청
        </button>
      </div>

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
