import { NextResponse, type NextRequest } from 'next/server';
import { hasSession } from '@the-besir/web/bff';

/**
 * 같은 portal 코드를 두 사이트로 배포한다.
 * - 점주 사이트(ow.anseongkkakdugi.com, Vercel kkakdugi-owner): 점주 화면. /work 는 직원 사이트로 보낸다
 * - 직원 사이트(work.anseongkkakdugi.com, Vercel kkakdugi-staff, PORTAL_SITE=staff): /work 와 직원 API 만 연다
 * 직원이 점주 화면(로그인 · 주소)에 닿지 않게 하려고 도메인을 나눴다 (2026-12-24).
 */
const STAFF_SITE = process.env.PORTAL_SITE === 'staff';
const STAFF_URL = process.env.STAFF_SITE_URL ?? 'https://work.anseongkkakdugi.com';

const isWork = (p: string) => p === '/work' || p.startsWith('/work/');

/** 직원 로그인(kk_staff)을 따로 본다 */
function work(req: NextRequest, p: string) {
  if (p === '/work/login' || hasSession(req, 'kk_staff')) return NextResponse.next();
  return NextResponse.redirect(new URL('/work/login', req.url));
}

export function proxy(req: NextRequest) {
  const p = req.nextUrl.pathname;

  if (STAFF_SITE) {
    if (p.startsWith('/api/staff/')) return NextResponse.next();
    if (p.startsWith('/api/')) return NextResponse.json({ message: 'Not Found' }, { status: 404 });
    if (!isWork(p)) return NextResponse.redirect(new URL('/work', req.url));
    return work(req, p);
  }

  if (isWork(p)) {
    // 새 도메인 전에 나간 직원 앱 빌드(앱 안에서 ow. 만 연다)는 여기서 그대로 쓴다
    if (/AnseongKkakdugi\/staff/.test(req.headers.get('user-agent') ?? '')) return work(req, p);
    return NextResponse.redirect(`${STAFF_URL}${p}${req.nextUrl.search}`);
  }
  // 로그인 없이 여는 곳: 로그인 화면, 서명 링크(/sign), API(자체 인증)
  if (p.startsWith('/login') || p.startsWith('/sign') || p.startsWith('/api')) return NextResponse.next();
  if (hasSession(req, 'kk_owner')) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = {
  matcher: ['/((?!_next|favicon|icon-|apple-touch-icon|logo-|manifest).*)'],
};
