'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';
import { homeTab, ownerTabs, tabOn } from '@/lib/phase';
import { Icon, NotificationBell, type IconName, type NotificationItem } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { BRAND, storeShort } from '@/lib/brand';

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
 * 점주 앱 레이아웃 (2차, 2026-12-21): 웹에서도 휴대폰처럼 폭 480 한 단(.on-frame, app/owner-n.css).
 * 위 줄 56(로고 · 매장 이름 · 알림), 아래 탭. 화면마다 큰 제목(24)을 둔다 — 본사 폰 화면과 같은 규칙. 프로필 기능(새로고침 · 비밀번호 · 로그아웃 …)은 '마이'(/my) 화면.
 */
export function OwnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useMe();
  const storeName = me?.stores.map((s) => storeShort(s.name)).join(' · ') ?? '';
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
    <div className="tb on-frame">
      <header className={`on-top ${scrolled ? 'is-scrolled' : ''}`}>
        <img className="on-logo" src={BRAND.logo} alt={BRAND.name} />
        <span className="on-store">{storeName}</span>
        {me && <NotificationBell load={loadNotes} markRead={readNotes} go={(l) => router.push(l)} />}
      </header>
      <main className="on-main">
        {isMy || tabOn(tab) ? children : <p className="on-empty">{OWNER_TABS[tab]} 탭은 준비 중이에요.</p>}
      </main>

      {/* 아래 탭 (웹에서도 휴대폰처럼 늘 아래 탭). 바닥에서 띄운 흰 막대, 고른 칸은 회색 면 */}
      <div className="on-bnav-bg" aria-hidden="true" />
      <nav className="on-bnav" aria-label="점주 메뉴">
        {[...ownerTabs, 'my' as const].map((k) => (
          <button
            key={k}
            type="button"
            className="on-bnav-i"
            aria-current={(tapped ?? cur) === k ? 'page' : undefined}
            onClick={() => go(k)}
          >
            <span className="on-bnav-ic">
              <Icon name={k === 'my' ? 'user' : TAB_ICON[k]} size={20} />
              {k === 'notice' && unread > 0 && <span className="on-bnav-n">{unread > 99 ? '99+' : unread}</span>}
            </span>
            {k === 'my' ? '마이' : OWNER_TABS[k]}
          </button>
        ))}
      </nav>
    </div>
  );
}
