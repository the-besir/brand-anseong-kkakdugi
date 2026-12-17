'use client';

import { useRouter } from 'next/navigation';
import { ProfileMenu as Menu } from '@the-besir/ui';
import { logout, useMe } from '@the-besir/web/client';

export const ROLE: Record<string, string> = { OPERATOR: '운영자', ADMIN: '대표', STAFF: '본사 직원' };

/** 본사 콘솔 헤더 우측 프로필: 이름 · 다크 모드 · 설정 · 로그아웃. 비밀번호 · 알림 · AI 연결 · 계정 삭제는 설정(/me) 화면에 */
export function ProfileMenu() {
  const { me } = useMe();
  const router = useRouter();
  if (!me) return null;
  const role = me.user.kind === 'OPERATOR' ? ROLE.OPERATOR : ROLE[me.user.hqRole ?? ''];
  return (
    <Menu
      name={me.user.name}
      sub={[role, me.user.email].filter(Boolean).join(' · ')}
      onSettings={() => router.push('/me')}
      onLogout={() => void logout()}
    />
  );
}
