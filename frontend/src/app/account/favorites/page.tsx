'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useShop } from '@/components/CommerceClient';
import { resilientFetch } from '@/lib/resilientFetch';

type Favorite = { product_id: string; created_at: string; name: string | null };

export default function FavoritesPage() {
  const { products } = useShop();
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await resilientFetch('/api/customer/favorites', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load saved products.');
      const body: unknown = await response.json();
      if (!Array.isArray(body)) throw new Error('Could not load saved products.');
      setFavorites(body as Favorite[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load saved products.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const remove = async (id: string) => {
    setRemoving(id);
    setError('');
    try {
      const response = await resilientFetch(`/api/customer/favorites/${id}`, {
        method: 'DELETE', credentials: 'include',
        headers: { 'x-csrf-token': decodeURIComponent(document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || '') },
      });
      if (!response.ok) throw new Error('Could not remove saved product.');
      setFavorites((current) => current.filter((favorite) => favorite.product_id !== id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove saved product.');
    } finally {
      setRemoving(null);
    }
  };

  return <main className="mx-auto max-w-3xl px-4 py-10">
    <nav aria-label="Breadcrumb" className="mb-6 text-sm"><Link href="/account/dashboard" className="text-emerald-800 underline">Account</Link> / Favorites</nav>
    <h1 className="text-3xl font-bold">Saved products</h1>
    <p className="mt-2 text-slate-600">Saving a product does not reserve stock or lock its price.</p>
    {error && <div role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-red-800">{error} <button type="button" className="underline" onClick={() => void load()}>Retry</button></div>}
    {loading ? <p role="status" className="mt-8">Loading saved products…</p> : favorites.length === 0 ? <div className="mt-8 rounded-xl border p-8 text-center"><p>No saved products yet.</p><Link href="/shop" className="mt-4 inline-block text-emerald-800 underline">Browse products</Link></div> : <ul className="mt-7 grid gap-3">
      {favorites.map((favorite) => {
        const product = products.find((item) => item.id === favorite.product_id);
        return <li key={favorite.product_id} className="flex items-center justify-between gap-4 rounded-xl border bg-white p-4">
          <div><h2 className="font-semibold">{product?.name || favorite.name || 'Product no longer listed'}</h2><p className="text-sm text-slate-600">{product ? 'Check current price and availability on the product page.' : 'This product is unavailable in the current catalogue.'}</p>{product && <Link href={`/product/${product.slug}`} className="text-sm font-semibold text-emerald-800 underline">View product</Link>}</div>
          <button type="button" disabled={removing === favorite.product_id} onClick={() => void remove(favorite.product_id)} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50">{removing === favorite.product_id ? 'Removing…' : 'Remove'}</button>
        </li>;
      })}
    </ul>}
  </main>;
}
