'use client';
import { useEffect, useState } from 'react';
import type { Campaign } from '@/lib/catalog';
import { BasketMotion } from './BasketMotion';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, MapPin, MessageCircle, Sprout, Users } from 'lucide-react';
import { ProductSuggestion } from './ProductSuggestion';
import styles from './PrelaunchBrandHome.module.css';

function safeCampaignLink(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value, 'https://www.khaacho.com');
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.origin === 'https://www.khaacho.com' ? url.pathname + url.search + url.hash : url.href;
  } catch {
    return null;
  }
}

export function PrelaunchBrandHome({ foundingSignupEnabled, campaigns, storeId }: {
  foundingSignupEnabled: boolean;
  campaigns: Campaign[];
  storeId?: string;
}) {
  // The public API supplies published rows in campaign priority order.
  const [now, setNow] = useState(() => Date.now());
  const eligible = campaigns.filter(row => row.placements?.includes('HOME_HERO') &&
    row.channels?.includes('WEB') && (!row.store_id || row.store_id === storeId));
  const campaign = eligible.find(row => Date.parse(row.start_date) <= now && now < Date.parse(row.end_date));
  useEffect(() => {
    const boundaries = campaigns.flatMap(row => [Date.parse(row.start_date), Date.parse(row.end_date)]);
    let timer: number | undefined;
    function refresh() {
      const current = Date.now();
      setNow(current);
      const next = Math.min(...boundaries.filter(time => time > current));
      if (Number.isFinite(next)) timer = window.setTimeout(refresh, Math.min(next - current + 1, 2147483647));
    }
    refresh();
    return () => window.clearTimeout(timer);
  }, [campaigns]);
  const artwork = campaign?.banner_image_url || campaign?.image_url || campaign?.mobile_banner_image_url;
  const cta = safeCampaignLink(campaign?.cta_url);
  return (
    <div className={styles.brand}>
      <section className={`quick-hero shell ${styles.hero}`} aria-labelledby="pasalho-home-title">
        {campaign ? <>
          <div className={styles.copy}>
            <h1 id="pasalho-home-title">{campaign.title_en}</h1>
            {campaign.subtitle_en && <h2 className={styles.intro}>{campaign.subtitle_en}</h2>}
            {campaign.description_en && <p className={styles.intro}>{campaign.description_en}</p>}
            {campaign.terms_en && <p className={styles.updates}>{campaign.terms_en}</p>}
            {cta && campaign.cta_text_en && <div className={styles.actions}>
              <a className={styles.primary} href={cta}>{campaign.cta_text_en} <ArrowRight size={17} aria-hidden="true"/></a>
            </div>}
          </div>
          {artwork && <div className={styles.art}>
            <picture>
              {campaign.mobile_banner_image_url && <source media="(max-width: 850px)" srcSet={campaign.mobile_banner_image_url} />}
              <Image className={styles.illustration} src={artwork} alt="" fill unoptimized priority />
            </picture>
          </div>}
        </> : <>
        <div className={styles.art}>
          <Image className={`quick-hero-image ${styles.illustration}`} src="/brand/surkhet-campaign-v2.webp"
            alt="Illustration of a basket of rice, lentils, oil and fresh vegetables"
            fill unoptimized preload sizes="(max-width: 760px) 100vw, 58vw" />
          <BasketMotion />
        </div>
        <div className={styles.copy}>
          <p className={styles.kicker}><MapPin size={16} aria-hidden /> Birendranagar, Surkhet</p>
          <h1 id="pasalho-home-title" lang="ne">तपाईंको रोजाइ,<br /><span>हाम्रो पसल।</span></h1>
          <h2>PASALHO is coming to Birendranagar.</h2>
          <p className={styles.intro}>Help choose the groceries and everyday essentials for our first store.</p>
          <div className={styles.actions}>
            {foundingSignupEnabled
              ? <Link className={styles.primary} href="/founding-1000">Join Founding 1000 <ArrowRight size={17} aria-hidden /></Link>
              : <a className={styles.primary} href="#suggest">Suggest a product <ArrowRight size={17} aria-hidden /></a>}
            <Link className={styles.secondary} href="/shop">Browse products</Link>
          </div>
          <div className={styles.updates}>
            Opening date to be announced
            <Link href="/stores">Store updates <ArrowUpRight size={14} aria-hidden /></Link>
          </div>
        </div>
        </>}
      </section>
      <ProductSuggestion />
      <section className={`shell ${styles.community}`} aria-labelledby="pasalho-community-title">
        <h2 id="pasalho-community-title">More ways to get involved</h2>
        <div className={styles.tiles}>
          {foundingSignupEnabled && (
            <Link href="/founding-1000">
              <Users aria-hidden /><h3>Founding 1000</h3>
              <p>Register for free as a founding member.</p><ArrowUpRight aria-hidden />
            </Link>
          )}
          <Link href="/build-with-us">
            <MessageCircle aria-hidden /><h3>Share an idea</h3>
            <p>What would make shopping in Surkhet easier for you?</p><ArrowUpRight aria-hidden />
          </Link>
          <Link href="/suppliers">
            <Sprout aria-hidden /><h3>Supply PASALHO</h3>
            <p>Tell us about your farm, products or wholesale prices.</p><ArrowUpRight aria-hidden />
          </Link>
        </div>
      </section>
    </div>
  );
}
