import { isBrowseOnly } from './publicLaunch';

// The backend admin flag is the authority in preview and production. A failed
// status request keeps checkout closed, including during a backend outage.
export async function getWebCheckoutEnabled(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_PRELAUNCH_LOCK === 'true') return false;
  if (!isBrowseOnly(env)) return true;
  const rawBase = env.API_URL || env.NEXT_PUBLIC_API_URL;
  if (!rawBase) return false;
  try {
    const base = new URL(rawBase);
    if (!['http:', 'https:'].includes(base.protocol) ||
        (env.VERCEL_ENV && base.protocol !== 'https:')) return false;
    const response = await fetch(new URL('/api/public/checkout-status', base), {
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return false;
    const body: unknown = await response.json();
    return Boolean(body && typeof body === 'object' && (body as { enabled?: unknown }).enabled === true);
  } catch {
    return false;
  }
}
