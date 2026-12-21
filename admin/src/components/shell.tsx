'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { HQ_MENU_GROUPS, HQ_MENUS, type HqMenuKey } from '@the-besir/shared';
import { menuOn } from '@/lib/phase';
import { Icon, type IconName } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';
import { badgeText, useBadges } from '@/lib/badges';
import { menuIcon } from '@/lib/menus';
import { openConsult } from './consult-panel';
import { honorific } from './profile-menu';
import { orbTap, useWake, wakeOn } from './wake';

export const SIDE_COLLAPSED = 'hq.sideCollapsed';

/** 마이페이지(/me): 메뉴 권한과 상관없이 누구나. 헤더 프로필 버튼을 누르면 온다 */
export const ME_MENU = { label: '마이페이지', title: '마이페이지', sub: '내 정보 · 휴대폰 권한 · 알림 · 깍두기' };
/** 마이페이지 하위 화면: 위 제목 줄에 제목과 ‹ 뒤로를 함께 (화면 안에 제목 · 뒤로 줄을 또 두지 않는다) */
export const ME_SUBS: Record<string, { title: string; back: string }> = {
  '/me/account': { title: '내 정보', back: '/me' },
  '/me/perms': { title: '휴대폰 권한', back: '/me' },
  '/me/notify': { title: '알림', back: '/me' },
  '/me/ai': { title: '깍두기 (AI 비서)', back: '/me' },
  '/me/connect': { title: 'AI 연결', back: '/me' },
  '/me/voice': { title: '음성 설정', back: '/me/ai' },
  '/me/usage': { title: 'AI 사용량', back: '/me/ai' },
};

export const href = (k: HqMenuKey) => (k === 'dash' ? '/' : `/${k}`);

/**
 * 메뉴 아래 하위 메뉴 (주소가 그 아래면 제목 · 설명도 이걸로). exact 면 그 주소일 때만.
 * 하위 메뉴가 있는 메뉴는 눌러서 접었다 편다. badge 를 주면 그 메뉴의 배지를 펼쳤을 때 이 하위 메뉴에 단다(접으면 위 메뉴에)
 */
export const SUB_MENUS: Partial<
  Record<
    HqMenuKey,
    { href: string; label: string; title: string; sub: string; icon: IconName; exact?: boolean; badge?: boolean }[]
  >
> = {
  mkt: [
    {
      href: '/mkt',
      exact: true,
      label: '분석',
      title: '마케팅 분석',
      sub: '네이버 플레이스 리뷰 · 인스타 · 스레드 · 카카오톡',
      icon: 'mkt',
    },
    { href: '/mkt/post', label: '전 매장 게시물', title: '전 매장 게시물', sub: '인스타 · 스레드 게시물 올리기 · 예약', icon: 'news' },
    // 마케팅 배지 = 답글 안 단 리뷰 · 댓글(30일)이라 댓글 관리에 단다
    { href: '/mkt/reply', label: '댓글 관리', title: 'AI 댓글 관리', sub: '리뷰 · 댓글 모아 보기와 AI 답글', icon: 'spk', badge: true },
    { href: '/mkt/links', label: '매장 링크', title: '매장 링크', sub: '매장별 네이버 · 인스타 · 블로그 · 카카오 · 스레드 링크', icon: 'open' },
    {
      href: '/mkt/acct',
      label: '계정 관리',
      title: '마케팅 계정 관리',
      sub: '네이버 · 인스타 · 스레드 · 카카오 · 제때 계정과 공식 토큰',
      icon: 'lock',
    },
  ],
};
export const subOf = (k: HqMenuKey, pathname: string) =>
  SUB_MENUS[k]?.find((x) => pathname === x.href || (!x.exact && pathname.startsWith(`${x.href}/`)));

export function currentMenu(pathname: string): HqMenuKey | 'more' | 'me' {
  const seg = pathname.split('/')[1];
  if (!seg) return 'dash';
  if (seg === 'more' || seg === 'me') return seg;
  return (seg in HQ_MENUS ? seg : 'dash') as HqMenuKey;
}

export function greeting() {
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
  // 하단 탭을 누르면 화면이 바뀌기 전에 먼저 '선택됨'으로 바꿔 누른 게 바로 보이게 한다. 주소가 바뀌면 원래대로
  const [tapped, setTapped] = useState<HqMenuKey | 'more' | 'me' | null>(null);
  useEffect(() => setTapped(null), [pathname]);
  const navView = tapped ?? view;
  // 권한이 없는 메뉴는 숨긴다. 서버도 같은 규칙으로 막는다
  // 2차 기능 메뉴(계약서 · 회계)는 NEXT_PUBLIC_PHASE2=on 일 때만
  const canSee = (k: HqMenuKey) => menuOn(k) && !!me && (me.access[k] ?? 'NONE') !== 'NONE';
  const isDash = view === 'dash';
  const bd = useBadges();
  useWake();
  const subNow = view === 'more' || view === 'me' ? undefined : subOf(view, pathname);
  const menu = view === 'more' ? null : view === 'me' ? ME_MENU : (subNow ?? HQ_MENUS[view]);
  const meSub = view === 'me' ? ME_SUBS[pathname.replace(/\/$/, '')] : undefined;
  const bottom: { key: HqMenuKey | 'more'; label: string; icon: IconName }[] = [
    { key: 'dash', label: '홈', icon: 'dash' },
    { key: 'sales', label: '매출', icon: 'sales' },
    { key: 'logi', label: '발주', icon: 'logi' },
    { key: 'more', label: '더보기', icon: 'more' },
  ];
  const inBottom = bottom.some((b) => b.key === navView);
  // 하단 탭 화면은 미리 받아 둔다(왼쪽 메뉴의 Link 처럼). 누른 뒤 서버를 기다리지 않는다
  useEffect(() => {
    for (const b of bottom) router.prefetch(b.key === 'more' ? '/more' : href(b.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);
  // 사이드바 접힘 상태. 기본은 펼침이고, 접으면 브라우저에 기억해 둔다
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDE_COLLAPSED) === '1');
    } catch {}
  }, []);
  // 제목 영역 배경은 본문이 그 아래로 스크롤될 때만 깐다. 평소에 깔면 사이드바 쪽 바탕과 경계가 보인다
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // AI 비서는 기존 앱처럼 펼쳐서 '깍두기 문의' · '깍두기 상담'을 보인다. 기본은 AI 비서 화면일 때만 펼침
  const [aiNav, setAiNav] = useState<boolean | null>(null);
  const aiOpen = aiNav ?? view === 'ai';
  // 하위 메뉴가 있는 메뉴(마케팅)의 펼침. 기본은 그 메뉴 화면일 때만 펼침, 누르면 접었다 편다
  const [subNav, setSubNav] = useState<Partial<Record<HqMenuKey, boolean>>>({});
  const subOpen = (k: HqMenuKey) => subNav[k] ?? view === k;

  const toggleSide = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(SIDE_COLLAPSED, next ? '1' : '0');
    } catch {}
  };

  return (
    <div className={`app with-top hq-shell ${collapsed ? 'side-collapsed' : ''}`}>
      {/* 사이드바는 overflow 로 잘리므로 버튼은 밖에 두고 오른쪽 가장자리 가운데에 고정한다 */}
      <button
        type="button"
        className="side-toggle"
        onClick={toggleSide}
        title={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
        aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
        aria-expanded={!collapsed}
      >
        <Icon name="chevL" size={14} />
      </button>
      <aside className="side">
        {HQ_MENU_GROUPS.filter((g) => g.keys.some(canSee)).map((g) => (
          <div key={g.label || 'top'}>
            {g.label && <div className="navlab">{g.label}</div>}
            {g.keys.filter(canSee).map((k) =>
              k === 'ai' ? (
                <div key={k}>
                  <Link
                    href={href(k)}
                    className={`nav ${navView === k ? 'on' : ''}`}
                    title={collapsed ? HQ_MENUS[k].label : undefined}
                    onClick={() => setAiNav(!aiOpen)}
                  >
                    <Icon name={menuIcon(k)} />
                    <span className="navtx">{HQ_MENUS[k].label}</span>
                    {bd[k] ? <span className="bd">{badgeText(bd[k])}</span> : null}
                    {!collapsed && (
                      <span className="mut" style={{ marginLeft: 'auto', fontSize: 11 }}>
                        {aiOpen ? '▲' : '▼'}
                      </span>
                    )}
                  </Link>
                  {aiOpen && (
                    <>
                      <Link href="/ai?focus=1" className="nav navsub" title={collapsed ? '깍두기 문의' : undefined}>
                        <Icon name="ask" />
                        <span className="navtx">깍두기 문의</span>
                      </Link>
                      <button type="button" className="nav navsub" title={collapsed ? '깍두기 상담' : undefined} onClick={() => openConsult()}>
                        <Icon name="consult" />
                        <span className="navtx">깍두기 상담</span>
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div key={k}>
                  {SUB_MENUS[k] ? (
                    // 하위 메뉴가 있으면 위 메뉴는 접었다 펴기만. 접혀 있을 때 그 안 화면이면 위 메뉴를 선택으로 보인다
                    <button
                      type="button"
                      className={`nav ${navView === k && !subOpen(k) ? 'on' : ''}`}
                      title={collapsed ? HQ_MENUS[k].label : undefined}
                      aria-expanded={subOpen(k)}
                      onClick={() => setSubNav((m) => ({ ...m, [k]: !subOpen(k) }))}
                    >
                      <Icon name={menuIcon(k)} />
                      <span className="navtx">{HQ_MENUS[k].label}</span>
                      {bd[k] && !(subOpen(k) && SUB_MENUS[k]?.some((x) => x.badge)) ? (
                        <span className="bd">{badgeText(bd[k])}</span>
                      ) : null}
                      {!collapsed && (
                        <span className="mut" style={{ marginLeft: bd[k] && !subOpen(k) ? 6 : 'auto', fontSize: 11 }}>
                          {subOpen(k) ? '▲' : '▼'}
                        </span>
                      )}
                    </button>
                  ) : (
                    <Link
                      href={href(k)}
                      className={`nav ${navView === k ? 'on' : ''}`}
                      title={collapsed ? HQ_MENUS[k].label : undefined}
                    >
                      <Icon name={menuIcon(k)} />
                      <span className="navtx">{HQ_MENUS[k].label}</span>
                      {bd[k] ? <span className="bd">{badgeText(bd[k])}</span> : null}
                    </Link>
                  )}
                  {subOpen(k) &&
                    SUB_MENUS[k]?.map((x) => (
                      <Link
                        key={x.href}
                        href={x.href}
                        className={`nav navsub ${view === k && subNow?.href === x.href ? 'on' : ''}`}
                        title={collapsed ? x.label : undefined}
                      >
                        <Icon name={x.icon} />
                        <span className="navtx">{x.label}</span>
                        {x.badge && bd[k] ? <span className="bd">{badgeText(bd[k])}</span> : null}
                      </Link>
                    ))}
                </div>
              ),
            )}
          </div>
        ))}
        <div className="sidefoot" />
      </aside>

      <main className={`main ${isDash ? 'is-dash' : ''} ${scrolled ? 'scrolled' : ''}`}>
        <div className="top">
          <div>
            {isDash ? (
              <>
                <div className="hi">
                  {greeting()}
                  {me ? `, ${honorific(me.user)}` : ''}
                </div>
                <h1>안성깍두기 본사</h1>
              </>
            ) : (
              <>
                {meSub ? (
                  <h1 className="top-back">
                    <Link href={meSub.back} aria-label="뒤로" className="top-back-btn">
                      <Icon name="chevL" size={22} />
                    </Link>
                    {meSub.title}
                  </h1>
                ) : (
                  <>
                    <h1>{menu?.title ?? '전체 메뉴'}</h1>
                    {menu && <div className="sub">{menu.sub}</div>}
                  </>
                )}
              </>
            )}
          </div>
          <div className="grow" />
          {/* 화면이 제목 줄 오른쪽에 버튼을 둘 자리 (AI 비서 승인함 등, createPortal) */}
          <div id="top-acts" className="topacts" />
        </div>
        {menuOn(view) ? (
          children
        ) : (
          <div className="card empty" style={{ padding: 40 }}>
            {menu?.label ?? '이 메뉴'}는 2차 기능이에요. 쓰기 시작할 때 켤게요.
          </div>
        )}
      </main>

      <nav className="bnav2">
        {bottom.filter((b) => b.key === 'more' || canSee(b.key)).map((b, _, arr) => (
          <Fragment key={b.key}>
          {/* 기존 앱 하단바 가운데 깍두기 구슬: AI 비서로 가서 바로 말하기 (켜져 있으면 빛남) */}
          {canSee('ai') && b.key === arr.find((x) => x.key === 'logi' || x.key === 'more')?.key && (
            <button className="orbbtn" aria-label="깍두기" onClick={orbTap}>
              <span className={`orb ${wakeOn() ? 'on' : ''}`} />
            </button>
          )}
          <button
            className={navView === b.key || (b.key === 'more' && !inBottom) ? 'on' : ''}
            onClick={() => {
              if (b.key === view) return;
              setTapped(b.key);
              router.push(b.key === 'more' ? '/more' : href(b.key));
            }}
          >
            <Icon name={b.icon} />
            {b.label}
            {(() => {
              // 더보기: 하단바에 없는 메뉴의 건수를 합쳐 보여 준다
              const n = b.key === 'more' ? Object.entries(bd).filter(([k]) => !bottom.some((x) => x.key === k) && canSee(k as HqMenuKey)).reduce((a, [, v]) => a + v, 0) : bd[b.key] ?? 0;
              return n ? <span className="bd">{badgeText(n)}</span> : null;
            })()}
          </button>
          </Fragment>
        ))}
      </nav>
    </div>
  );
}
