import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { isFounderReferral, isBrowseOnly, isClosedCustomerRoute, isStaffManagementApi, isWebCheckoutApi, shouldBlockBrowseOnlyMutation } from './lib/publicLaunch';
import { getWebCheckoutEnabled } from './lib/webCheckoutStatus';

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (/^\/(?:membership|founders|loyalty)(?:\/|$)/.test(pathname)) {
    return NextResponse.redirect(new URL('/launch-info', request.url), 307);
  }
  if (!isBrowseOnly()) return NextResponse.next();

  // Only the opted-in campaign link is public. Keep creator accounts and checkout closed.
  if (request.method === 'GET' && isFounderReferral(pathname, request.nextUrl.searchParams)) {
    return NextResponse.next();
  }

  const needsCheckoutStatus = /^\/(?:checkout|account)(?:\/|$)/.test(pathname) ||
    (isWebCheckoutApi(pathname, request.method) && !isStaffManagementApi(pathname));
  const webCheckoutEnabled = needsCheckoutStatus ? await getWebCheckoutEnabled() : false;

  if (shouldBlockBrowseOnlyMutation(pathname, request.method, process.env, webCheckoutEnabled)) {
    return NextResponse.json({
      code: 'CATALOG_ONLY',
      error: 'Website checkout and customer account changes are currently unavailable. You can prepare a WhatsApp order request.',
    }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  if (isClosedCustomerRoute(pathname, process.env, webCheckoutEnabled)) {
    return NextResponse.redirect(new URL('/launch-info', request.url), 307);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|webp|svg|ico|woff2)$).*)'],
};
