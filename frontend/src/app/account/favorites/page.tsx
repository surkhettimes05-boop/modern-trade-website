'use client';

import Link from 'next/link';
import { useShop } from '@/components/CommerceClient';

export default function FavoritesPage() {
  const { products, favorites, favoritesLoading, favoritesError, favoriteBusyId, toggleFavorite, refreshFavorites } = useShop();

  return <main className="mx-auto max-w-3xl px-4 py-10">
    <nav aria-label="Breadcrumb" className="mb-6 text-sm"><Link href="/account/dashboard" className="text-emerald-800 underline">Account</Link> / Favorites</nav>
    <h1 className="text-3xl font-bold">Saved products</h1>
    <p className="mt-2 text-slate-600">Saving a product does not reserve stock or lock its price.</p>
    {favoritesError && <div role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-red-800">{favoritesError} <button type="button" className="underline" onClick={() => void refreshFavorites()}>Retry</button></div>}
    {favoritesLoading ? <p role="status" className="mt-8">Loading saved products…</p> : favorites.length === 0 && !favoritesError ? <div className="mt-8 rounded-xl border p-8 text-center"><p>No saved products yet.</p><Link href="/shop" className="mt-4 inline-block text-emerald-800 underline">Browse products</Link></div> : <ul className="mt-7 grid gap-3">
      {favorites.map((favorite) => {
        const product = products.find((item) => item.id === favorite.product_id);
        return <li key={favorite.product_id} className="flex items-center justify-between gap-4 rounded-xl border bg-white p-4">
          <div><h2 className="font-semibold">{product?.name || favorite.name || 'Product no longer listed'}</h2><p className="text-sm text-slate-600">{product ? 'Check current price and availability on the product page.' : 'This product is unavailable in the current catalogue.'}</p>{product && <Link href={`/product/${product.slug}`} className="text-sm font-semibold text-emerald-800 underline">View product</Link>}</div>
          <button type="button" disabled={favoriteBusyId !== null || Boolean(favoritesError)} onClick={() => void toggleFavorite({ id: favorite.product_id, name: favorite.name || product?.name || 'Product' })} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50">{favoriteBusyId === favorite.product_id ? 'Removing…' : 'Remove'}</button>
        </li>;
      })}
    </ul>}
  </main>;
}
