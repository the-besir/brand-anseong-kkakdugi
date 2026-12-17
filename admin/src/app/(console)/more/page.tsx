'use client';

import Link from 'next/link';
import { HQ_MENU_GROUPS, HQ_MENUS } from '@the-besir/shared';
import { canSeeMenu, menuHref, menuIcon } from '@/lib/menus';
import { Icon, type IconName } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';
import { openConsult } from '@/components/consult-panel';

/** 모바일 하단바 '더보기': 이 계정이 볼 수 있는 메뉴만. */
/** 마케팅 하위 메뉴 (사이드바 SUB_MENUS 와 같은 순서) */
const MKT_SUBS: [string, IconName, string][] = [
  ['/mkt', 'mkt', '분석'],
  ['/mkt/post', 'news', '전 매장 게시물'],
  ['/mkt/reply', 'spk', '댓글 관리'],
  ['/mkt/links', 'open', '매장 링크'],
  ['/mkt/acct', 'lock', '계정 관리'],
];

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
                {k === 'mkt' &&
                  MKT_SUBS.map(([h, ic, l]) => (
                    <Link key={h} href={h} className="nav navsub">
                      <Icon name={ic} />
                      {l}
                    </Link>
                  ))}
                {/* AI 비서 하위 메뉴 (사이드바와 같은 것) */}
                {k === 'ai' && (
                  <>
                    <Link href="/ai?focus=1" className="nav navsub">
                      <Icon name="ask" />
                      깍두기 문의
                    </Link>
                    <button type="button" className="nav navsub" onClick={() => openConsult()}>
                      <Icon name="consult" />
                      깍두기 상담
                    </button>
                  </>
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
