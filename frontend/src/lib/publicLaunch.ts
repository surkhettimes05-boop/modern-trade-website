// Vercel preview and production use the same public launch gates so a preview
// represents the customer experience that would ship to production.
export function isBrowseOnly(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview' || env.PASALHO_BROWSE_ONLY === 'true';
}

export function isMembershipPortalEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEXT_PUBLIC_ENABLE_MEMBERSHIP === 'true';
}

export function isCreatorPortalEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEXT_PUBLIC_ENABLE_CREATOR_PORTAL === 'true';
}

export function isClosedCustomerRoute(
  pathname: string,
  env: NodeJS.ProcessEnv = process.env,
  webCheckoutEnabled = false,
): boolean {
  if (pathname === '/founders') return false;
  if (webCheckoutEnabled && /^\/(?:checkout|account)(?:\/|$)/.test(pathname)) return false;
  if (isMembershipPortalEnabled(env) && /^\/account(?:\/|$)/.test(pathname)) return false;
  if (isMembershipPortalEnabled(env) && /^\/membership(?:\/|$)/.test(pathname)) return false;
  if (isCreatorPortalEnabled(env) && /^\/creator(?:\/|$)/.test(pathname)) return false;
  if (isCreatorPortalEnabled(env) && /^\/r(?:\/|$)/.test(pathname)) return false;
  return /^\/(?:checkout|account|membership|creator|founders|loyalty|r)(?:\/|$)/.test(pathname);
}

// Staff pages must remain reachable in production preview mode. They redirect
// unauthenticated users to staff sign-in, and the backend enforces staff auth,
// CSRF and capabilities before processing any management mutation.
export function isStaffManagementRoute(pathname: string): boolean {
  return /^\/(?:admin|operations|staff-login)(?:\/|$)/.test(pathname);
}

// Manual WhatsApp requests are prepared entirely in the browser. Keep every
// customer API mutation blocked; only staff-authenticated API routes pass.
export function isStaffManagementApi(pathname: string): boolean {
  return (
    /^\/api\/(?:admin|operations-auth|creators|creator-payouts)(?:\/|$)/.test(pathname) ||
    /^\/api\/web-orders\/[^/]+\/(?:status|payment-status|cancel|cod-settlement|fulfillment\/assign)$/.test(
      pathname,
    )
  );
}

export function shouldBlockBrowseOnlyMutation(
  pathname: string,
  method: string,
  env: NodeJS.ProcessEnv = process.env,
  webCheckoutEnabled = false,
): boolean {
  const webCheckoutApi = isWebCheckoutApi(pathname, method);
  const membershipApi = isMembershipPortalEnabled(env) &&
    method === 'POST' && pathname === '/api/membership/enroll';
  const membershipAuthApi = isMembershipPortalEnabled(env) &&
    method === 'POST' && /^\/api\/auth\/(?:google|logout)$/.test(pathname);
  const creatorPortalApi = isCreatorPortalEnabled(env) &&
    method === 'POST' &&
    /^\/api\/creator-portal\/(?:google|logout)$/.test(pathname);
  return pathname.startsWith('/api/') &&
    !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
    !isStaffManagementApi(pathname) &&
    !(webCheckoutEnabled && webCheckoutApi) &&
    !membershipApi &&
    !membershipAuthApi &&
    !creatorPortalApi;
}

export function isWebCheckoutApi(pathname: string, method: string): boolean {
  return (
    (method === 'POST' &&
      /^\/api\/(?:auth\/(?:google|logout)|customer-pricing\/web\/(?:prices|quotes)|checkout\/(?:cart\/validate|delivery-quote|cod)|shopping-cart|addresses|consent\/(?:grant|withdraw|data-request))$/.test(
        pathname,
      ) || /^\/api\/addresses\/customer\/[0-9a-f-]+\/default\/[0-9a-f-]+$/i.test(pathname)) ||
    (method === 'PUT' &&
      /^\/api\/(?:shopping-cart\/[0-9a-f-]+\/items|addresses\/[0-9a-f-]+)$/i.test(pathname)) ||
    (method === 'DELETE' && /^\/api\/addresses\/[0-9a-f-]+$/i.test(pathname))
  );
}
