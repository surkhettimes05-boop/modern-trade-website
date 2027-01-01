export function creatorReferralUrl(slug: string): string {
  return new URL(`/r/${encodeURIComponent(slug)}?next=/founding-1000`, window.location.origin).toString();
}
