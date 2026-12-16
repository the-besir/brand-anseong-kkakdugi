'use client';

import { usePathname, useRouter } from 'next/navigation';
import { NotificationBell, type NotificationItem } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { ProfileMenu } from './profile-menu';

const loadNotes = () => api<NotificationItem[]>('notifications');
const readNotes = (ids?: string[]) => api<void>('notifications/read', { body: { ids } });

const TABS = [
  { key: 'console', label: '관리자', href: '/' },
  { key: 'office', label: 'AI 본사', href: '/office' },
] as const;

/** 본사 콘솔 맨 위 헤더. 관리자(업무 화면)와 AI 본사(오피스 화면)를 탭처럼 오간다. */
export function TopHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const current = pathname.startsWith('/office') ? 'office' : 'console';

  return (
    <header className="tophdr">
      <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
      <nav className="toptabs">
        {TABS.map((t) => (
          <button key={t.key} className={current === t.key ? 'on' : ''} onClick={() => router.push(t.href)}>
            {t.label}
          </button>
        ))}
      </nav>
      <span className="grow" />
      <NotificationBell load={loadNotes} markRead={readNotes} go={(l) => router.push(l)} />
      <ProfileMenu />
    </header>
  );
}
