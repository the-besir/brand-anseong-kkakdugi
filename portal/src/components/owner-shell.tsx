'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';
import { homeTab, ownerTabs, tabOn } from '@/lib/phase';
import { NotificationBell, ProfileMenu, toast, type NotificationItem } from '@the-besir/ui';
import { api, inApp, logout, testPush, useMe } from '@the-besir/web/client';

const loadNotes = () => api<NotificationItem[]>('notifications');
const readNotes = (ids?: string[]) => api<void>('notifications/read', { body: { ids } });

/**
 * 기존 점주앱 레이아웃: 폭 640px 한 단, 위에 로고 · 매장 이름과 프로필(새로고침 · 비밀번호 · 로그아웃), 그 아래 고정 탭(.otabs).
 */
export function OwnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useMe();
  const storeName = me?.stores.map((s) => s.name).join(' · ') ?? '';
  const seg = pathname.split('/')[1];
  const tab: OwnerTabKey = seg in OWNER_TABS ? (seg as OwnerTabKey) : homeTab;
  // 탭을 누르면 화면이 바뀌기 전에 먼저 '선택됨'으로 바꿔 누른 게 바로 보이게 한다. 주소가 바뀌면 원래대로
  const [tapped, setTapped] = useState<OwnerTabKey | null>(null);
  useEffect(() => setTapped(null), [pathname]);
  // 탭 화면은 미리 받아 둔다. 누른 뒤 서버를 기다리지 않는다
  useEffect(() => {
    for (const k of ownerTabs) router.prefetch(`/${k}`);
  }, [router]);
  // 공지 탭 배지: 확인 · 응답 안 한 공지 수. 공지 · 요청 탭에서 바뀌면 kk:unread 로 알려 준다
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api<{ unread: number }>('owner/notices/unread')
      .then((r) => setUnread(r.unread))
      .catch(() => {});
    const on = (e: Event) => setUnread((e as CustomEvent<number>).detail);
    window.addEventListener('kk:unread', on);
    return () => window.removeEventListener('kk:unread', on);
  }, []);

  return (
    <div id="app">
      <div className="main" style={{ maxWidth: 640, margin: '0 auto' }}>
        <div className="owner-top">
          <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
          <b className="owner-store">{storeName}</b>
          <span className="grow" />
          {me && <NotificationBell load={loadNotes} markRead={readNotes} go={(l) => router.push(l)} />}
          {me && (
            <ProfileMenu
              name={me.user.name}
              sub={[storeName, me.user.username].filter(Boolean).join(' · ')}
              items={[
                { icon: 'refresh', label: '새로고침', onClick: () => location.reload() },
                ...(inApp() ? [{ icon: 'bell' as const, label: '알림 시험', onClick: () => void testPush().then(toast) }] : []),
              ]}
              onChangePassword={(current, next) => api('auth/password', { body: { current, next } }).then(() => undefined)}
              onLogout={() => confirm('로그아웃할까요?') && void logout()}
              onDeleteAccount={(reason) => api('account/delete-request', { body: { reason } }).then(() => undefined)}
            />
          )}
        </div>
        <div className="otabs">
          {ownerTabs.map((k) => (
            <button
              key={k}
              className={(tapped ?? tab) === k ? 'on' : ''}
              onClick={() => {
                if (k === tab) return window.scrollTo(0, 0);
                setTapped(k);
                router.push(`/${k}`);
                window.scrollTo(0, 0);
              }}
            >
              {OWNER_TABS[k]}
              {k === 'notice' && unread > 0 && <i>{unread}</i>}
            </button>
          ))}
        </div>
        {tabOn(tab) ? (
          children
        ) : (
          <div className="card empty" style={{ padding: 32 }}>
            {OWNER_TABS[tab]} 탭은 준비 중이에요.
          </div>
        )}
      </div>
    </div>
  );
}
