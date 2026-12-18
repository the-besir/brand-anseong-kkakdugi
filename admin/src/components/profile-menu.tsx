'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Icon } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';

export const ROLE: Record<string, string> = {
  OPERATOR: '관리자',
  ADMIN: '대표',
  STAFF: '직원',
};

/** 인사말에 부르는 이름: 관리자(더비서 운영) → 더비서 관리자님, 대표 → 깍두기 대표님, 직원 → ○○○님 */
export function honorific(u: {
  kind: string;
  hqRole?: string | null;
  name?: string | null;
}) {
  if (u.kind === 'OPERATOR') return '더비서 관리자님';
  if (u.hqRole === 'ADMIN') return '깍두기 대표님';
  return `${u.name ?? ''}님`;
}

/** 본사 콘솔 헤더 우측 프로필 버튼: 레이어 없이 마이페이지(/me)로 간다 (다크 모드 · 비밀번호 · 로그아웃 등은 거기서) */
export function ProfileMenu() {
  const { me } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  if (!me) return null;
  const here = pathname === '/me' || pathname.startsWith('/me/');
  return (
    <div className="profile">
      <button
        className="avatar"
        aria-label="마이페이지"
        aria-current={here ? 'page' : undefined}
        aria-expanded={here}
        onClick={() => router.push('/me')}
      >
        <Icon name="user" size={18} />
      </button>
    </div>
  );
}
