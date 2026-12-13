import { getSessionCookie } from 'better-auth/cookies';
import { NextResponse, type NextRequest } from 'next/server';
import { isPublicPath } from '@/lib/auth/paths';

/**
 * Optimistic first gate (Next.js `proxy`): a request without a session cookie never reaches a
 * private page; it is sent to /login and returns to the original URL afterwards (BR-01.6).
 * This is NOT the security boundary: every page and Server Action re-validates the session and
 * membership against the database (guards in features/members/session.ts, services).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname) || getSessionCookie(request)) return NextResponse.next();

  const login = new URL('/login', request.url);
  if (pathname !== '/') login.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Skip Next internals and static files.
  matcher: ['/((?!_next/static|_next/image|favicon[.]ico|.*[.].*).*)'],
};
