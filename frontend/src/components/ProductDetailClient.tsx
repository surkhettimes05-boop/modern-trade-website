'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ProductChoices } from './ProductChoices';
import { choicesForSlug, formatPrice, isUnavailable, productForSlug, Product } from '@/lib/catalog';
import { Banknote, Check, Minus, Plus, RotateCcw, Truck } from 'lucide-react';
import { WHATSAPP_ENQUIRY_URL } from '@/lib/whatsappOrder';
import { DeliveryEstimate } from './DeliveryEstimate';
import { useShop } from './CommerceClient';

export function ProductGallery({ product }: { product: Product }) {
  const [zoom, setZoom] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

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
    <button ref={triggerRef} className="gallery-main" onClick={() => setZoom(true)} aria-label="Zoom product image">
      <Image src={product.image} fill priority sizes="(max-width:800px) 100vw, 50vw" alt={product.imageIllustrative ? `Illustrative ingredient photo for ${product.name}` : product.name} /><span>Click to zoom</span>
    </button>
    {zoom && <div className="lightbox" role="dialog" aria-modal="true" aria-label="Product image preview" onClick={() => setZoom(false)}>
      <Image src={product.image} width={900} height={900} alt={product.imageIllustrative ? `Illustrative ingredient photo for ${product.name}` : product.name} />
      <button ref={closeRef} aria-label="Close" onClick={() => setZoom(false)}>Close</button>
    </div>}
  </div>;
}

function benefits(product: Product, manual: boolean) {
  const department = product.category.toLowerCase();
  const uses = [
    [/rice|dal|pulses|flour|grains|spices|cooking oil/, 'Keep everyday staples on hand for family meals'],
    [/tea|coffee|biscuits|breakfast/, 'Stock up for breakfast and tea breaks'],
    [/cleaning|laundry|dishwashing|tissue/, 'Keep a spare ready for your next clean'],
    [/noodles|snacks|chocolate|juice|drinks/, 'Pack extras for breaks or sharing'],
    [/care|hygiene/, 'Keep a spare for your daily routine'],
  ] as const;
  return [
    uses.find(([pattern]) => pattern.test(department))?.[1] || 'Restock without a separate shopping trip',
    product.unit ? 'Buy only what you need · ' + product.unit : 'Choose a single item or stock up',
    manual ? 'Review prices before you send' : 'Pay when your order arrives',
    manual ? 'Arrange pickup or delivery by WhatsApp' : 'Choose delivery or store pickup',
  ];
}

export function BuyBox({ product }: { product: Product }) {
  const { add, browseOnly, webCheckoutEnabled } = useShop();
  const [quantity, setQuantity] = useState(1);
  const manual = browseOnly && !webCheckoutEnabled;
  const saving = manual ? 0 : Math.max(0, (product.originalPrice || product.price) - product.price);
  const unavailable = isUnavailable(product);
  const total = Math.round(product.price * quantity * 100) / 100;

  return <div className="buy-box">
    {product.brand !== 'Brand not specified' && <span className="brand">{product.brand}</span>}<h1>{product.name}</h1>
    {product.imageIllustrative && <p className="text-sm text-slate-600">Illustrative ingredient photo. Actual brand and packaging may differ.</p>}
    {!browseOnly && product.reviews > 0 && <div className="pdp-rating">★ {product.rating} · {product.reviews} reviews</div>}
    <div className="pdp-price">
      <strong>{formatPrice(product.price)}</strong>
      {saving > 0 && <del>{formatPrice(product.price + saving)}</del>}
    </div>
    <small>{browseOnly ? 'Indicative price' : 'Taxes included'} · {product.unit || 'Per item'} · {browseOnly ? 'Stock to be confirmed' : product.availability}</small>
    <ul className="buy-benefits">
      {benefits(product, manual).map(text => <li key={text}><Check size={15} aria-hidden />{text}</li>)}
    </ul>
    <fieldset className="pack-picker">
      <legend>Choose a pack</legend>
      <div>{[1, 2, 3].map(n => <button type="button" aria-pressed={quantity === n} key={n} onClick={() => setQuantity(n)}>
        <b>{n === 1 ? 'Single' : 'Pack of ' + n}</b>
        <span>{formatPrice(product.price * n)}</span>
        <small>{saving > 0 ? 'Save ' + formatPrice(saving * n) : manual ? 'Estimate' : 'Standard price'}</small>
      </button>)}</div>
    </fieldset>
    <DeliveryEstimate subtotal={total} />
    <div className="buy-actions">
      <div className="quantity standalone">
        <button aria-label="Decrease quantity" disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}><Minus /></button>
        <span>{quantity}</span>
        <button aria-label="Increase quantity" onClick={() => setQuantity(Math.min(999, quantity + 1))}><Plus /></button>
      </div>
      <button className="primary-btn" disabled={unavailable} onClick={() => add(product, true, quantity)}>
        {unavailable ? 'Currently unavailable' : manual ? 'Add to WhatsApp request' : 'Add to cart'}
      </button>
    </div>
    <div className="purchase-trust">
      <span><Truck />Delivery<small>{manual ? 'Ask the store' : 'Fee by area'}</small></span>
      <a href={WHATSAPP_ENQUIRY_URL} target="_blank" rel="noopener noreferrer"><RotateCcw />Returns<small>Ask on WhatsApp</small></a>
      <span><Banknote />Payment<small>{manual ? 'Confirm with store' : 'Cash on delivery'}</small></span>
    </div>
    {quantity > 3 && <p className="text-center text-sm">Items total · {formatPrice(total)}</p>}
    {manual && <p className="safe-copy">This prepares an unconfirmed WhatsApp request. The store must confirm stock, final price, and delivery or pickup before accepting it.</p>}
  </div>;
}

// The client catalogue can recover from a short server fetch failure. Keep its
// product links usable when the server-rendered catalogue missed that request.
export function ProductDetailFallback({ slug }: { slug: string }) {
  const { products, loading, catalogAvailable } = useShop();
  const product = productForSlug(products, slug);
  if (loading) return <div className="shell page"><p>Loading product details…</p></div>;
  if (!product) {
    const choices = choicesForSlug(products, slug);
    if (choices.length) return <ProductChoices products={choices} />;
  }
  if (!product) return <div className="shell page"><h1>{catalogAvailable ? 'Product not found' : 'Catalogue temporarily unavailable'}</h1><p>Please return to the catalogue and try again.</p><Link href="/shop">Browse products</Link></div>;
  return <div className="shell page">
    <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span>›</span><Link href="/shop">Shop</Link><span>›</span><span aria-current="page">{product.name}</span></nav>
    <div className="pdp"><ProductGallery product={product} /><BuyBox product={product} /></div>
    <div className="pdp-info"><section><h2>Product details</h2><p>{product.description || 'Detailed product information is being verified by PASALHO.'}</p></section><section><h2>Specifications</h2>{Object.entries(product.specifications).map(([key, value]) => <p key={key}><span>{key}</span><b>{value}</b></p>)}</section></div>
  </div>;
}
