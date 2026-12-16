import 'server-only';

import { cache } from 'react';
import { mapCategory, mapProduct, type Campaign, type Offer, type Product, type Store, type StorefrontCategory } from '@/lib/catalog';
import { configuredServerApiUrl } from '@/lib/serverApiUrl';

type CatalogData = { products: Product[]; productsAvailable: boolean; categories: StorefrontCategory[]; stores: Store[]; offers: Offer[]; campaigns: Campaign[] };
type PublicRows<T> = { rows: T[]; available: boolean };

function apiBaseUrl() {
  try {
    const url = configuredServerApiUrl();
    if (!url) return null;
    return url.hostname === 'api.example.com' ? null : url;
  } catch {
    return null;
  }
}

async function fetchPublic<T>(path: string): Promise<PublicRows<T>> {
  // Preview only the published campaign feed. Admin and commerce requests keep their own backend.
  const isCampaignPreview = process.env.VERCEL_ENV === 'preview' && path === 'campaigns?channel=WEB';
  const base = isCampaignPreview ? new URL('https://www.khaacho.com') : apiBaseUrl();
  if (!base) return { rows: [], available: false };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(new URL(`/api/public/${path}`, base), {
        // Public listing prices are indicative. Checkout obtains a fresh server
        // quote, so short-lived caching avoids repeated catalogue reads. Store
        // contact fields and scheduled campaigns must be read fresh.
        ...((path === 'stores' || path.startsWith('campaigns?')) ? { cache: 'no-store' as const } : { next: { revalidate: 120 } }),
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(5_000),
      });
      if (response.ok) {
        const value: unknown = await response.json();
        return Array.isArray(value)
          ? { rows: value as T[], available: true }
          : { rows: [], available: false };
      }
      // Retrying a rate limit or another client error amplifies the failure.
      if (response.status < 500) return { rows: [], available: false };
    } catch {
      // A transient catalog failure should not turn valid product URLs into 404s.
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
  }
  return { rows: [], available: false };
}

export const getCatalog = cache(async (): Promise<CatalogData> => {
  const [productResult, categoryResult, storeResult, offerResult, campaignResult] = await Promise.all([
    fetchPublic<Record<string, unknown>>('products?limit=2500'),
    fetchPublic<Record<string, unknown>>('categories'),
    fetchPublic<Store>('stores'),
    fetchPublic<Offer>('offers'),
    fetchPublic<Campaign>('campaigns?channel=WEB'),
  ]);
  const products = productResult.rows.map(mapProduct).filter((product) => product.price > 0);
  const categories = categoryResult.rows.map(mapCategory);
  return { products, productsAvailable: productResult.available, categories, stores: storeResult.rows, offers: offerResult.rows, campaigns: campaignResult.rows };
});

export const getProductBySlug = cache(async (slug: string) => {
  const { products } = await getCatalog();
  return products.find((product) => product.slug === slug) || null;
});

export const getCategoryBySlug = cache(async (slug: string) => {
  const { categories } = await getCatalog();
  return categories.find((category) => category.slug === slug) || null;
});
