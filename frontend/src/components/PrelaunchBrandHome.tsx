import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, MapPin, Sprout, MessageCircle, Users, ShoppingBasket } from 'lucide-react';
import styles from './PrelaunchBrandHome.module.css';

export function PrelaunchBrandHome({ foundingSignupEnabled }: { foundingSignupEnabled: boolean }) {
  return <>
    <div className={styles.brand}>
      <section className={`quick-hero shell ${styles.hero}`} aria-labelledby="pasalho-home-title">
        <div className={styles.heroCopy}>
          <span className={styles.kicker}><MapPin size={15} aria-hidden="true"/> BIRENDRANAGAR · SURKHET</span>
          <span className={styles.edition}>THE FIRST STORE · COMING SOON</span>
          <h1 id="pasalho-home-title">PASALHO is coming to Birendranagar.</h1>
          <p className={styles.nepali} lang="ne">किनमेलको नयाँ सोच</p>
          <p className={styles.intro}>Your town. Your supermarket. Help shape a new everyday shopping experience in Surkhet.</p>
          <div className={styles.actions}>
            {foundingSignupEnabled && <Link className={styles.primary} href="/founding-1000">Join Founding 1000 <ArrowRight size={17} aria-hidden="true"/></Link>}
            <Link className={foundingSignupEnabled ? styles.secondary : styles.primary} href="/shop">Browse products</Link>
            <Link className={styles.textLink} href="/stores">Store updates <ArrowRight size={15} aria-hidden="true"/></Link>
          </div>
          <p className={styles.status}><span aria-hidden="true"/> Opening details to be announced</p>
        </div>
        <div className={styles.heroArt}>
          <div className={styles.artInner}>
            <Image className={`quick-hero-image ${styles.illustration}`} src="/brand/surkhet-campaign-v2.webp" alt="Campaign artwork of a golden grocery basket filled with everyday essentials" fill unoptimized priority sizes="(max-width: 700px) 90vw, 48vw"/>
          </div>
          <div className={styles.artLabel}><span>MADE FOR SURKHET</span><strong>Everyday, reimagined.</strong></div><span className={styles.artNote}>Concept artwork · Not a stock listing</span>
        </div>
      </section>
      <section className={`shell ${styles.community}`} aria-labelledby="pasalho-community-title">
        <div className={styles.headingRow}>
          <div><p className={styles.overline}>THE PEOPLE BEHIND PASALHO</p><h2 id="pasalho-community-title">Let’s build it together.</h2></div>
          <p>Not just a new store. A new way to shop, shaped by the people who live here.</p>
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
