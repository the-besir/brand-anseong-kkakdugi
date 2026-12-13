'use client';

import { usePathname, useRouter } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';
import { Icon, ThemeButton, type IconName } from '@the-besir/ui';

const TAB_ICON: Record<OwnerTabKey, IconName> = {
  home: 'home',
  order: 'logi',
  sales: 'sales',
  news: 'news',
  more: 'more',
};

const href = (k: OwnerTabKey) => (k === 'home' ? '/' : `/${k}`);

/** 점주 포털 레이아웃: 상단 제목 + 하단 탭 5개. */
export function OwnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const seg = pathname.split('/')[1];
  const tab: OwnerTabKey = seg && seg in OWNER_TABS ? (seg as OwnerTabKey) : 'home';

  return (
    <div className="app owner">
      <main className="main">
        <div className="top">
          <div>
            <div className="hi">안성깍두기 점주</div>
            <h1>{OWNER_TABS[tab]}</h1>
          </div>
          <div className="grow" />
          <ThemeButton />
        </div>
        {children}
      </main>
      <nav className="bnav2">
        {(Object.keys(OWNER_TABS) as OwnerTabKey[]).map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => router.push(href(k))}>
            <Icon name={TAB_ICON[k]} />
            {OWNER_TABS[k]}
          </button>
        ))}
      </nav>
    </div>
  );
}
