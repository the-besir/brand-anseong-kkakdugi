'use client';

import { ProfileMenu as Menu, toast } from '@the-besir/ui';
import { api, inApp, logout, testPush, useMe } from '@the-besir/web/client';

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
      items={inApp() ? [{ icon: 'bell', label: '알림 시험', onClick: () => void testPush().then(toast) }] : undefined}
      onChangePassword={(current, next) => api('auth/password', { body: { current, next } }).then(() => undefined)}
      onLogout={() => void logout()}
      onDeleteAccount={(reason) => api('account/delete-request', { body: { reason } }).then(() => undefined)}
    />
  );
}
