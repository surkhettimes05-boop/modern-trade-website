// Vercel preview and production use the same public launch gates so a preview
// represents the customer experience that would ship to production.
export function isBrowseOnly(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview' || env.PASALHO_BROWSE_ONLY === 'true';
}

export function isCreatorPortalEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEXT_PUBLIC_ENABLE_CREATOR_PORTAL === 'true';
}

export function isFounderReferral(path: string, query: URLSearchParams, env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true' &&
    env.PASALHO_PREOPEN_FOUNDERS === 'true' &&
    /^\/r\/[a-z0-9][a-z0-9-]{1,47}\/?$/.test(path) &&
    query.getAll('next').length === 1 && query.get('next') === '/founding-1000';
}

export function isClosedCustomerRoute(
  pathname: string,
  env: NodeJS.ProcessEnv = process.env,
  webCheckoutEnabled = false,
): boolean {
  if (webCheckoutEnabled && /^\/(?:checkout|account)(?:\/|$)/.test(pathname)) return false;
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
    /^\/api\/(?:admin|operations-auth|creators|creator-payouts|pos|shifts)(?:\/|$)/.test(pathname) ||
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
  // Explicit opt-in permits founder signup before online ordering opens.
  if (method === 'POST' && env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true'
    && env.PASALHO_PREOPEN_FOUNDERS === 'true'
    && ['/api/auth/google','/api/auth/logout','/api/founders/join'].includes(pathname)) return false;
  if (pathname === '/api/founders/join' && method === 'POST') {
    return !(webCheckoutEnabled && env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true');
  }
  const webCheckoutApi = isWebCheckoutApi(pathname, method);
  const creatorPortalApi = isCreatorPortalEnabled(env) &&
    method === 'POST' &&
    /^\/api\/creator-portal\/(?:google|logout)$/.test(pathname);
  return pathname.startsWith('/api/') &&
    !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
    !(pathname === '/api/web-vitals' && method === 'POST') &&
    !isStaffManagementApi(pathname) &&
    !(webCheckoutEnabled && webCheckoutApi) &&
    !creatorPortalApi;
}

export function isWebCheckoutApi(pathname: string, method: string): boolean {
  return (
    (method === 'POST' && pathname === '/api/founders/join') ||
    (method === 'POST' &&
      /^\/api\/(?:auth\/(?:google|logout)|customer-pricing\/web\/(?:prices|quotes)|checkout\/(?:cart\/validate|delivery-quote|cod)|shopping-cart(?:\/merge-browser)?|addresses|consent\/(?:grant|withdraw|data-request)|customer\/support\/tickets)$/.test(
        pathname,
      ) || /^\/api\/(?:addresses\/customer\/[0-9a-f-]+\/default\/[0-9a-f-]+|customer\/support\/tickets\/[0-9a-f-]+\/messages)$/i.test(pathname)) ||
    (method === 'POST' && /^\/api\/customer\/orders\/[0-9a-f-]+\/feedback$/i.test(pathname)) ||
    (method === 'PUT' &&
      /^\/api\/(?:shopping-cart\/[0-9a-f-]+\/items|addresses\/[0-9a-f-]+)$/i.test(pathname)) ||
    (method === 'DELETE' && /^\/api\/addresses\/[0-9a-f-]+$/i.test(pathname))
  );
}
