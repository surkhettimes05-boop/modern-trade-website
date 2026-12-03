import 'server-only';

import { cache } from 'react';
import { mapCategory, mapProduct, type Campaign, type Offer, type Product, type Store, type StorefrontCategory } from '@/lib/catalog';
import { configuredServerApiUrl } from '@/lib/serverApiUrl';

type CatalogData = { products: Product[]; categories: StorefrontCategory[]; stores: Store[]; offers: Offer[]; campaigns: Campaign[] };

function apiBaseUrl() {
  try {
    const url = configuredServerApiUrl();
    if (!url) return null;
    return url.hostname === 'api.example.com' ? null : url;
  } catch {
    return null;
  }
}

async function fetchPublic<T>(path: string): Promise<T[]> {
  const base = apiBaseUrl();
  if (!base) return [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(new URL(`/api/public/${path}`, base), {
        // Public listing prices are indicative. Checkout obtains a fresh server
        // quote, so short-lived caching here avoids five backend reads per page.
        next: { revalidate: 120 },
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(5_000),
      });
      if (response.ok) {
        const value: unknown = await response.json();
        return Array.isArray(value) ? value as T[] : [];
      }
      // Retrying a rate limit or another client error amplifies the failure.
      if (response.status < 500) return [];
    } catch {
      // A transient catalog failure should not turn valid product URLs into 404s.
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
  }
  return [];
}

export const getCatalog = cache(async (): Promise<CatalogData> => {
  const [productRows, categoryRows, stores, offers, campaigns] = await Promise.all([
    fetchPublic<Record<string, unknown>>('products?limit=2500'),
    fetchPublic<Record<string, unknown>>('categories'),
    fetchPublic<Store>('stores'),
    fetchPublic<Offer>('offers'),
    fetchPublic<Campaign>('campaigns?channel=WEB'),
  ]);
  const products = productRows.map(mapProduct).filter((product) => product.price > 0);
  const categories = categoryRows.map(mapCategory);
  return { products, categories, stores, offers, campaigns };
});

export const getProductBySlug = cache(async (slug: string) => {
  const { products } = await getCatalog();
  return products.find((product) => product.slug === slug) || null;
});

export const getCategoryBySlug = cache(async (slug: string) => {
  const { categories } = await getCatalog();
  return categories.find((category) => category.slug === slug) || null;
});
