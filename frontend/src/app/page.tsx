'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useRef } from 'react';
import { X, ArrowRight, CheckCircle2, MapPin, PackageCheck, ShieldCheck, Store, Tags, Truck } from 'lucide-react';
import { LocationPicker, ProductCard, useShop } from '@/components/CommerceClient';
import BrandLogo from '@/components/BrandLogo';

const hero = 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1800&q=90';
const foundingSignupEnabled = process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED === 'true';
const fallbackTiles = [
  'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=720&q=85',
  'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?auto=format&fit=crop&w=720&q=85',
  'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=720&q=85',
];

function SectionTitle({ eyebrow, title, href = '/shop', link = 'View all' }: { eyebrow?: string; title: string; href?: string; link?: string }) {
  return <div className="section-title"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2>{title}</h2></div><Link href={href}>{link}<ArrowRight size={17} /></Link></div>;
}


function FoundingInvitation() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const element = dialog.current;
      if (!element || element.open) return;
      element.showModal();
    }, 1000);
    return () => window.clearTimeout(timer);
  }, []);
  const close = () => dialog.current?.close();
  return (
    <dialog ref={dialog} aria-labelledby="founding-title" className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-[480px] max-h-[90dvh] overflow-y-auto rounded-3xl border-0 bg-white p-6 text-center text-gray-900 shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:p-8">
      <button type="button" aria-label="Close membership invitation" onClick={close} className="absolute right-3 top-3 grid h-11 w-11 place-items-center text-gray-500"><X size={22} /></button>
      <BrandLogo size={64} wordmark={false} className="mx-auto mb-3 mt-5" />
      <p className="mb-3 text-sm font-semibold text-[#92752e]">EXCLUSIVE FOUNDING MEMBERSHIP</p>
      <h2 id="founding-title" className="mb-4 text-3xl font-bold leading-tight text-[#174d34]">Be One of Our First 1,000 Members</h2>
      <p lang="ne" className="text-lg leading-relaxed">सुर्खेतमा किनमेलको नयाँ सुरुवात। PASALHO को संस्थापक सदस्य बन्नुहोस्।</p>
      <ul className="my-5 space-y-3 border-t border-gray-200 pt-5 text-left text-base">
        {['Free membership registration', 'Be part of our founding community', 'Choose whether to receive offers and updates'].map(item => <li key={item} className="flex items-start gap-3"><CheckCircle2 aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-[#17613c]" /><span>{item}</span></li>)}
      </ul>
      <a href="https://tally.so/r/larWB6" onClick={close} className="founding-join block rounded-xl bg-[#17613c] px-3 py-4 text-lg font-bold text-white">Join Founding 1000 — FREE</a>
      <p className="mt-4 text-sm text-gray-600">No payment required · Limited to 1,000 members</p>
      <p className="mt-2 text-sm text-gray-600">Applications are verified by PASALHO. <a className="underline" href="/privacy" target="_blank" rel="noopener noreferrer">Read our registration privacy notice</a>.</p>
      <button type="button" onClick={close} className="mt-3 min-h-11 text-sm text-gray-600 underline">Maybe later</button>
    </dialog>
  );
}

export default function Home() {
  const { products, categories, offers, campaigns, stores, selectedStore, loading, browseOnly, webCheckoutEnabled } = useShop();
  const deals = useMemo(() => products.filter((product) => product.originalPrice && product.originalPrice > product.price).slice(0, 8), [products]);
  const newArrivals = useMemo(() => [...products].sort((a, b) => Date.parse(b.createdAt || '1970-01-01') - Date.parse(a.createdAt || '1970-01-01')).slice(0, 8), [products]);
  const popular = useMemo(() => {
    const featured = products.filter((product) => product.featured);
    const available = products.filter((product) => !product.availability.toLowerCase().includes('out of'));
    return (featured.length ? featured : available).slice(0, 8);
  }, [products]);
  const campaignsVisible = !browseOnly || webCheckoutEnabled;
  const publicCampaigns = campaignsVisible ? campaigns : [];
  const heroCampaign = publicCampaigns.find((campaign) => campaign.placements?.includes('HOME_HERO')) || publicCampaigns.find((campaign) => campaign.is_featured);
  const offerCampaign = publicCampaigns.find((campaign) => campaign.placements?.includes('OFFERS_PAGE')) || publicCampaigns.find((campaign) => campaign.is_featured);
  const legacyOffer = campaignsVisible ? (offers.find((offer) => offer.is_featured) || offers[0]) : undefined;
  const heroImage = heroCampaign?.banner_image_url || heroCampaign?.image_url || hero;
  const heroOffer = heroCampaign?.promotion?.promotion_type === 'PERCENTAGE'
    ? `${Number(heroCampaign.promotion.discount_value).toLocaleString('en-NP')}% OFF eligible items${heroCampaign.promotion.minimum_order_value ? ` · min. ${heroCampaign.promotion.minimum_order_value} NPR` : ''}${heroCampaign.promotion.maximum_discount_amount ? ` · up to ${heroCampaign.promotion.maximum_discount_amount} NPR` : ''}`
    : null;
  const heroTitle = browseOnly ? 'PASALHO is coming to Birendranagar.' : heroCampaign?.title_en || 'Fresh groceries, closer to home.';
  const heroDescription = browseOnly ? 'Browse our grocery catalogue. Store location and opening details will be announced.' : heroCampaign?.description_en || (selectedStore
    ? `Browse the PASALHO catalogue from ${selectedStore.name}. Choose what you need and check local availability.`
    : 'Choose a nearby PASALHO store to explore groceries, household essentials, and local offers.');
  const tiles = [
    {
      eyebrow: 'CURRENT OFFER',
      title: offerCampaign?.title_en || legacyOffer?.title || 'Weekly offers',
      description: offerCampaign?.description_en || legacyOffer?.description || 'See the latest PASALHO offers and campaign details.',
      image: offerCampaign?.banner_image_url || offerCampaign?.image_url || legacyOffer?.banner_image_url || legacyOffer?.image_url || fallbackTiles[0],
      href: '/offers',
      tone: 'lime',
    },
    {
      eyebrow: browseOnly ? 'BROWSE THE CATALOGUE' : 'FRESH PICKS',
      title: categories[0]?.name || 'Fresh groceries',
      description: categories[0]?.description || 'Explore published groceries and everyday favourites.',
      image: browseOnly ? fallbackTiles[1] : categories[0]?.image || fallbackTiles[1],
      href: categories[0] ? `/category/${categories[0].slug}` : '/shop',
      tone: 'teal',
    },
    {
      eyebrow: 'SHOP THE RANGE',
      title: categories[1]?.name || 'Browse all products',
      description: 'Stock up on the things your home uses most.',
      image: categories[1]?.image || fallbackTiles[2],
      href: categories[1] ? `/category/${categories[1].slug}` : '/shop',
      tone: 'gold',
    },
    {
      eyebrow: 'NEAR YOU',
      title: browseOnly ? 'Store location to be announced' : 'Choose your PASALHO store',
      description: browseOnly ? 'PASALHO is preparing to open in Birendranagar.' : stores.length === 1 ? 'Explore our Birendranagar store.' : stores.length ? `${stores.length} local stores to explore.` : 'Find a store serving your area.',
      image: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=720&q=85',
      href: '/stores',
      tone: 'blue',
    },
  ];

  return <>
    {browseOnly && foundingSignupEnabled && <FoundingInvitation />}
    <section className="quick-hero shell">
      <Image className="quick-hero-image" src={heroImage} alt="Fresh vegetables and groceries at a local market" fill priority unoptimized sizes="100vw" />
      <div className="quick-hero-copy">
        <span className="quick-hero-kicker"><MapPin size={14} /> BIRENDRANAGAR · SURKHET</span>
        {heroOffer && heroCampaign && <span className="quick-hero-offer">{heroOffer} · {heroCampaign.title_en}</span>}
        <h1>{heroTitle}</h1>
        <p>{heroDescription}</p>
        <div className="quick-hero-actions">
          {browseOnly ? <><Link className="quick-hero-cta" href="/shop">Browse products</Link><Link className="quick-hero-secondary" href="/stores">Store updates</Link></> : <><Link className="quick-hero-cta" href={heroCampaign?.cta_url || '/shop'}>{heroCampaign?.cta_text_en || 'Shop groceries'}</Link><Link className="quick-hero-secondary" href="/stores">Find a store</Link></>}
        </div>
        <div className="quick-hero-note"><CheckCircle2 size={16} /> {browseOnly ? 'Browse the catalogue while opening details are prepared.' : 'Local delivery and store pickup'}</div>
      </div>
    </section>

    {browseOnly && <section className="shell section" aria-label="Build PASALHO together">
      <p className="eyebrow">BE PART OF THE JOURNEY</p>
      <h2 className="mb-4 text-2xl font-bold text-emerald-950">Help shape PASALHO</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ...(foundingSignupEnabled ? [{ href: '/founding-1000', title: 'Founding 1000', description: 'Free registration for our founding community.' }] : []),
          { href: '/build-with-us', title: 'Build with us', description: 'Suggest products, locations and shopping improvements.' },
          { href: '/suppliers', title: 'Become a supplier', description: 'Share your wholesale quotation and delivery terms.' },
        ].map(item => <Link key={item.href} href={item.href} className="rounded-2xl border border-emerald-200 bg-white p-5 hover:border-emerald-700">
          <h3 className="text-xl font-bold text-emerald-950">{item.title}</h3>
          <p className="mt-2 text-slate-700">{item.description}</p>
          <span className="mt-4 inline-flex items-center gap-2 font-bold text-emerald-900">Explore <ArrowRight size={16} aria-hidden="true" /></span>
        </Link>)}
      </div>
    </section>}

    <section className="quick-promos shell" aria-label="Explore PASALHO">
      {tiles.filter((tile) => !browseOnly || tile.eyebrow !== 'CURRENT OFFER').map((tile) => <Link href={tile.href} className={`quick-promo quick-promo-${tile.tone}`} key={`${tile.eyebrow}-${tile.title}`}>
        {tile.image && <Image src={tile.image} alt="" fill unoptimized sizes="(max-width: 700px) 80vw, 25vw" />}
        <span className="quick-promo-eyebrow">{tile.eyebrow}</span>
        <div className="quick-promo-copy"><h2>{tile.title}</h2><p>{tile.description}</p><b>Explore <ArrowRight size={15} /></b></div>
      </Link>)}
    </section>

    {!browseOnly && <div className="quick-service shell"><span><Truck /> Local delivery</span><span><PackageCheck /> Store pickup</span><span><ShieldCheck /> Cash on delivery</span><span><Tags /> Fresh offers</span></div>}

    <section className="section shell" id="categories">
      <SectionTitle eyebrow="Explore the range" title="Shop by category" />
      <p className="catalog-note">{browseOnly ? 'Browse published PASALHO products. Our team confirms stock and final prices before accepting a request.' : 'Explore the local assortment and choose a nearby store for availability.'}</p>
      <div className="category-grid">{categories.map((category) => <Link href={`/category/${category.slug}`} className="category-card" key={category.id}><div className={browseOnly ? 'category-card-placeholder' : undefined}>{browseOnly ? <strong>{category.name}</strong> : category.image && <Image src={category.image} fill sizes="220px" alt="" />}</div><h3>{category.name}</h3><span>{category.skuCount ? `${category.skuCount} products` : 'View products'} <ArrowRight /></span></Link>)}</div>
    </section>

    {!browseOnly && deals.length > 0 && <section className="section warm"><div className="shell"><SectionTitle eyebrow="Save on your regulars" title="Deals" link="See all deals" href="/offers" />{loading ? <p>Loading catalogue…</p> : <div className="product-scroll">{deals.map((product) => <ProductCard product={product} key={product.id} />)}</div>}</div></section>}

    {!browseOnly && newArrivals.length > 0 && <section className="section shell"><SectionTitle eyebrow="Freshly added" title="New arrivals" /><div className="product-scroll">{newArrivals.map((product) => <ProductCard product={product} key={product.id} />)}</div></section>}

    {popular.length > 0 && <section className="section near"><div className="shell"><div className="near-head"><SectionTitle eyebrow={browseOnly ? 'Published listings' : 'Popular picks'} title={browseOnly ? 'Published PASALHO products' : 'Popular right now'} />{!browseOnly && <LocationPicker />}</div><p className="subtle">{browseOnly ? 'Ask our team to confirm availability and final price.' : 'Availability is based on the selected PASALHO store.'}</p><div className="product-scroll">{popular.map((product) => <ProductCard product={product} key={product.id} />)}</div></div></section>}

    {!browseOnly && <section className="section shell"><SectionTitle eyebrow="Your regulars, ready" title="Everyday essentials" link="Shop all essentials" /><div className="essentials-grid">{products.slice(0, 8).map((product) => <ProductCard compact product={product} key={product.id} />)}</div></section>}

    {!browseOnly && <section className="quick-promise shell"><div><Store /><span><b>Local stores</b><small>Shop from your neighbourhood</small></span></div><div><ShieldCheck /><span><b>Clear prices</b><small>Review your order before checkout</small></span></div><div><Truck /><span><b>Flexible fulfilment</b><small>Delivery or store pickup</small></span></div></section>}
  </>;
}
