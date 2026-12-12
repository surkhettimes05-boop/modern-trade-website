'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useRef } from 'react';
import { X, ArrowRight, CheckCircle2, MapPin, PackageCheck, ShieldCheck, Store, Tags, Truck } from 'lucide-react';
import { LocationPicker, ProductCard, useShop } from '@/components/CommerceClient';
import BrandLogo from '@/components/BrandLogo';
import { PrelaunchBrandHome } from '@/components/PrelaunchBrandHome';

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
    if (!foundingSignupEnabled && new URLSearchParams(window.location.search).get("preview") !== "invitation") return;
    const timer = window.setTimeout(() => {
      const element = dialog.current;
      if (!element || element.open) return;
      element.showModal();
    }, 1000);
    return () => window.clearTimeout(timer);
  }, []);
  const close = () => dialog.current?.close();
  return (
    <dialog ref={dialog} aria-labelledby="founding-title" aria-describedby="founding-description"
      className="fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 max-h-[92dvh] w-full max-w-[660px] overflow-y-auto overscroll-contain rounded-t-[24px] border-0 bg-[#fffaf0] p-0 text-[#103d2b] shadow-2xl backdrop:bg-[#09281c]/65 backdrop:backdrop-blur-sm sm:inset-0 sm:m-auto sm:w-[94vw] sm:rounded-[22px]">
      <div className="relative isolate overflow-hidden bg-[#113e2d] px-5 py-4 text-[#fff4cd] sm:px-8 sm:py-6">
        <Image src="/brand/surkhet-campaign-v2.webp" width={360} height={270} alt="" className="absolute inset-y-0 right-0 -z-20 h-full w-1/2 object-cover object-center" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#113e2d] from-40% via-[#113e2d]/80 via-55% to-transparent" />
        <button type="button" aria-label="Close membership invitation" onClick={close}
          className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full bg-[#103d2b]/90 text-white focus-visible:outline-2">
          <X size={20} aria-hidden="true" />
        </button>
        <BrandLogo size={28} light />
        <h2 id="founding-title" aria-label="Be One of Our First 1,000 Members" className="mt-3 text-sm font-bold leading-tight text-[#ffe8ad]">
          Founding <span className="block text-[clamp(3rem,10vw,5rem)] font-black leading-none tracking-[-0.06em] text-[#ffcf61]">1000</span>
        </h2>
      </div>
      <div className="border-t-2 border-dashed border-[#cfb874] px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 sm:px-8 sm:pb-6">
        <p lang="ne" className="max-w-[24ch] text-[clamp(1.5rem,4vw,2.1rem)] font-bold leading-snug">पहिलो र्‍याकमा के राखौँ?</p>
        <p id="founding-description" lang="ne" className="mt-2 max-w-[48ch] text-base leading-relaxed text-[#355443]">वीरेन्द्रनगरमा खुल्ने हाम्रो पहिलो पसलमा तपाईंको घरले खोज्ने सामान सुझाउनुहोस्। संस्थापक सदस्यताका लागि निःशुल्क आवेदन दिनुहोस्।</p>
        <p className="mt-2 text-sm leading-relaxed text-[#526455]">Help choose what goes on our first shelves in Birendranagar.</p>
        <div className="mt-5 flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-5">
          {foundingSignupEnabled ? (
            <a href="https://tally.so/r/larWB6" onClick={close} className="founding-join inline-flex min-h-12 items-center justify-center gap-3 rounded-lg bg-[#174d34] px-5 font-bold text-white">
              Join Founding 1000 — FREE <ArrowRight size={17} aria-hidden="true" />
            </a>
          ) : (
            <button disabled className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg bg-[#174d34] px-5 font-bold text-white">
              Join Founding 1000 — FREE <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={close} className="min-h-11 text-sm font-semibold underline underline-offset-4">Maybe later</button>
        </div>
        <p className="mt-2 border-t border-[#e1d9c3] pt-3 text-xs leading-relaxed text-[#43584a]">PASALHO reviews each application. Promotional updates are optional. <a className="underline underline-offset-2" href="/privacy" target="_blank" rel="noopener noreferrer">Registration privacy notice</a></p>
      </div>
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
    {browseOnly && (foundingSignupEnabled || process.env.NEXT_PUBLIC_VERCEL_ENV === "preview") && <FoundingInvitation />}
    {browseOnly ? <PrelaunchBrandHome foundingSignupEnabled={foundingSignupEnabled} /> : <>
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

    <section className="quick-promos shell" aria-label="Explore PASALHO">
      {tiles.filter((tile) => !browseOnly || tile.eyebrow !== 'CURRENT OFFER').map((tile) => <Link href={tile.href} className={`quick-promo quick-promo-${tile.tone}`} key={`${tile.eyebrow}-${tile.title}`}>
        {tile.image && <Image src={tile.image} alt="" fill unoptimized sizes="(max-width: 700px) 80vw, 25vw" />}
        <span className="quick-promo-eyebrow">{tile.eyebrow}</span>
        <div className="quick-promo-copy"><h2>{tile.title}</h2><p>{tile.description}</p><b>Explore <ArrowRight size={15} /></b></div>
      </Link>)}
    </section>

    </>}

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
