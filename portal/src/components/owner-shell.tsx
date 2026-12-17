'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';
import { homeTab, ownerTabs, tabOn } from '@/lib/phase';
import { Icon, NotificationBell, type IconName, type NotificationItem } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';

const loadNotes = () => api<NotificationItem[]>('notifications');
const readNotes = (ids?: string[]) => api<void>('notifications/read', { body: { ids } });

/** 휴대폰 하단 탭 아이콘 */
const TAB_ICON: Record<OwnerTabKey, IconName> = {
  order: 'logi',
  status: 'dash',
  settle: 'acct',
  notice: 'notice',
  request: 'consult',
};

/**
 * 점주 앱 레이아웃: 웹에서도 휴대폰처럼 폭 480px 한 단(.op-frame, kk-owner-phone.css).
 * 위에 붙는 앱 바(로고 · 매장 이름 · 알림), 화면 큰 제목, 아래 탭(.bnav2). 프로필 기능(새로고침 · 비밀번호 · 로그아웃 …)은 '마이'(/my) 화면.
 */
export function OwnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useMe();
  const storeName = me?.stores.map((s) => s.name).join(' · ') ?? '';
  const seg = pathname.split('/')[1];
  const isMy = seg === 'my';
  const tab: OwnerTabKey = seg in OWNER_TABS ? (seg as OwnerTabKey) : homeTab;
  const cur: OwnerTabKey | 'my' = isMy ? 'my' : tab;
  // 탭을 누르면 화면이 바뀌기 전에 먼저 '선택됨'으로 바꿔 누른 게 바로 보이게 한다. 주소가 바뀌면 원래대로
  const [tapped, setTapped] = useState<OwnerTabKey | 'my' | null>(null);
  useEffect(() => setTapped(null), [pathname]);
  // 탭 화면은 미리 받아 둔다. 누른 뒤 서버를 기다리지 않는다
  useEffect(() => {
    for (const k of ownerTabs) router.prefetch(`/${k}`);
    router.prefetch('/my');
  }, [router]);
  const go = (k: OwnerTabKey | 'my') => {
    if (k === cur) return window.scrollTo(0, 0);
    setTapped(k);
    router.push(`/${k}`);
    window.scrollTo(0, 0);
  };
  // 앱 바: 조금이라도 내리면 아래 선을 그린다
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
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
      <div className="main op-main">
        <header className={`op-appbar ${scrolled ? 'scrolled' : ''}`}>
          <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
          <b className="owner-store">{storeName}</b>
          <span className="grow" />
          {me && <NotificationBell load={loadNotes} markRead={readNotes} go={(l) => router.push(l)} />}
        </header>
        <h1 className="op-title">{isMy ? '마이' : OWNER_TABS[tab]}</h1>
        {isMy || tabOn(tab) ? (
          children
        ) : (
          <div className="card empty" style={{ padding: 32 }}>
            {OWNER_TABS[tab]} 탭은 준비 중이에요.
          </div>
        )}
      </div>

      {/* 아래 탭 (웹에서도 휴대폰처럼 늘 아래 탭) */}
      <nav className="bnav2" style={{ gridTemplateColumns: `repeat(${ownerTabs.length + 1}, 1fr)` }}>
        {ownerTabs.map((k) => (
          <button key={k} className={(tapped ?? cur) === k ? 'on' : ''} onClick={() => go(k)}>
            <Icon name={TAB_ICON[k]} />
            {OWNER_TABS[k]}
            {k === 'notice' && unread > 0 && <span className="bd">{unread > 99 ? '99+' : unread}</span>}
          </button>
        ))}
        <button className={(tapped ?? cur) === 'my' ? 'on' : ''} onClick={() => go('my')}>
          <Icon name="user" />
          마이
        </button>
      </nav>
    </div>
  );
}
