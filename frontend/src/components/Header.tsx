"use client";

import Link from "next/link";
import { Check, ChevronDown, Heart, MapPin, Menu, Search, UserRound, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CartButton, MegaMenu, SearchBox, useShop } from "./CommerceClient";
import { FOUNDING_FORM_URL } from "@/lib/founding";

export default function Header({ browseOnly = false, webCheckoutEnabled = false, membershipPortalEnabled = false, creatorPortalEnabled = false }: { browseOnly?: boolean; webCheckoutEnabled?: boolean; membershipPortalEnabled?: boolean; creatorPortalEnabled?: boolean }) {
  const [mega, setMega] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [locationQuery, setLocationQuery] = useState("");
  const locationTriggerRef = useRef<HTMLButtonElement>(null);
  const locationDialogRef = useRef<HTMLElement>(null);
  const { selectedStore, stores, setSelectedStore, loading } = useShop();
  const filteredStores = useMemo(() => {
    const query = locationQuery.trim().toLowerCase();
    return stores.filter((store) => !query || `${store.name} ${store.address || ""}`.toLowerCase().includes(query));
  }, [locationQuery, stores]);

  useEffect(() => {
    if (!locationOpen) return;
    const previousFocus = locationTriggerRef.current;
    const dialog = locationDialogRef.current;
    const background = Array.from(document.querySelectorAll<HTMLElement>('.utility, header.site-header, main, footer, .mobile-nav, .whatsapp-enquiry'));
    const priorInert = background.map((element) => element.inert);
    background.forEach((element) => { element.inert = true; });
    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog?.querySelector<HTMLInputElement>('input')?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setLocationOpen(false); return; }
      if (event.key !== 'Tab' || !dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, [tabindex]:not([tabindex="-1"])'));
      if (!controls.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      background.forEach((element, index) => { element.inert = priorInert[index]; });
      document.body.style.overflow = priorOverflow;
      previousFocus?.focus();
    };
  }, [locationOpen]);

  const dismissLocation = () => {
    try { localStorage.setItem("pasalho-location-dismissed", "1"); } catch { /* storage may be unavailable */ }
    setLocationOpen(false);
  };

  const chooseStore = (store: (typeof stores)[number]) => {
    setSelectedStore(store);
    try { localStorage.removeItem("pasalho-location-dismissed"); } catch { /* storage may be unavailable */ }
    setLocationOpen(false);
  };

  return <>
    <div className="utility"><div className="shell">
      {browseOnly ? <div className="delivery-location" aria-label="Store location to be announced in Birendranagar">
        <MapPin size={17} /><span><small>PREPARING IN BIRENDRANAGAR</small><b>Store location to be announced</b></span>
      </div> : <button ref={locationTriggerRef} className="delivery-location" type="button" onClick={() => setLocationOpen(true)} aria-haspopup="dialog" aria-expanded={locationOpen}>
        <MapPin size={17} />
        <span><small>LOCAL DELIVERY</small><b>{selectedStore?.name || "Choose your store"}</b></span>
        <ChevronDown size={15} />
      </button>}
      <nav><Link href="/contact">Contact</Link><Link href="/faq">Help</Link><Link href="/about">About</Link>{(!browseOnly || webCheckoutEnabled || membershipPortalEnabled) && <Link href="/account">Sign in</Link>}</nav>
    </div></div>
    <header className="site-header"><div className="shell header-row">
      <Link href="/" className="logo" aria-label="Pasalho home"><i>P</i><span>PASALHO</span></Link>
      <button className="category-trigger" onClick={() => setMega(!mega)} aria-expanded={mega}><Menu size={19} /> Categories</button>
      <SearchBox />
      <nav className="main-links"><Link href="/shop">Browse products</Link><a href={FOUNDING_FORM_URL} target="_blank" rel="noopener noreferrer">Join Founding 1000</a>{!browseOnly && <Link href="/offers">Offers</Link>}{(!browseOnly || membershipPortalEnabled) && <Link href="/membership">Membership</Link>}{creatorPortalEnabled && <Link href="/creator">Creator portal</Link>}<Link href="/contact">Contact</Link></nav>
      {browseOnly ? <div className="header-actions">{membershipPortalEnabled && <Link className="nav-action" href="/account"><UserRound /><span>Account</span></Link>}<CartButton /></div> : <div className="header-actions"><Link className="nav-action" href="/account"><UserRound /><span>Account</span></Link><Link className="nav-action" href="/account"><Heart /><span>Wishlist</span></Link><CartButton /></div>}
      <button className="mobile-menu" onClick={() => setMobile(!mobile)} aria-label="Menu" aria-expanded={mobile}> {mobile ? <X /> : <Menu />}</button>
    </div>
      {mega && <div className="mega-wrap"><MegaMenu open={mega} onClose={() => setMega(false)} /></div>}
      {mobile && <nav className="mobile-panel" aria-label="Mobile menu"><Link href="/shop" onClick={() => setMobile(false)}>Browse products</Link><a href={FOUNDING_FORM_URL} target="_blank" rel="noopener noreferrer" onClick={() => setMobile(false)}>Join Founding 1000</a>{(!browseOnly || membershipPortalEnabled) && <Link href="/membership" onClick={() => setMobile(false)}>Membership</Link>}{creatorPortalEnabled && <Link href="/creator" onClick={() => setMobile(false)}>Creator portal</Link>}<Link href="/contact" onClick={() => setMobile(false)}>Contact PASALHO</Link>{(!browseOnly || webCheckoutEnabled || membershipPortalEnabled) && <Link href="/account" onClick={() => setMobile(false)}>My account</Link>}</nav>}
    </header>
    {!browseOnly && locationOpen && <div className="store-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) dismissLocation(); }}>
      <section ref={locationDialogRef} className="store-dialog" role="dialog" aria-modal="true" aria-labelledby="store-dialog-title">
        <button className="store-dialog-close" type="button" onClick={dismissLocation} aria-label="Close store selector"><X size={20} /></button>
        <p className="store-dialog-welcome">Welcome to <b>PASALHO</b></p>
        <div className="store-dialog-title-row"><MapPin size={30} /><div><h2 id="store-dialog-title">Choose your delivery store</h2><p>See products and availability from a nearby PASALHO store.</p></div></div>
        <label className="store-dialog-search"><Search size={19} /><input value={locationQuery} onChange={(event) => setLocationQuery(event.target.value)} placeholder="Search Birendranagar or store name" /></label>
        <div className="store-dialog-list" aria-live="polite">
          {filteredStores.map((store) => <button className="store-dialog-option" key={store.id} type="button" onClick={() => chooseStore(store)} disabled={store.is_temporarily_closed}>
            <span className="store-dialog-pin"><MapPin size={18} /></span><span><b>{store.name}</b><small>{store.address || "Birendranagar, Surkhet"}{store.is_temporarily_closed ? " · Temporarily closed" : ""}</small></span>{selectedStore?.id === store.id ? <Check className="store-dialog-check" size={18} /> : <ChevronDown size={16} />}
          </button>)}
          {!stores.length && <p className="store-dialog-empty">{loading ? 'Loading nearby PASALHO stores…' : 'No store locations are currently available.'}</p>}
          {stores.length > 0 && filteredStores.length === 0 && <p className="store-dialog-empty">No stores match that search. Try another name.</p>}
        </div>
        <button className="store-dialog-later" type="button" onClick={dismissLocation}>Browse without choosing a store</button>
      </section>
    </div>}
  </>;
}
