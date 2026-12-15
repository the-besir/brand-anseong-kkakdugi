'use client';

import { ProfileMenu as Menu } from '@the-besir/ui';
import { api, logout, useMe } from '@the-besir/web/client';

const ROLE: Record<string, string> = { OPERATOR: '운영자', ADMIN: '대표', STAFF: '본사 직원' };

/** 본사 콘솔 헤더 우측 프로필 (내 정보 · 다크 모드 · 비밀번호 변경 · 로그아웃) */
export function ProfileMenu() {
  const { me } = useMe();
  if (!me) return null;
  const role = me.user.kind === 'OPERATOR' ? ROLE.OPERATOR : ROLE[me.user.hqRole ?? ''];
  return (
    <Menu
      name={me.user.name}
      sub={[role, me.user.email].filter(Boolean).join(' · ')}
      onChangePassword={(current, next) => api('auth/password', { body: { current, next } }).then(() => undefined)}
      onLogout={() => void logout()}
      onDeleteAccount={(reason) => api('account/delete-request', { body: { reason } }).then(() => undefined)}
    />
  );
}
