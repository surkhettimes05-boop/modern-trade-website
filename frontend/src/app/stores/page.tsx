'use client';
import { Clock, MapPin, Phone } from 'lucide-react';
import { LocationPicker, useShop } from '@/components/CommerceClient';
import JsonLd from '@/components/JsonLd';
import { WHATSAPP_ENQUIRY_URL } from '@/lib/whatsappOrder';
import { absoluteUrl } from '@/lib/seo';
import { storeHoursLines } from '@/lib/catalog';

export default function StoresPage() {
  const { stores, storeStatus, setSelectedStore, browseOnly, webCheckoutEnabled } = useShop();
  if (browseOnly && !webCheckoutEnabled) return <div className="shell page max-w-3xl">
    <p className="eyebrow">BIRENDRANAGAR · SURKHET</p>
    <h1 className="text-4xl font-bold">Store opening details</h1>
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
      <MapPin className="text-emerald-800" aria-hidden="true" />
      <h2 className="mt-4 text-2xl font-bold">Preparing to open in Birendranagar</h2>
      <p className="mt-3 text-slate-700">Our exact location, opening date, hours, pickup, and delivery areas will be published after they are confirmed.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a className="primary-btn" href={WHATSAPP_ENQUIRY_URL} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>
      </div>
    </div>
  </div>;
  const schema = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Pasalho stores in Birendranagar, Surkhet', url: absoluteUrl('/stores'), numberOfItems: stores.length, itemListElement: stores.map((store, index) => ({ '@type': 'ListItem', position: index + 1, item: { '@type': 'GroceryStore', name: store.name, address: store.address, telephone: store.phone, openingHours: typeof store.hours === 'string' ? store.hours : undefined, geo: store.latitude != null && store.longitude != null ? { '@type': 'GeoCoordinates', latitude: store.latitude, longitude: store.longitude } : undefined } })) };
  return <div className="shell page"><JsonLd data={schema} /><div className="page-head"><div><p className="eyebrow">BIRENDRANAGAR · SURKHET · NEPAL</p><h1>Pasalho stores in Birendranagar, Surkhet</h1><p>Browse published store details and choose a location to check current product availability, pickup and delivery options.</p></div><LocationPicker /></div>{storeStatus === 'loading' ? <p className="py-12 text-center">Loading stores…</p> : storeStatus === 'unavailable' ? <p role="status">Store details temporarily unavailable.</p> : stores.length ? <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{stores.map((store) => { const hours = storeHoursLines(store.hours); return <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" key={store.id}><MapPin className="text-emerald-700" /><h2 className="mt-3 text-xl font-bold">{store.name}</h2><p className="mt-2 text-slate-600">{store.address || 'Address unavailable'}</p><div className="mt-3 flex gap-2 text-sm text-slate-600"><Clock size={16} className="shrink-0" /><div>{hours.length ? hours.map((line) => <p key={line}>{line}</p>) : 'Hours vary by day'}</div></div>{store.phone && <p className="mt-2 flex gap-2 text-sm text-slate-600"><Phone size={16} />{store.phone}</p>}<button className="primary-btn mt-5" onClick={() => setSelectedStore(store)}>Use this store</button>{store.map_url && <a className="ml-3 text-sm font-semibold text-emerald-700" href={store.map_url} target="_blank" rel="noreferrer">Directions</a>}</article>; })}</div> : <section className="rounded-xl border border-slate-200 bg-white p-8"><h2 className="text-xl font-semibold">Store directory unavailable</h2><p className="mt-2 text-slate-600">Published store details will appear here when the location directory is available.</p></section>}</div>;
}
