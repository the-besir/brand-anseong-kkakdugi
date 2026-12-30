'use client';

import { useState } from 'react';
import { DeleteAccountModal, Icon, PasswordModal, ThemeToggle } from '@the-besir/ui';
import { api, logout, useMe } from '@the-besir/web/client';
import { ROLE } from '@/components/profile-menu';
import { canSeeMenu } from '@/lib/menus';
import { AI_CONNECT } from '../_dash/ui';
import { MeRow } from './sub';

/**
 * 마이페이지: 헤더 프로필 버튼을 누르면 오는 화면. 내 계정에만 해당하는 것들을 하위 메뉴로 나눈다
 * (내 정보 · 휴대폰 권한 · 알림 · 깍두기 · AI 연결). 메뉴 권한과 상관없이 누구나 연다.
 * 다른 사람 계정 · 권한 관리는 '계정' 메뉴(/settings).
 */
export default function MyPage() {
  const { me } = useMe();
  const [pw, setPw] = useState(false);
  const [del, setDel] = useState(false);
  if (!me) return null;
  const u = me.user;
  const role = u.kind === 'OPERATOR' ? ROLE.OPERATOR : ROLE[u.hqRole ?? ''];

  return (
    <div className="col my-page" style={{ gap: 12, maxWidth: 640 }}>
      <div className="card my-who">
        <span className="avatar">
          <Icon name="user" size={22} />
        </span>
        <div style={{ minWidth: 0 }}>
          <b>{u.name}</b>
          <small className="mut">{[role, u.email].filter(Boolean).join(' · ')}</small>
        </div>
      </div>

      <div className="card my-list">
        <MeRow href="/me/account" icon="user" label="내 정보" desc="이름 · 역할 · 로그인 이메일" />
        <MeRow icon="lock" label="비밀번호 변경" onClick={() => setPw(true)} />
        {canSeeMenu(me.access, 'settings') && <MeRow href="/settings" icon="acct" label="계정 관리" desc="본사 · 점주 계정과 메뉴 권한" />}
      </div>

      <div className="card my-list">
        <MeRow href="/me/perms" icon="mic" label="휴대폰 권한" desc="마이크 · 알림 등 이 기기에서 허용할 것" />
        <MeRow href="/me/notify" icon="bell" label="알림" desc="이 휴대폰으로 시험 알림 보내기" />
        <ThemeToggle />
      </div>

      {(canSeeMenu(me.access, 'ai') || AI_CONNECT) && (
        <div className="card my-list">
          {canSeeMenu(me.access, 'ai') && <MeRow href="/me/ai" icon="ai" label="깍두기 (AI 비서)" desc={me.user.kind === 'OPERATOR' ? '“깍두기야” 호출 · 음성 설정 · AI 사용량' : '“깍두기야” 호출 · 음성 설정'} />}
          {AI_CONNECT && <MeRow href="/me/connect" icon="conn" label="AI 연결" desc="Claude · ChatGPT 에 본사 커넥터 붙이기" />}
        </div>
      )}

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
