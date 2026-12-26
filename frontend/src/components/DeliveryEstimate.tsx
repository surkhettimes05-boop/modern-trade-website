'use client';

import { useEffect, useState } from 'react';
import { Truck } from 'lucide-react';
import { formatPrice, MARKET } from '@/lib/market';
import { resilientFetch } from '@/lib/resilientFetch';
import { useShop } from './CommerceClient';

type Area = {
  municipality_id: number;
  municipality: string;
  ward_id: number;
  ward_number: number;
  delivery_fee: number;
  estimated_delivery_hours: number | null;
  minimum_order_value: number;
  free_delivery_threshold: number | null;
};

export function estimatedDate(hours?: number | null) {
  if (!hours || hours <= 0 || !Number.isFinite(Number(hours))) return '';
  return new Date(Date.now() + hours * 3600000).toLocaleDateString(MARKET.locale, {
    timeZone: MARKET.timezone, weekday: 'short', month: 'short', day: 'numeric',
  });
}

export function DeliveryEstimate({ subtotal, cart = false }: { subtotal: number | null; cart?: boolean }) {
  const { selectedStore, deliveryWard, selectWard, browseOnly, webCheckoutEnabled } = useShop();
  const store = selectedStore?.is_temporarily_closed ? undefined : selectedStore?.id;
  const [result, setResult] = useState<{ store: string; areas: Area[] | null }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!store) return;
    const controller = new AbortController();
    resilientFetch('/api/public/delivery-areas?store_id=' + encodeURIComponent(store), {
      signal: controller.signal, cache: 'no-store', timeoutMs: 6000, retries: 1,
    }).then(async response => {
      const areas: Area[] = await response.json();
      if (!response.ok || !Array.isArray(areas)) throw new Error();
      areas.sort((a, b) => a.municipality.localeCompare(b.municipality) || a.ward_number - b.ward_number);
      if (!controller.signal.aborted) setResult({ store, areas });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ store, areas: null });
    });
    return () => controller.abort();
  }, [store, attempt]);

  const areas = result?.store === store ? result?.areas : undefined;
  const area = areas?.find(a => String(a.ward_id) === deliveryWard);
  const minimum = area?.minimum_order_value || 0;
  const threshold = area?.free_delivery_threshold || 0;
  const target = Math.max(minimum, threshold);
  const date = estimatedDate(area?.estimated_delivery_hours);
  const free = area?.delivery_fee === 0 || (threshold > 0 && subtotal !== null && subtotal >= target);
  const shortfall = (goal: number) => formatPrice(Math.max(0, goal - (subtotal || 0)));
  return <section className="delivery-check" aria-label="Delivery estimate">
    <div className="delivery-heading"><Truck size={18} /> Delivery estimate</div>
    {!store ? <p>Choose an open store to check delivery.</p>
      : areas === undefined ? <p role="status">Checking delivery areas…</p>
      : areas === null ? <p>Delivery estimates unavailable. <button type="button" className="underline" onClick={() => { setResult(undefined); setAttempt(n => n + 1); }}>Try again</button></p>
      : !areas.length ? <p>No delivery areas listed. Ask the store about pickup.</p>
      : <select aria-label="Delivery area and ward" value={area?.ward_id ?? ''} onChange={e => selectWard(e.target.value)}>
          <option value="">Choose municipality and ward</option>
          {areas.map(a => <option value={a.ward_id} key={a.ward_id}>{a.municipality} · Ward {a.ward_number}</option>)}
        </select>}
    {area && <div aria-live="polite">
      {subtotal === null ? <p>Waiting for your cart price…</p> : <>
        <p><b>{date ? 'Estimated by ' + date : 'Timing to be confirmed'}</b> · {free ? 'Free delivery' : formatPrice(area.delivery_fee) + ' delivery'}</p>
        {subtotal < minimum && <p>Add {shortfall(minimum)} to meet the delivery minimum.</p>}
        {cart && area.delivery_fee > 0 && !threshold && <p>No free delivery offer for this ward.</p>}
        {area.delivery_fee > 0 && threshold > 0 && <>
          {cart && <progress aria-label="Progress to free delivery" max={target} value={Math.min(subtotal, target)} />}
          {subtotal < target && <p>{cart ? 'Add ' + shortfall(target) + ' more for free delivery' : 'Free delivery from ' + formatPrice(target)}</p>}
          {cart && subtotal >= target && <p>Free delivery threshold reached</p>}
        </>}
        <small>{cart ? 'Based on this cart' : 'Based on the selected quantity'} · {browseOnly && !webCheckoutEnabled ? 'Store confirms by WhatsApp' : 'Confirmed at checkout'}</small>
      </>}
    </div>}
  </section>;
}
