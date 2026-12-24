'use client';

import { useState } from 'react';
import { Icon, PasswordModal, type IconName } from '@the-besir/ui';
import { PageH } from '@/components/on';
import { won } from '@/lib/format';
import { staffApi, staffLogout, useStaff } from '@/lib/staff';

function Row({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" className="on-menu-i" onClick={onClick}>
      <Icon name={icon} size={20} />
      <span>{label}</span>
      <Icon name="chevR" size={16} />
    </button>
  );
}

/** 직원 마이: 내 정보 · 비밀번호 변경 · 새로고침 · 로그아웃 */
export default function StaffMyPage() {
  const { me } = useStaff();
  const [pw, setPw] = useState(false);
  if (!me) return null;
  return (
    <div className="on-pg">
      <PageH title="마이" />
      <div className="on-hero on-who">
        <span className="on-ava">
          <Icon name="user" size={24} />
        </span>
        <div style={{ minWidth: 0 }}>
          <b>{me.name}님</b>
          <small>
            {me.stores.map((s) => s.name).join(' · ') || '매장 없음'} · 시급 {won(me.wage)}
          </small>
        </div>
      </div>
      <div className="on-cards on-my">
        <div className="on-card is-menu">
          <Row icon="lock" label="비밀번호 변경" onClick={() => setPw(true)} />
          <Row icon="refresh" label="새로고침" onClick={() => location.reload()} />
        </div>
        <div className="on-card">
          <h2 className="on-card-t">위치 권한</h2>
          <p className="on-cap">
            출퇴근은 매장 근처에서만 찍혀요. 위치를 못 찾으면 휴대폰 설정에서 이 앱(또는 브라우저)의 위치를 &lsquo;앱 사용 중 허용&rsquo;으로, 정확한 위치를 켜
            주세요.
          </p>
        </div>
        <div className="on-card is-menu">
          <Row icon="logout" label="로그아웃" onClick={() => confirm('로그아웃할까요?') && void staffLogout()} />
        </div>
      </div>
      {pw && (
        <PasswordModal onSave={(current, next) => staffApi('password', { body: { current, next } }).then(() => undefined)} onClose={() => setPw(false)} />
      )}
    </div>
  );
}
