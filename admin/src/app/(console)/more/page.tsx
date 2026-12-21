'use client';

import Link from 'next/link';
import { HQ_MENU_GROUPS, HQ_MENUS } from '@the-besir/shared';
import { canSeeMenu, menuHref, menuIcon } from '@/lib/menus';
import { Icon, type IconName } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';
import { openConsult } from '@/components/consult-panel';
import { useSkin } from '@/design/skin';
import { badgeText, useBadges } from '@/lib/badges';
import './more-n.css';
import { ConsoleSwitch } from '@/components/top-header';
import { useOption } from '@/design/options';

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
  const skin = useSkin();
  return skin === 'n' ? <MoreN /> : <MoreLegacy />;
}

/** 2차: 왼쪽 메뉴와 같은 줄 모양(아이콘 · 이름 · 회색 배지)을 그룹째 회색 덩어리에 담는다 */
function MoreN() {
  const { me } = useMe();
  const bd = useBadges();
  const mTop = useOption('m_top');
  const groups = HQ_MENU_GROUPS.map((g) => ({ ...g, keys: g.keys.filter((k) => canSeeMenu(me?.access, k)) })).filter((g) => g.keys.length > 0);
  const Row = ({ to, icon, label, n, sub, onClick }: { to?: string; icon: IconName; label: string; n?: number; sub?: boolean; onClick?: () => void }) => {
    const inner = (
      <>
        <Icon name={icon} size={sub ? 18 : 20} />
        <span className="tb-mm-t">{label}</span>
        {n ? <span className="tb-mm-n">{badgeText(n)}</span> : null}
        <Icon name="chevR" size={16} />
      </>
    );
    const cls = `tb-mm-r ${sub ? 'is-sub' : ''}`;
    return to ? (
      <Link href={to} className={cls}>
        {inner}
      </Link>
    ) : (
      <button type="button" className={cls} onClick={onClick}>
        {inner}
      </button>
    );
  };
  return (
    <div className="tb-mm">
      {mTop === 'a' ? (
        <section className="tb-mm-g tb-mm-sw">
          <h2>화면</h2>
          <ConsoleSwitch />
        </section>
      ) : null}
      {groups.map((g) => (
        <section key={g.label || 'top'} className="tb-mm-g">
          {g.label ? <h2>{g.label}</h2> : null}
          <div className="tb-mm-b">
            {g.keys.map((k) => (
              <div key={k}>
                <Row to={menuHref(k)} icon={menuIcon(k)} label={HQ_MENUS[k].label} n={k === 'mkt' ? undefined : bd[k]} />
                {k === 'mkt' && MKT_SUBS.map(([h, ic, l]) => <Row key={h} sub to={h} icon={ic} label={l} n={h === '/mkt/reply' ? bd.mkt : undefined} />)}
                {k === 'ai' && (
                  <>
                    <Row sub to="/ai?focus=1" icon="ask" label="깍두기 문의" />
                    <Row sub icon="consult" label="깍두기 상담" onClick={() => openConsult()} />
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="tb-mm-g">
        <div className="tb-mm-b">
          <Row to="/me" icon="user" label="마이페이지" />
        </div>
      </section>
    </div>
  );
}

function MoreLegacy() {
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
          <Icon name="user" />
          마이페이지
        </Link>
      </div>
    </div>
  );
}
