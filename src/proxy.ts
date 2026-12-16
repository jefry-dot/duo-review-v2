import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { ENABLE_MULTILANG } from '@/lib/feature-flags';
import { getSupabaseEnv } from '@/lib/supabase/config';

const PROTECTED_PREFIXES = [
  '/home',
  '/review',
  '/translate',
  '/learn',
  '/toefl',
  '/speaking',
  '/reader',
  '/russian-write',
  '/coach',
  '/vocab',
  '/stats',
  '/settings',
];

export async function proxy(request: NextRequest) {
  const { url, anonKey, isConfigured } = getSupabaseEnv();

  // If Supabase is not configured yet, let user reach /login setup screen cleanly
  if (!isConfigured) {
    const pathname = request.nextUrl.pathname;
    if (PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Always call getUser() to refresh & validate session token safely
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));

  if (!user && isProtected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && !ENABLE_MULTILANG && pathname.startsWith('/russian-write')) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/review';
    return NextResponse.redirect(homeUrl);
  }

  if (user && pathname === '/login') {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = '/review';
    return NextResponse.redirect(homeUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
