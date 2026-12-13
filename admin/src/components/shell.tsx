'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { HQ_MENU_GROUPS, HQ_MENUS, type HqMenuKey } from '@the-besir/shared';
import { Icon, type IconName } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';

const href = (k: HqMenuKey) => (k === 'dash' ? '/' : `/${k}`);

function currentMenu(pathname: string): HqMenuKey | 'more' {
  const seg = pathname.split('/')[1];
  if (!seg) return 'dash';
  if (seg === 'more') return 'more';
  return (seg in HQ_MENUS ? seg : 'dash') as HqMenuKey;
}

function greeting() {
  const hr = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false }).format(new Date()),
  ) % 24;
  if (hr < 6) return '늦은 밤이에요';
  if (hr < 11) return '좋은 아침이에요';
  if (hr < 14) return '점심 맛있게 드세요';
  if (hr < 18) return '좋은 오후예요';
  return '오늘도 수고 많으셨어요';
}

/** 기존 본사앱 레이아웃: 왼쪽 사이드바 + 본문, 좁은 화면에서는 하단바. */
export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useMe();
  const view = currentMenu(pathname);
  // 권한이 없는 메뉴는 숨긴다. 서버도 같은 규칙으로 막는다
  const canSee = (k: HqMenuKey) => !!me && (me.access[k] ?? 'NONE') !== 'NONE';
  const isDash = view === 'dash';
  const menu = view === 'more' ? null : HQ_MENUS[view];
  const bottom: { key: HqMenuKey | 'more'; label: string; icon: IconName }[] = [
    { key: 'dash', label: '홈', icon: 'dash' },
    { key: 'sales', label: '매출', icon: 'sales' },
    { key: 'approvals', label: '승인함', icon: 'approvals' },
    { key: 'logi', label: '발주', icon: 'logi' },
    { key: 'more', label: '더보기', icon: 'more' },
  ];
  const inBottom = bottom.some((b) => b.key === view);

  return (
    <div className="app with-top">
      <aside className="side">
        <div className="brand">
          <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
          <div>
            <b>깍두기 비서</b>
            <small>안성깍두기 본사</small>
          </div>
        </div>
        {HQ_MENU_GROUPS.filter((g) => g.keys.some(canSee)).map((g) => (
          <div key={g.label || 'top'}>
            {g.label && <div className="navlab">{g.label}</div>}
            {g.keys.filter(canSee).map((k) => (
              <Link key={k} href={href(k)} className={`nav ${view === k ? 'on' : ''}`}>
                <Icon name={k as IconName} />
                {HQ_MENUS[k].label}
              </Link>
            ))}
          </div>
        ))}
        <div className="sidefoot" />
      </aside>

      <main className={`main ${isDash ? 'is-dash' : ''}`}>
        <div className="top">
          <div>
            {isDash ? (
              <>
                <div className="hi">
                  {greeting()}
                  {me ? `, ${me.user.name}님` : ''}
                </div>
                <h1>안성깍두기 본사</h1>
              </>
            ) : (
              <>
                <h1>{menu?.title ?? '전체 메뉴'}</h1>
                {menu && <div className="sub">{menu.sub}</div>}
              </>
            )}
          </div>
          <div className="grow" />
        </div>
        {children}
      </main>

      <nav className="bnav2">
        {bottom.map((b) => (
          <button
            key={b.key}
            className={view === b.key || (b.key === 'more' && !inBottom) ? 'on' : ''}
            onClick={() => router.push(b.key === 'more' ? '/more' : href(b.key))}
          >
            <Icon name={b.icon} />
            {b.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
