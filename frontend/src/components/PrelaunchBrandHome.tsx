import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, MapPin, Sprout, MessageCircle, Users, ShoppingBasket } from 'lucide-react';
import { BasketMotion } from './BasketMotion';
import { useEffect, useState } from 'react';
import type { Campaign } from '@/lib/catalog';
import styles from './PrelaunchBrandHome.module.css';

function safeCampaignLink(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value, 'https://www.khaacho.com');
    return url.protocol === 'https:' ? url.href : null;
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
  return <>
    <div className={styles.brand}>
      <section className={`quick-hero shell ${styles.hero}`} style={campaign && !artwork ? { gridTemplateColumns: "1fr" } : undefined} aria-labelledby="pasalho-home-title">
        {campaign ? <>
          <div className={styles.heroCopy}>
            <h1 id="pasalho-home-title">{campaign.title_en}</h1>
            {campaign.subtitle_en && <h2 className={styles.nepali}>{campaign.subtitle_en}</h2>}
            {campaign.description_en && <p className={styles.intro}>{campaign.description_en}</p>}
            {campaign.terms_en && <p className={styles.status}>{campaign.terms_en}</p>}
            {cta && campaign.cta_text_en && <div className={styles.actions}>
              <a className={styles.primary} href={cta}>{campaign.cta_text_en} <ArrowRight size={17} aria-hidden="true"/></a>
            </div>}
          </div>
          {artwork && <div className={styles.heroArt}>
            <picture>
              {campaign.mobile_banner_image_url && <source media="(max-width: 850px)" srcSet={campaign.mobile_banner_image_url} />}
              <Image className={styles.illustration} src={artwork} alt="" fill unoptimized priority />
            </picture>
          </div>}
        </> : <>
        <div className={styles.heroCopy}>
          <span className={styles.kicker}><MapPin size={15} aria-hidden="true"/> BIRENDRANAGAR · SURKHET</span>
          
          <h1 id="pasalho-home-title" lang="ne">सुर्खेत, तयार छौ?</h1>
          <h2 className={styles.nepali}>PASALHO is coming to Birendranagar.</h2>
          <p className={styles.intro}>Which everyday essential belongs on our first shelf? Tell us the product, brand or pack size your family buys.</p>
          <div className={styles.actions}>
            <Link className={styles.primary} href={foundingSignupEnabled ? "/founding-1000" : "/build-with-us"}>{foundingSignupEnabled ? "Join Founding 1000" : "Suggest a product"} <ArrowRight size={17} aria-hidden="true"/></Link>
            <Link className={styles.secondary} href="/shop">Browse products</Link>
            <Link className={styles.textLink} href="/stores">Store updates <ArrowRight size={15} aria-hidden="true"/></Link>
          </div>
          <p className={styles.status}><span aria-hidden="true"/> Opening details to be announced</p>
        </div>
        <div className={styles.heroArt}>
          <div className={styles.artInner}>
            <Image className={`quick-hero-image ${styles.illustration}`} src="/brand/surkhet-campaign-v2.webp" alt="Campaign artwork of a golden grocery basket filled with everyday essentials" fill unoptimized priority sizes="(max-width: 700px) 90vw, 48vw"/>
            <BasketMotion />
          </div>
          <div className={styles.artLabel}><strong lang="ne">किनमेलको नयाँ सोच</strong></div><span className={styles.artNote}>Concept artwork · Not a stock listing</span>
        </div>
        </>}
      </section>
      <section className={`shell ${styles.community}`} aria-labelledby="pasalho-community-title">
        <div className={styles.headingRow}>
          <div><p className={styles.overline}>THE PEOPLE BEHIND PASALHO</p><h2 id="pasalho-community-title">Let’s build it together.</h2></div>
          <p>Choose how you’d like to take part.</p>
        </div>
        <div className={styles.tiles}>
          {foundingSignupEnabled && <Link href="/founding-1000" className={`${styles.tile} ${styles.founding}`}>
            <span className={styles.tileNumber}>01</span><Users size={28} aria-hidden="true"/>
            <span className={styles.tileHero}>1000<span>.</span></span>
            <h3>Founding 1000</h3><p>Free registration for our founding community.</p><span className={styles.tileCta}>Become a member <ArrowRight size={18} aria-hidden="true"/></span>
          </Link>}
          <Link href="/build-with-us" className={`${styles.tile} ${styles.feedback}`}>
            <span className={styles.tileNumber}>{foundingSignupEnabled ? '02' : '01'}</span><MessageCircle size={28} aria-hidden="true"/>
            <span className={styles.tileHero} lang="ne">तपाईंको<br/>सुझाव।</span>
            <h3>Build with us</h3><p>Tell us which products, brands and locations matter to you.</p><span className={styles.tileCta}>Share your ideas <ArrowRight size={18} aria-hidden="true"/></span>
          </Link>
          <Link href="/suppliers" className={`${styles.tile} ${styles.supply}`}>
            <span className={styles.tileNumber}>{foundingSignupEnabled ? '03' : '02'}</span><Sprout size={28} aria-hidden="true"/>
            <span className={styles.tileHero}>Grow together.</span>
            <h3>Become a supplier</h3><p>Share your wholesale catalogue, farm produce or quotation.</p><span className={styles.tileCta}>Partner with us <ArrowRight size={18} aria-hidden="true"/></span>
          </Link>
        </div>
      </section>
      <div className={`shell ${styles.catalogStrip}`}>
        <div className={styles.catalogIcon}><ShoppingBasket size={35} aria-hidden="true"/></div>
        <div><p className={styles.overline}>THE EVERYDAY RANGE</p><h2>Explore our catalogue preview.</h2><p>Stock and final prices are confirmed by our team.</p></div>
        <Link href="/shop" className={styles.darkButton}>Explore the range <ArrowRight size={18} aria-hidden="true"/></Link>
      </div>
    </div>
  </>;
}
