'use client';

import Link from 'next/link';
import { HQ_MENU_GROUPS, HQ_MENUS } from '@the-besir/shared';
import { canSeeMenu, menuHref, menuIcon } from '@/lib/menus';
import { Icon } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';

/** 모바일 하단바 '더보기': 이 계정이 볼 수 있는 메뉴만. */
export default function MorePage() {
  const { me } = useMe();
  return (
    <div className="col" style={{ gap: 14 }}>
      {HQ_MENU_GROUPS.map((g) => ({ ...g, keys: g.keys.filter((k) => canSeeMenu(me?.access, k)) }))
        .filter((g) => g.keys.length > 0)
        .map((g) => (
          <div key={g.label || 'top'} className="card">
            {g.label && <h3>{g.label}</h3>}
            {g.keys.map((k) => (
              <div key={k}>
                <Link href={menuHref(k)} className="nav">
                  <Icon name={menuIcon(k)} />
                  {HQ_MENUS[k].label}
                </Link>
                {k === 'mkt' && (
                  <Link href="/mkt" className="nav navsub">
                    <Icon name="mkt" />
                    분석
                  </Link>
                )}
                {k === 'mkt' && (
                  <Link href="/mkt/acct" className="nav navsub">
                    <Icon name="lock" />
                    계정 관리
                  </Link>
                )}
              </div>
            ))}
          </div>
        ))}
      <div className="card">
        <Link href="/me" className="nav">
          <Icon name="settings" />
          설정
        </Link>
      </div>
    </div>
  );
}
