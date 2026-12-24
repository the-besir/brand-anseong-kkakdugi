import { NextResponse, type NextRequest } from 'next/server';
import { hasSession } from '@the-besir/web/bff';

/**
 * 로그인하지 않았으면 로그인 화면으로 (서명 링크 /sign 은 로그인 없이 연다).
 * 직원(알바) 화면 /work 는 직원 로그인(kk_staff)을 따로 본다
 */
export function proxy(req: NextRequest) {
  const p = req.nextUrl.pathname;
  if (p === '/work' || p.startsWith('/work/')) {
    if (p === '/work/login' || hasSession(req, 'kk_staff')) return NextResponse.next();
    return NextResponse.redirect(new URL('/work/login', req.url));
  }
  if (hasSession(req, 'kk_owner')) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = {
  matcher: ['/((?!login|sign|api|_next|favicon|icon-|apple-touch-icon|logo-|manifest).*)'],
};
