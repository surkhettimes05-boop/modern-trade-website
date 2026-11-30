export function creatorReferralUrl(slug: string): string {
  return new URL(`/r/${encodeURIComponent(slug)}`, window.location.origin).toString();
}
