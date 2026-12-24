'use client';

import { useState } from 'react';
import { Icon, PasswordModal, type IconName } from '@the-besir/ui';
import { won } from '@/lib/format';
import { staffApi, staffLogout, useStaff } from '@/lib/staff';

function Row({ icon, label, onClick, danger }: { icon: IconName; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" className={`sw-mi ${danger ? 'is-danger' : ''}`} onClick={onClick}>
      <span className="sw-mi-ic">
        <Icon name={icon} size={18} />
      </span>
      <span className="sw-mi-t">{label}</span>
      {danger ? null : <Icon name="chevR" size={16} />}
    </button>
  );
}

/** 직원 마이: 내 정보 · 비밀번호 변경 · 새로고침 · 로그아웃 */
export default function StaffMyPage() {
  const { me } = useStaff();
  const [pw, setPw] = useState(false);
  if (!me) return null;
  return (
    <div className="sw-pg">
      <header className="sw-head">
        <div>
          <p className="sw-eyebrow">내 정보와 설정</p>
          <h1 className="sw-title">마이</h1>
        </div>
      </header>

      <section className="sw-card sw-who">
        <span className="sw-ava" aria-hidden="true">
          {me.name.slice(0, 1)}
        </span>
        <div style={{ minWidth: 0 }}>
          <b>{me.name}님</b>
          <small>
            {me.stores.map((s) => s.name).join(' · ') || '매장 없음'} · 시급 {won(me.wage)}
          </small>
        </div>
      </section>

      <div className="sw-card sw-menu">
        <Row icon="lock" label="비밀번호 변경" onClick={() => setPw(true)} />
        <Row icon="refresh" label="새로고침" onClick={() => location.reload()} />
      </div>

      <div className="sw-card sw-info">
        <Icon name="pin" size={18} />
        <div>
          <b>위치 권한</b>
          <p>
            출퇴근은 매장 근처에서만 찍혀요. 위치를 못 찾으면 휴대폰 설정에서 이 앱(또는 브라우저)의 위치를 &lsquo;앱 사용 중 허용&rsquo;으로, 정확한 위치를 켜
            주세요.
          </p>
        </div>
      </div>

      <div className="sw-card sw-menu">
        <Row icon="logout" label="로그아웃" danger onClick={() => confirm('로그아웃할까요?') && void staffLogout()} />
      </div>

      {pw && (
        <PasswordModal onSave={(current, next) => staffApi('password', { body: { current, next } }).then(() => undefined)} onClose={() => setPw(false)} />
      )}
    </div>
  );
}
