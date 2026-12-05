'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Heart, Minus, Plus, ShoppingBag, Truck } from 'lucide-react';
import { formatPrice, isUnavailable, Product } from '@/lib/catalog';
import { resilientFetch } from '@/lib/resilientFetch';
import { useShop } from './CommerceClient';

export function ProductGallery({ product }: { product: Product }) {
  const [zoom, setZoom] = useState(false);
  const [ready, setReady] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!zoom) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setZoom(false); }
      if (event.key === 'Tab') { event.preventDefault(); closeRef.current?.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    const trigger = triggerRef.current;
    return () => { document.removeEventListener('keydown', onKeyDown); trigger?.focus(); };
  }, [zoom]);

  return <div className="gallery">
    <button ref={triggerRef} className="gallery-main" disabled={!ready} onClick={() => setZoom(true)} aria-label="Zoom product image">
      <Image src={product.image} fill priority sizes="(max-width:800px) 100vw, 50vw" alt={product.imageIllustrative ? `Illustrative ingredient photo for ${product.name}` : product.name} /><span>Click to zoom</span>
    </button>
    {zoom && <div className="lightbox" role="dialog" aria-modal="true" aria-label="Product image preview" onClick={() => setZoom(false)}>
      <Image src={product.image} width={900} height={900} alt={product.imageIllustrative ? `Illustrative ingredient photo for ${product.name}` : product.name} />
      <button ref={closeRef} aria-label="Close" onClick={() => setZoom(false)}>Close</button>
    </div>}
  </div>;
}

export function BuyBox({ product }: { product: Product }) {
  const { add, authenticated, browseOnly, webCheckoutEnabled } = useShop();
  const [quantity, setQuantity] = useState(1);
  const [saved, setSaved] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteLoading, setFavoriteLoading] = useState(true);
  const [favoriteError, setFavoriteError] = useState('');
  const save = product.originalPrice ? Math.round((1 - product.price / product.originalPrice) * 100) : 0;
  const unavailable = isUnavailable(product);
  useEffect(() => {
    if (authenticated !== true) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSaved(false);
      setFavoriteLoading(true);
      setFavoriteError('');
      void resilientFetch('/api/customer/favorites', { credentials: 'include', cache: 'no-store', signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Could not load saved products.');
          const rows: unknown = await response.json();
          if (!Array.isArray(rows)) throw new Error('Could not load saved products.');
          if (!controller.signal.aborted) setSaved(rows.some((row) => row && typeof row === 'object' && (row as { product_id?: unknown }).product_id === product.id));
        })
        .catch(() => { if (!controller.signal.aborted) setFavoriteError('Could not load saved products.'); })
        .finally(() => { if (!controller.signal.aborted) setFavoriteLoading(false); });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [authenticated, product.id]);
  const toggleFavorite = async () => {
    setFavoriteBusy(true);
    setFavoriteError('');
    try {
      const response = await resilientFetch(saved ? `/api/customer/favorites/${product.id}` : '/api/customer/favorites', {
        method: saved ? 'DELETE' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': decodeURIComponent(document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || '') },
        ...(!saved ? { body: JSON.stringify({ product_id: product.id }) } : {}),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(typeof body.error === 'string' ? body.error : 'Could not update saved products.');
      }
      setSaved(!saved);
    } catch (error) {
      setFavoriteError(error instanceof Error ? error.message : 'Could not update saved products.');
    } finally {
      setFavoriteBusy(false);
    }
  };
  return <div className="buy-box">
    {product.brand !== 'Brand not specified' && <span className="brand">{product.brand}</span>}<h1>{product.name}</h1>
    {product.imageIllustrative && <p className="text-sm text-slate-600">Illustrative ingredient photo. Actual brand and packaging may differ.</p>}
    {!browseOnly && <div className="pdp-rating">★ {product.rating || '—'} <a href="#reviews">{product.reviews} reviews</a></div>}
    <div className="pdp-price"><strong>{formatPrice(product.price)}</strong>{!browseOnly && product.originalPrice && <><del>{formatPrice(product.originalPrice)}</del><span>Save {save}%</span></>}</div>
    <small>{browseOnly ? `Indicative price · ${product.unit || 'Pack information pending'}` : `Inclusive of all taxes · ${product.unit}`}</small>
    <div className="availability"><b>{browseOnly ? 'Stock confirmation pending' : `● ${product.availability}`}</b><span>{browseOnly ? 'Displayed store stock has not been independently reconfirmed' : 'Based on your selected store'}</span></div>
    {browseOnly && !webCheckoutEnabled ? <>
      <div className="buy-actions">
        <div className="quantity standalone">
          <button aria-label="Decrease quantity" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus /></button>
          <span>{quantity}</span>
          <button aria-label="Increase quantity" onClick={() => setQuantity(quantity + 1)}><Plus /></button>
        </div>
        <button className="primary-btn" disabled={unavailable} onClick={() => Array.from({ length: quantity }).forEach(() => add(product))}>{unavailable ? 'Currently unavailable' : 'Add to WhatsApp request'}</button>
      </div>
      <p className="safe-copy">This prepares an unconfirmed WhatsApp request. The store must confirm stock, final price, and delivery or pickup before accepting it.</p>
    </> : <>
      <div className="fulfilment"><div><Truck /><span><b>Delivery</b><small>Eligibility shown at checkout</small></span><strong>CHECK</strong></div><div><ShoppingBag /><span><b>Store pickup</b><small>Ready time depends on store stock</small></span><strong>CHECK</strong></div></div>
      <div className="buy-actions"><div className="quantity standalone"><button aria-label="Decrease quantity" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus /></button><span>{quantity}</span><button aria-label="Increase quantity" onClick={() => setQuantity(quantity + 1)}><Plus /></button></div><button className="primary-btn" disabled={unavailable} onClick={() => Array.from({ length: quantity }).forEach(() => add(product))}>Add to cart</button></div>
      {authenticated === true
        ? <button className="wishlist-btn" type="button" aria-pressed={saved} disabled={favoriteBusy || favoriteLoading} onClick={() => void toggleFavorite()}><Heart fill={saved ? 'currentColor' : 'none'} /> {favoriteBusy ? 'Saving…' : saved ? 'Saved to favorites' : 'Save to favorites'}</button>
        : authenticated === false
          ? <Link className="wishlist-btn" href={`/account?next=${encodeURIComponent(`/product/${product.slug}`)}`}><Heart /> Sign in to save</Link>
          : <button className="wishlist-btn" type="button" disabled>Checking account…</button>}
      {favoriteError && <p role="alert" className="mt-2 text-sm text-red-700">{favoriteError}</p>}
      <p className="safe-copy">COD checkout · Store-based fulfilment · Pasalho quality promise</p>
    </>}
  </div>;
}

// The client catalogue can recover from a short server fetch failure. Keep its
// product links usable when the server-rendered catalogue missed that request.
export function ProductDetailFallback({ slug }: { slug: string }) {
  const { products, loading, catalogAvailable } = useShop();
  const product = products.find((item) => item.slug === slug);
  if (loading) return <div className="shell page"><p>Loading product details…</p></div>;
  if (!product) return <div className="shell page"><h1>{catalogAvailable ? 'Product not found' : 'Catalogue temporarily unavailable'}</h1><p>Please return to the catalogue and try again.</p><Link href="/shop">Browse products</Link></div>;
  return <div className="shell page">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span>›</span><Link href="/shop">Shop</Link><span>›</span><span aria-current="page">{product.name}</span></nav>
    <div className="pdp"><ProductGallery product={product} /><BuyBox product={product} /></div>
    <div className="pdp-info"><section><h2>Product details</h2><p>{product.description || 'Detailed product information is being verified by PASALHO.'}</p></section><section><h2>Specifications</h2>{Object.entries(product.specifications).map(([key, value]) => <p key={key}><span>{key}</span><b>{value}</b></p>)}</section></div>
  </div>;
}
