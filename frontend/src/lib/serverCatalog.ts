import 'server-only';

import { cache } from 'react';
import { mapCategory, productForSlug, publishedProducts, type Campaign, type Offer, type Product, type Store, type StorefrontCategory } from '@/lib/catalog';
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

// Do not let an optional promotional feed hold up the storefront through
// the longer retry window used to resolve real product links.
const promotionBudget = { attempts: 1, timeoutMs: 1500 };
async function fetchPublic<T>(path: string, { attempts, timeoutMs } = { attempts: 3, timeoutMs: 5000 }): Promise<PublicRows<T>> {
  const base = apiBaseUrl();
  if (!base) return { rows: [], available: false };
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(new URL(`/api/public/${path}`, base), {
        // Public listing prices are indicative. Checkout obtains a fresh server
        // quote, so short-lived caching avoids repeated catalogue reads. Store
        // contact fields change with the checkout gate and must be read fresh.
        ...(path === 'stores' ? { cache: 'no-store' as const } : { next: { revalidate: 120 } }),
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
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
    if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
  }
  return { rows: [], available: false };
}

export const getCatalog = cache(async (): Promise<CatalogData> => {
  const [productResult, categoryResult, storeResult, offerResult, campaignResult] = await Promise.all([
    fetchPublic<Record<string, unknown>>('products?limit=2500'),
    fetchPublic<Record<string, unknown>>('categories'),
    fetchPublic<Store>('stores'),
    fetchPublic<Offer>('offers', promotionBudget),
    fetchPublic<Campaign>('campaigns?channel=WEB', promotionBudget),
  ]);
  const products = publishedProducts(productResult.rows);
  const categories = categoryResult.rows.map(mapCategory);
  return { products, productsAvailable: productResult.available, categories, stores: storeResult.rows, offers: offerResult.rows, campaigns: campaignResult.rows };
});

export const getProductBySlug = cache(async (slug: string) => {
  const { products } = await getCatalog();
  return productForSlug(products, slug) || null;
});

export const getCategoryBySlug = cache(async (slug: string) => {
  const { categories } = await getCatalog();
  return categories.find((category) => category.slug === slug) || null;
});
