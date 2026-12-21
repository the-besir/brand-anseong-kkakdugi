'use client';

import { usePathname, useRouter } from 'next/navigation';
import { NotificationBell, type NotificationItem } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { BRAND } from '@/design/brand';
import { useSkin } from '@/design/skin';
import { useOption } from '@/design/options';
import { ProfileMenu } from './profile-menu';

const loadNotes = () => api<NotificationItem[]>('notifications');
const readNotes = (ids?: string[]) => api<void>('notifications/read', { body: { ids } });

const TABS = [
  { key: 'console', label: '관리자', href: '/' },
  { key: 'office', label: 'AI 본사', href: '/office' },
] as const;

/** 관리자 · AI 본사 두 칸 전환. 리뉴얼 틀에서는 헤더 또는 사이드 패널 안에 놓인다 */
export function ConsoleSwitch() {
  const pathname = usePathname();
  const router = useRouter();
  const current = pathname.startsWith('/office') ? 'office' : 'console';
  return (
    <nav className="tb-seg" aria-label="화면 전환">
      {TABS.map((t) => (
        <button key={t.key} type="button" aria-pressed={current === t.key} onClick={() => router.push(t.href)}>
          {t.label}
        </button>
      ))}
    </nav>
  );
}

/** 본사 콘솔 맨 위 헤더. 관리자(업무 화면)와 AI 본사(오피스 화면)를 탭처럼 오간다. */
export function TopHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const current = pathname.startsWith('/office') ? 'office' : 'console';
  const skin = useSkin();
  // 휴대폰 폭 위 줄에 관리자/AI 본사 전환을 둘지 (m_top). 넓은 화면은 메뉴 맨 위에 있어 상관없다
  const mTop = useOption('m_top');

  // 리뉴얼 시안: 같은 구성, 새 모양. 화면 전환은 로고 옆의 조용한 두 칸 스위치
  if (skin !== 'orig')
    return (
      <header className={`tb tb-top is-sw-${mTop}`}>
        <img className="tb-top-logo" src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}${BRAND.logo}`} alt={BRAND.name} />
        <ConsoleSwitch />
        <span className="tb-grow" />
        <NotificationBell load={loadNotes} markRead={readNotes} go={(l) => router.push(l)} />
        <ProfileMenu />
      </header>
    );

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
