'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useShop } from '@/components/CommerceClient';
import { MARKET, formatPrice } from '@/lib/market';
import { resilientFetch } from '@/lib/resilientFetch';

type Division = { id: number; name_en?: string; name?: string; ward_number?: number; wards?: Division[] };
type DeliveryQuote = {
  key?: string;
  serviceable: boolean;
  reason?: string;
  zone_name?: string;
  delivery_fee?: number;
  free_delivery_threshold?: number;
  estimated_delivery_hours?: number;
};

function customerCsrf() {
  return document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || '';
}

function apiErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== 'object') return fallback;
  const error = (body as { error?: unknown }).error;
  return typeof error === 'string' && error.trim() ? error : fallback;
}

function quoteReason(reason: unknown): string {
  return typeof reason === 'string' && reason.trim()
    ? reason
    : 'This address is outside the current delivery area.';
}

export default function CheckoutPage() {
  const { items, selectedStore, clear, cartReady, cartSyncError, retryCartSync, pricingQuote, pricingQuoteNeedsConfirmation, requirePricingQuoteConfirmation, confirmPricingQuote, pricingBusy, pricingError, refreshPricingQuote } = useShop();
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'ESEWA' | 'KHALTI'>('COD');
  const [paymentOptions, setPaymentOptions] = useState<Array<'COD' | 'ESEWA' | 'KHALTI'>>(['COD']);
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [deliveryType, setDeliveryType] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY');
  const [municipalities, setMunicipalities] = useState<Division[]>([]);
  const [municipalityId, setMunicipalityId] = useState('');
  const [wardId, setWardId] = useState('');
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const catalogSubtotal = useMemo(
    () => items.reduce((total, item) => total + item.product.price * item.qty, 0),
    [items],
  );
  const subtotal = pricingQuote
    ? Number(pricingQuote.finalTotal)
    : authenticated === false
      ? catalogSubtotal
      : 0;
  const wards = useMemo(
    () =>
      municipalities.find(
        (candidate) => String(candidate.id) === municipalityId,
      )?.wards || [],
    [municipalities, municipalityId],
  );
  const quoteKey =
    deliveryType === 'DELIVERY' &&
    authenticated &&
    pricingQuote &&
    selectedStore &&
    municipalityId &&
    wardId
      ? [selectedStore.id, municipalityId, wardId, pricingQuote.quoteId, subtotal].join(':')
      : '';
  const activeQuote = quote?.key === quoteKey ? quote : null;

  useEffect(() => {
    const controller = new AbortController();
    resilientFetch('/api/auth/session/validate', {
      signal: controller.signal,
      credentials: 'include',
      cache: 'no-store',
    })
      .then((sessionResponse) => setAuthenticated(sessionResponse.ok))
      .catch(() => {
        if (!controller.signal.aborted) setAuthenticated(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!authenticated || !selectedStore) return;
    const controller = new AbortController();
    resilientFetch(
      `/api/checkout/service-areas?store_id=${encodeURIComponent(selectedStore.id)}`,
      { signal: controller.signal, credentials: 'include', cache: 'no-store' },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load delivery areas');
        const body: unknown = await response.json();
        setMunicipalities(Array.isArray(body) ? (body as Division[]) : []);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMunicipalities([]);
      });
    return () => controller.abort();
  }, [authenticated, selectedStore]);

  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    resilientFetch('/api/checkout/payment-options', {
      signal: controller.signal, credentials: 'include', cache: 'no-store',
    }).then(async (response) => {
      if (!response.ok) return;
      const body = await response.json() as { methods?: string[] };
      const methods = (body.methods || []).filter((method): method is 'COD' | 'ESEWA' | 'KHALTI' =>
        ['COD', 'ESEWA', 'KHALTI'].includes(method));
      if (!controller.signal.aborted && methods.includes('COD')) setPaymentOptions(methods);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [authenticated]);

  useEffect(() => {
    if (!quoteKey || !selectedStore) return;
    const controller = new AbortController();
    resilientFetch('/api/checkout/delivery-quote', {
      method: 'POST',
      credentials: 'include',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': customerCsrf(),
      },
      body: JSON.stringify({
        store_id: selectedStore.id,
        municipality_id: Number(municipalityId),
        ward_id: Number(wardId),
        order_value: subtotal,
      }),
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as DeliveryQuote;
        setQuote({
          ...body,
          key: quoteKey,
          serviceable: response.ok && body.serviceable !== false,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setQuote({
            key: quoteKey,
            serviceable: false,
            reason: 'Could not verify delivery area',
          });
        }
      });
    return () => controller.abort();
  }, [municipalityId, quoteKey, selectedStore, subtotal, wardId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStore) {
      setError('Choose an open Pasalho store before checkout.');
      return;
    }
    if (selectedStore.is_temporarily_closed) {
      setError('This store is temporarily closed and cannot accept orders.');
      return;
    }
    if (!authenticated) {
      setError('Continue with Google before placing an order.');
      return;
    }
    if (!cartReady) {
      setError(cartSyncError || 'Your cart is still being saved. Please wait and try again.');
      return;
    }
    if (deliveryType === 'DELIVERY' && !activeQuote?.serviceable) {
      setError(quoteReason(activeQuote?.reason));
      return;
    }

    const form = new FormData(event.currentTarget);
    const csrf = customerCsrf();
    const previousPriceQuote = pricingQuote;
    const quoteExpired = !previousPriceQuote || Date.parse(previousPriceQuote.expiresAt) <= Date.now();
    let acceptedPriceQuote: typeof previousPriceQuote;
    try {
      acceptedPriceQuote = await refreshPricingQuote();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not refresh authoritative pricing.');
      return;
    }
    if (!acceptedPriceQuote || Date.parse(acceptedPriceQuote.expiresAt) <= Date.now()) {
      setError('The authoritative price quote expired. Please review the updated cart and try again.');
      return;
    }
    const quoteChanged = previousPriceQuote && JSON.stringify({
      subtotal: previousPriceQuote.subtotal,
      discountTotal: previousPriceQuote.discountTotal,
      finalTotal: previousPriceQuote.finalTotal,
      items: previousPriceQuote.items.map(({ sku, quantity, regularUnitPrice, appliedUnitPrice, lineDiscount, lineTotal }) => [sku, quantity, regularUnitPrice, appliedUnitPrice, lineDiscount, lineTotal]),
    }) !== JSON.stringify({
      subtotal: acceptedPriceQuote.subtotal,
      discountTotal: acceptedPriceQuote.discountTotal,
      finalTotal: acceptedPriceQuote.finalTotal,
      items: acceptedPriceQuote.items.map(({ sku, quantity, regularUnitPrice, appliedUnitPrice, lineDiscount, lineTotal }) => [sku, quantity, regularUnitPrice, appliedUnitPrice, lineDiscount, lineTotal]),
    });
    if ((pricingQuoteNeedsConfirmation || quoteExpired || quoteChanged) && !window.confirm(
      `The authoritative price quote ${pricingQuoteNeedsConfirmation || quoteExpired ? 'expired or was refreshed' : 'changed'}. The updated payable amount is ${formatPrice(Number(acceptedPriceQuote.finalTotal))}. Continue?`,
    )) return;
    if (pricingQuoteNeedsConfirmation || quoteExpired || quoteChanged) confirmPricingQuote();
    const fingerprint = JSON.stringify({
      store: selectedStore.id,
      items: items.map((item) => [item.product.id, item.qty]).sort(),
      paymentMethod,
    });
    const idempotencyStorageKey = `pasalho-checkout-idempotency:${fingerprint}`;
    let idempotencyKey = sessionStorage.getItem(idempotencyStorageKey);
    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID();
      sessionStorage.setItem(idempotencyStorageKey, idempotencyKey);
    }

    setBusy(true);
    setError('');
    try {
      const cartResponse = await resilientFetch('/api/shopping-cart', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({ store_id: selectedStore.id }),
      });
      const cart = await cartResponse.json();
      if (!cartResponse.ok) throw new Error(apiErrorMessage(cart, 'Could not create cart'));

      const syncResponse = await resilientFetch(`/api/shopping-cart/${cart.id}/items`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({ items: items.map(item => ({ product_id: item.product.id, quantity: item.qty })) }),
      });
      if (!syncResponse.ok) {
        const syncBody = await syncResponse.json().catch(() => ({}));
        throw new Error(apiErrorMessage(syncBody, 'Could not synchronize cart'));
      }

      let deliveryAddressId: string | undefined;
      if (deliveryType === 'DELIVERY') {
        const addressResponse = await resilientFetch('/api/addresses', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify({
            municipality_id: Number(municipalityId),
            ward_id: Number(wardId),
            tole_locality: String(form.get('address') || '').trim(),
            postal_code: String(form.get('postal_code') || '').trim(),
            phone: String(form.get('phone') || '').trim(),
            address_type: 'HOME',
            metadata: { recipient_name: String(form.get('name') || '').trim() },
          }),
        });
        const savedAddress = await addressResponse.json().catch(() => ({}));
        if (!addressResponse.ok) {
          throw new Error(apiErrorMessage(savedAddress, 'Could not save delivery address'));
        }
        if (typeof savedAddress?.id !== 'string' || !savedAddress.id) {
          throw new Error('Could not save delivery address');
        }
        deliveryAddressId = savedAddress.id;
      }

      let payload =
        deliveryType === 'DELIVERY'
          ? {
              cart_id: cart.id,
              store_id: selectedStore.id,
              idempotency_key: idempotencyKey,
              delivery_type: 'DELIVERY',
              address_id: deliveryAddressId,
              shipping_name: form.get('name'),
              shipping_phone: form.get('phone'),
              shipping_address: form.get('address'),
              shipping_municipality_id: Number(municipalityId),
              shipping_ward_id: Number(wardId),
              shipping_postal_code: form.get('postal_code'),
              shipping_country: MARKET.countryCode,
              signed_quote_token: acceptedPriceQuote.signedQuoteToken,
            }
          : {
              cart_id: cart.id,
              store_id: selectedStore.id,
              idempotency_key: idempotencyKey,
              delivery_type: 'PICKUP',
              shipping_name: form.get('name'),
              shipping_phone: form.get('phone'),
              signed_quote_token: acceptedPriceQuote.signedQuoteToken,
            };

      const checkoutPath = `/api/checkout/${paymentMethod.toLowerCase()}`;
      let response = await resilientFetch(checkoutPath, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify(payload),
      });
      let result = await response.json();
      if (
        !response.ok &&
        response.status === 409 &&
        result &&
        typeof result === 'object' &&
        ['PRICING_CHANGED', 'QUOTE_EXPIRED'].includes((result as { code?: string }).code || '')
      ) {
        const refreshedQuote = await refreshPricingQuote();
        requirePricingQuoteConfirmation();
        const accepted = window.confirm(
          `The price changed before order creation. The updated payable amount is ${formatPrice(Number(refreshedQuote.finalTotal))}. Continue?`,
        );
        if (!accepted) throw new Error('Review the updated price before placing your order.');
        confirmPricingQuote();
        payload = { ...payload, signed_quote_token: refreshedQuote.signedQuoteToken };
        response = await resilientFetch(checkoutPath, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify(payload),
        });
        result = await response.json();
      }
      if (!response.ok) throw new Error(apiErrorMessage(result, 'Checkout failed'));

      const order = paymentMethod === 'COD' ? result : result.order;
      if (!order?.id) throw new Error('The order response was incomplete. Check order history before retrying.');
      sessionStorage.removeItem(idempotencyStorageKey);
      clear();
      if (paymentMethod !== 'COD') {
        localStorage.setItem('pasalho-pending-payment-order', order.id);
        router.push(`/account/orders/${order.id}/payment`);
      } else {
        router.push(`/account/orders/${order.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setBusy(false);
    }
  }

  if (!items.length) {
    return (
      <div className="shell page">
        <h1>Your cart is empty</h1>
        <Link href="/shop" className="primary-btn mt-6">Continue shopping</Link>
      </div>
    );
  }

  if (authenticated === false) {
    return (
      <div className="shell page max-w-xl">
        <h1>Sign in to checkout</h1>
        <p className="mt-3 text-slate-600">
          Continue with Google. If you are new to PASALHO, your account will be
          created automatically. You will enter a contact number for delivery.
        </p>
        <Link className="primary-btn mt-6" href="/account?next=/checkout">
          Sign in / create account
        </Link>
      </div>
    );
  }

  return (
    <div className="shell page">
      <h1>Checkout</h1>
      <p className="mt-2 text-slate-600">
        {selectedStore?.name || 'Choose a store'} · Prices include applicable taxes.
      </p>

      <form onSubmit={submit} className="mt-8 grid max-w-2xl gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <label>
          Full name
          <input required name="name" className="mt-1 w-full rounded border p-2" />
        </label>
        <label>
          Phone
          <input required name="phone" placeholder="98XXXXXXXX" className="mt-1 w-full rounded border p-2" />
        </label>

        <label>
          Fulfilment
          <select
            name="delivery_type"
            value={deliveryType}
            onChange={(event) => {
              setDeliveryType(event.target.value as 'DELIVERY' | 'PICKUP');
              setQuote(null);
            }}
            className="mt-1 w-full rounded border p-2"
          >
            <option value="DELIVERY">Delivery</option>
            <option value="PICKUP">Store pickup</option>
          </select>
        </label>

        {deliveryType === 'DELIVERY' ? (
          <>
            <label>
              Complete address / tole / landmark
              <textarea required name="address" rows={3} className="mt-1 w-full rounded border p-2" />
            </label>
            <div className="grid gap-4 md:grid-cols-2">
              <label>
                Municipality
                <select
                  required
                  value={municipalityId}
                  onChange={(event) => {
                    setMunicipalityId(event.target.value);
                    setWardId('');
                    setQuote(null);
                  }}
                  className="mt-1 w-full rounded border p-2"
                >
                  <option value="">Choose service area</option>
                  {municipalities.map((municipality) => (
                    <option key={municipality.id} value={municipality.id}>
                      {municipality.name_en || municipality.name || `Municipality ${municipality.id}`}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ward
                <select
                  required
                  value={wardId}
                  onChange={(event) => {
                    setWardId(event.target.value);
                    setQuote(null);
                  }}
                  disabled={!municipalityId}
                  className="mt-1 w-full rounded border p-2 disabled:bg-slate-100"
                >
                  <option value="">Choose ward</option>
                  {wards.map((ward) => (
                    <option key={ward.id} value={ward.id}>
                      Ward {ward.ward_number ?? ward.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Postal code
              <input required name="postal_code" inputMode="numeric" pattern="[0-9]{5}" className="mt-1 w-full rounded border p-2" />
            </label>

            {municipalityId && wardId ? (
              <div className={`rounded-xl border p-4 text-sm ${activeQuote?.serviceable ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                {activeQuote === null
                  ? 'Checking delivery availability…'
                  : activeQuote.serviceable
                    ? `${activeQuote.zone_name || 'Delivery area'} · Delivery ${formatPrice(Number(activeQuote.delivery_fee || 0))}${activeQuote.estimated_delivery_hours ? ` · about ${activeQuote.estimated_delivery_hours}h` : ''}`
                    : quoteReason(activeQuote.reason)}
              </div>
            ) : null}
          </>
        ) : (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            Your order will be prepared at {selectedStore?.name || 'the selected store'} for pickup.
          </p>
        )}

        <div className="rounded-xl bg-slate-50 p-4 text-sm">
          {pricingQuote ? <>
            <p className="mb-2 font-semibold">Confirmed order pricing</p>
            {pricingQuote.items.map((line) => <p key={line.sku} className="mb-2 flex justify-between gap-4"><span>{line.sku} × {line.quantity}<small className="block text-slate-500">Regular {formatPrice(Number(line.regularUnitPrice))} · Applied {formatPrice(Number(line.appliedUnitPrice))}</small></span><strong>{formatPrice(Number(line.lineTotal))}</strong></p>)}
            <p className="flex justify-between"><span>Regular subtotal</span><strong>{formatPrice(Number(pricingQuote.subtotal))}</strong></p>
            {Number(pricingQuote.discountTotal) > 0 && <p className="mt-2 flex justify-between"><span>{pricingQuote.campaignPromotion ? `Savings · ${pricingQuote.campaignPromotion.name}` : 'Savings'}</span><strong>-{formatPrice(Number(pricingQuote.discountTotal))}</strong></p>}
          </> : <p className="flex justify-between"><span>Products</span><strong>{pricingBusy ? 'Updating price…' : 'Price unavailable'}</strong></p>}
          <p className="mt-2 flex justify-between"><span>Delivery</span><strong>{deliveryType === 'PICKUP' ? formatPrice(0) : activeQuote?.serviceable ? formatPrice(Number(activeQuote.delivery_fee || 0)) : 'Calculated by area'}</strong></p>
          <p className="mt-3 flex justify-between border-t border-slate-200 pt-3 text-base"><span>Total</span><strong>{pricingQuote ? formatPrice(subtotal + (deliveryType === 'DELIVERY' && activeQuote?.serviceable ? Number(activeQuote.delivery_fee || 0) : 0)) : 'Price unavailable'}</strong></p>
          {pricingBusy && <p role="status" className="mt-2 text-slate-600">Refreshing authoritative prices…</p>}
          {pricingError && <p role="alert" className="mt-2 text-red-700">{pricingError}</p>}
        </div>

        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 font-semibold">Payment method</legend>
          <div className="grid gap-2">
            {paymentOptions.map((method) => <label key={method} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
              <input type="radio" name="payment_method" value={method}
                checked={paymentMethod === method} onChange={() => setPaymentMethod(method)} disabled={busy} />
              <span>{method === 'COD' ? 'Cash on delivery' : `${method === 'ESEWA' ? 'eSewa' : 'Khalti'} · sandbox hosted payment`}</span>
            </label>)}
          </div>
          {paymentMethod !== 'COD' && <p className="mt-3 text-sm text-slate-600">Your order stays pending until PASALHO verifies the provider status. Do not pay again while a payment is processing.</p>}
        </fieldset>

        {error ? <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p> : null}
        {!cartReady && <div role="status" className="rounded bg-amber-50 p-3 text-amber-900">{cartSyncError || 'Saving your cart before checkout…'}{cartSyncError && <button type="button" className="ml-2 underline" onClick={retryCartSync}>Retry cart sync</button>}</div>}
        <button
          disabled={
            busy ||
            !cartReady ||
            pricingBusy ||
            !pricingQuote ||
            authenticated !== true ||
            !selectedStore ||
            selectedStore.is_temporarily_closed ||
            (deliveryType === 'DELIVERY' && !activeQuote?.serviceable)
          }
          className="primary-btn"
        >
          {busy ? 'Placing order…' : paymentMethod === 'COD' ? 'Place COD order' : `Continue to ${paymentMethod === 'ESEWA' ? 'eSewa' : 'Khalti'}`}
        </button>
      </form>
    </div>
  );
}
