'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import './shell-v2-m.css';
import { HQ_MENU_GROUPS, HQ_MENUS, type HqMenuKey } from '@the-besir/shared';
import { Icon, type IconName } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';
import { BRAND } from '@/design/brand';
import type { Skin } from '@/design/skin';
import { badgeText, useBadges } from '@/lib/badges';
import { menuIcon } from '@/lib/menus';
import { menuOn } from '@/lib/phase';
import { openConsult } from './consult-panel';
import { honorific } from './profile-menu';
import { ConsoleSwitch } from './top-header';
import { ME_MENU, ME_SUBS, SIDE_COLLAPSED, SUB_MENUS, currentMenu, greeting, href, subOf } from './shell';
import { orbTap, useWake, wakeOn } from './wake';
import { useOption } from '@/design/options';

const GROUP_FOLDED = 'tb.side.groups';

/** 사이드 메뉴 한 줄. 현재 위치는 옅은 면 + 진한 글자 */
function NavRow({
  icon,
  label,
  on,
  trail,
  badge,
  open,
  sub,
  collapsed,
  to,
  onClick,
}: {
  icon?: IconName;
  label: string;
  on?: boolean;
  /** 현재 화면이 이 메뉴의 아래 단에 있다 (면은 아래 단 줄에만 칠하고, 여기는 글자만 진하게) */
  trail?: boolean;
  badge?: number;
  /** 하위 메뉴가 있는 줄이면 펼침 여부 */
  open?: boolean;
  /** 두 번째 단 */
  sub?: boolean;
  collapsed?: boolean;
  to?: string;
  onClick?: (e: React.MouseEvent) => void;
}) {
  const inner = (
    <>
      {icon ? <Icon name={icon} size={18} /> : null}
      <span className="tb-nav-t">{label}</span>
      {badge ? <span className="tb-nav-n">{badgeText(badge)}</span> : null}
      {open != null ? (
        <span className={`tb-nav-c ${open ? 'is-open' : ''}`}>
          <Icon name="chevD" size={16} />
        </span>
      ) : null}
    </>
  );
  const cls = `tb-nav ${sub ? 'tb-nav-sub' : ''} ${trail ? 'is-trail' : ''}`;
  const cur = on ? ('page' as const) : undefined;
  const tip = collapsed ? label : undefined;
  return to ? (
    <Link href={to} className={cls} aria-current={cur} title={tip} onClick={onClick}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={cls} aria-current={cur} aria-expanded={open} title={tip} onClick={onClick}>
      {inner}
    </button>
  );
}

/**
 * 리뉴얼 틀 (시안 공통): 왼쪽 사이드 메뉴 + 본문.
 * 메뉴 구성 · 권한 · 배지 규칙은 기존 Shell 과 같고 모양만 새로 만든다.
 * 좁은 화면(~860): 왼쪽 메뉴 대신 위 줄(로고 · 알림 · 내 정보) + 아래 탭(기존 앱과 같은 구성) — shell-v2-m.css
 */
export function ShellV2({ children, skin }: { children: ReactNode; skin: Skin }) {
  const pathname = usePathname();
  const { me } = useMe();
  const view = currentMenu(pathname);
  const canSee = (k: HqMenuKey) => menuOn(k) && !!me && (me.access[k] ?? 'NONE') !== 'NONE';
  const isDash = view === 'dash';
  const bd = useBadges();
  useWake();
  const orbLook = useOption('m_orb');
  const mPanel = useOption('m_panel');
  const subNow = view === 'more' || view === 'me' ? undefined : subOf(view, pathname);
  const menu = view === 'more' ? null : view === 'me' ? ME_MENU : (subNow ?? HQ_MENUS[view]);
  const meSub = view === 'me' ? ME_SUBS[pathname.replace(/\/$/, '')] : undefined;
  // 좁은 화면(앱): 아래 탭 화면(홈 · 매출 · 발주 · 더보기)이 아니면 제목 왼쪽에 ‹ 뒤로. 들어온 곳으로, 처음 연 화면이면 더보기로
  const router = useRouter();
  const path = pathname.replace(/\/$/, '') || '/';
  const mBack = !meSub && !BOTTOM_ROOTS.includes(path);
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push('/more');
  };

  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDE_COLLAPSED) === '1');
    } catch {}
  }, []);
  const toggleSide = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(SIDE_COLLAPSED, next ? '1' : '0');
    } catch {}
  };

  // 2차 틀: 그룹 라벨을 눌러 그룹째 접는다. 접은 그룹은 기억하고, 지금 보는 메뉴만 남긴다
  const foldable = skin === 'n';
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      setFolded(JSON.parse(localStorage.getItem(GROUP_FOLDED) ?? '{}'));
    } catch {}
  }, []);
  const foldGroup = (label: string) => {
    const next = { ...folded, [label]: !folded[label] };
    setFolded(next);
    try {
      localStorage.setItem(GROUP_FOLDED, JSON.stringify(next));
    } catch {}
  };

  // 하위 메뉴 펼침. 기본은 그 메뉴 화면일 때만 펼침, 누르면 접었다 편다
  const [subNav, setSubNav] = useState<Partial<Record<HqMenuKey, boolean>>>({});
  const subOpen = (k: HqMenuKey) => subNav[k] ?? view === k;
  const flip = (k: HqMenuKey) => setSubNav((m) => ({ ...m, [k]: !subOpen(k) }));

  const item = (k: HqMenuKey) => {
    const m = HQ_MENUS[k];
    const icon = menuIcon(k);
    if (k === 'ai')
      return (
        <div key={k}>
          <NavRow icon={icon} label={m.label} on={view === k} badge={bd[k]} open={collapsed ? undefined : subOpen(k)} collapsed={collapsed} to={href(k)} onClick={() => flip(k)} />
          {subOpen(k) && !collapsed && (
            <div className="tb-navsub">
              <NavRow sub label="깍두기 문의" to="/ai?focus=1" />
              <NavRow sub label="깍두기 상담" onClick={() => openConsult()} />
            </div>
          )}
        </div>
      );
    const subs = SUB_MENUS[k];
    if (subs)
      return (
        <div key={k}>
          <NavRow
            icon={icon}
            label={m.label}
            on={view === k && (!subOpen(k) || collapsed)}
            trail={view === k}
            badge={subOpen(k) && !collapsed && subs.some((x) => x.badge) ? undefined : bd[k]}
            open={collapsed ? undefined : subOpen(k)}
            collapsed={collapsed}
            to={collapsed ? subs[0].href : undefined}
            onClick={collapsed ? undefined : () => flip(k)}
          />
          {subOpen(k) && !collapsed && (
            <div className="tb-navsub">
              {subs.map((x) => (
                <NavRow key={x.href} sub label={x.label} on={view === k && subNow?.href === x.href} badge={x.badge ? bd[k] : undefined} to={x.href} />
              ))}
            </div>
          )}
        </div>
      );
    return <NavRow key={k} icon={icon} label={m.label} on={view === k} badge={bd[k]} collapsed={collapsed} to={href(k)} />;
  };

  // 제목 줄
  let head: ReactNode;
  if (isDash)
    head = (
      <>
        <p className="tb-page-k">
          {greeting()}
          {me ? `, ${honorific(me.user)}` : ''}
        </p>
        <h1>{BRAND.consoleName}</h1>
      </>
    );
  else if (meSub)
    head = (
      <h1 className="tb-page-back">
        <Link href={meSub.back} aria-label="뒤로">
          <Icon name="chevL" size={20} />
        </Link>
        {meSub.title}
      </h1>
    );
  // 매출은 탭 이름이 설명과 같은 말이라 설명을 뺀다
  else if (view === 'sales') head = <h1>{HQ_MENUS.sales.title}</h1>;
  else
    head = (
      <>
        <h1>{menu?.title ?? '전체 메뉴'}</h1>
        {menu ? <p className="tb-page-s">{menu.sub}</p> : null}
      </>
    );

  return (
    <div className={`tb tb-app is-mp-${mPanel} ${collapsed ? 'is-collapsed' : ''}`}>
      <aside className="tb-side">
        {/* 2차 틀에서만 보인다: 로고와 화면 전환이 헤더 대신 메뉴 맨 위로 온다 */}
        <div className="tb-side-brand">
          <span className="tb-side-logo">
            <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}${BRAND.logo}`} alt={BRAND.name} />
          </span>
          <ConsoleSwitch />
        </div>
        <nav className="tb-side-nav" aria-label="메뉴">
          {HQ_MENU_GROUPS.filter((g) => g.keys.some(canSee)).map((g) => {
            const shut = foldable && !collapsed && !!g.label && !!folded[g.label];
            const keys = g.keys.filter(canSee).filter((k) => !shut || k === view);
            return (
              <div key={g.label || 'top'} className={`tb-navg ${shut ? 'is-shut' : ''}`}>
                {g.label && foldable ? (
                  <button type="button" className="tb-navlab is-btn" aria-expanded={!shut} onClick={() => foldGroup(g.label)}>
                    <span>{g.label}</span>
                    <Icon name="chevD" size={16} />
                  </button>
                ) : g.label ? (
                  <div className="tb-navlab">{g.label}</div>
                ) : null}
                {keys.map(item)}
              </div>
            );
          })}
        </nav>
        <button type="button" className="tb-nav tb-side-fold" onClick={toggleSide} aria-expanded={!collapsed} title={collapsed ? '메뉴 펼치기' : undefined}>
          <Icon name="panel" size={18} />
          <span className="tb-nav-t">{collapsed ? '메뉴 펼치기' : '메뉴 접기'}</span>
        </button>
      </aside>

      <main className="tb-main">
        <header className="tb-page-h">
          <div className={`tb-page-hx ${mBack ? 'has-mback' : ''}`}>
            {mBack ? (
              <button type="button" className="tb-mback" aria-label="뒤로" onClick={goBack}>
                <Icon name="chevL" size={22} />
              </button>
            ) : null}
            <div className="tb-page-ht">{head}</div>
          </div>
          {/* 화면이 제목 줄 오른쪽에 버튼을 둘 자리 (createPortal). 기존 화면과 같은 id */}
          <div id="top-acts" className="tb-page-a" />
        </header>
        {/* 아직 새로 만들지 않은 화면은 기존 스타일로 그려지므로 기존 틀의 이름표(hq-shell · main)를 남긴다 */}
        <div className={`tb-page hq-shell main ${isDash ? 'is-dash' : ''}`}>
          {menuOn(view) ? (
            children
          ) : (
            <div className="card empty" style={{ padding: 40 }}>
              {menu?.label ?? '이 메뉴'}는 2차 기능이에요. 쓰기 시작할 때 켤게요.
            </div>
          )}
        </div>
      </main>

      {/* 좁은 화면 아래 탭: 원본 앱과 같은 자리 · 같은 순서 (홈 · 매출 · 깍두기 · 발주 · 더보기).
       * 가운데 깍두기 구슬은 AI 비서로 가서 바로 말하기 — 앱의 핵심 기능이라 늘 둔다 */}
      <nav className="tb-bnav" aria-label="아래 메뉴">
        {BOTTOM.filter((b) => b.key === 'more' || canSee(b.key)).map((b, _, arr) => {
          const on = b.key === 'more' ? !BOTTOM.some((x) => x.key !== 'more' && x.key === view) : view === b.key;
          const n =
            b.key === 'more'
              ? Object.entries(bd)
                  .filter(([k]) => !BOTTOM.some((x) => x.key === k) && canSee(k as HqMenuKey))
                  .reduce((a, [, v]) => a + (v ?? 0), 0)
              : (bd[b.key] ?? 0);
          const orbHere = canSee('ai') && b.key === arr.find((x) => x.key === 'logi' || x.key === 'more')?.key;
          return (
            <Fragment key={b.key}>
              {orbHere ? (
                <button type="button" className={`tb-bnav-orb is-${orbLook}`} aria-label="깍두기 부르기" onClick={orbTap}>
                  <span className={`orb ${wakeOn() ? 'on' : ''}`} />
                </button>
              ) : null}
              <Link href={b.key === 'more' ? '/more' : href(b.key)} className="tb-bnav-i" aria-current={on ? 'page' : undefined}>
                <span className="tb-bnav-ic">
                  <Icon name={b.key === 'more' ? 'more' : menuIcon(b.key)} size={22} />
                  {n ? <span className="tb-bnav-n">{badgeText(n)}</span> : null}
                </span>
                {b.label}
              </Link>
            </Fragment>
          );
        })}
      </nav>
    </div>
  );
}

/** 아래 탭 화면: 뒤로 버튼을 두지 않는다 */
const BOTTOM_ROOTS = ['/', '/sales', '/logi', '/more'];

const BOTTOM: { key: HqMenuKey | 'more'; label: string }[] = [
  { key: 'dash', label: '홈' },
  { key: 'sales', label: '매출' },
  { key: 'logi', label: '발주' },
  { key: 'more', label: '더보기' },
];
