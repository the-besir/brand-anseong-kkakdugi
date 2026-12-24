'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Icon, type IconName } from '@the-besir/ui';
import { BRAND } from '@/lib/brand';
import { useStaff } from '@/lib/staff';

const TABS: [string, string, IconName][] = [
  ['/work', '출퇴근', 'clock'],
  ['/work/log', '내 기록', 'cal'],
  ['/work/my', '마이', 'user'],
];

/** 직원(알바) 앱 틀: 점주 앱과 같은 폭 480 한 단 · 떠 있는 아래 탭 (app/owner-n.css) */
export function StaffShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { me } = useStaff();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => {
    for (const [h] of TABS) router.prefetch(h);
  }, [router]);
  const store = me?.stores.map((s) => s.name).join(' · ') ?? '';

  return (
    <div className="tb on-frame sw-app">
      <header className={`on-top ${scrolled ? 'is-scrolled' : ''}`}>
        <img className="on-logo" src={BRAND.logo} alt={BRAND.name} />
        <span className="on-store">{store}</span>
      </header>
      <main className="on-main">{children}</main>
      <div className="on-bnav-bg" aria-hidden="true" />
      <nav className="on-bnav" aria-label="직원 메뉴">
        {TABS.map(([h, l, ic]) => (
          <button
            key={h}
            type="button"
            className="on-bnav-i"
            aria-current={path === h ? 'page' : undefined}
            onClick={() => (path === h ? window.scrollTo(0, 0) : router.push(h))}
          >
            <span className="on-bnav-ic">
              <Icon name={ic} size={20} />
            </span>
            {l}
          </button>
        ))}
      </nav>
    </div>
  );
}
