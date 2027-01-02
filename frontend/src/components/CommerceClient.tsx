'use client';
import { WHATSAPP_ENQUIRY_URL } from '@/lib/whatsappOrder';
import { MessageCircle as ChatIcon } from 'lucide-react';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image'; import Link from 'next/link';
import { ChevronDown, Heart, MapPin, Menu, MessageCircle, Minus, Plus, Search, ShoppingCart, Star, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { Campaign, formatPrice, isUnavailable, isVariableWeight, mapCategory, publishedProducts, Offer, Product, searchProducts, StorefrontCategory, Store, slugify } from '@/lib/catalog';
import { DeliveryEstimate } from './DeliveryEstimate';
import { BasketSuggestions } from './BasketSuggestions';
import { loadPreviewRows } from '@/lib/loadPreviewRows';
import { resilientFetch } from '@/lib/resilientFetch';
import { SuggestProductLink } from './SuggestionDraft';
import BrandLogo from '@/components/BrandLogo';

type CartItem = { product: Product; qty: number };
type ServerCartItem = { product_id: string; quantity: number };
const cartSnapshot = (value: CartItem[]) => JSON.stringify(value.map(({ product, qty }) => ({ product_id: product.id, quantity: qty })).sort((a, b) => a.product_id.localeCompare(b.product_id)));
function applyCartEdits(base: CartItem[], before: CartItem[], after: CartItem[]): CartItem[] {
  const result = new Map(base.map((item) => [item.product.id, { ...item }]));
  const original = new Map(before.map((item) => [item.product.id, item.qty]));
  for (const item of after) {
    const delta = item.qty - (original.get(item.product.id) || 0);
    if (delta) result.set(item.product.id, { product: item.product, qty: Math.min(999, (result.get(item.product.id)?.qty || 0) + delta) });
    original.delete(item.product.id);
  }
  for (const [id, qty] of original) {
    const current = result.get(id);
    if (current) result.set(id, { ...current, qty: current.qty - qty });
  }
  return [...result.values()].filter((item) => item.qty > 0);
}
type DisplayPrice = { sku: string; regularUnitPrice: string; appliedUnitPrice: string; savingPerUnit: string; promotionSnapshot: { id: string; name: string; version: number } | null };
type PricingQuoteItem = Omit<DisplayPrice, 'savingPerUnit'> & { quantity: string; lineDiscount: string; lineTotal: string };
type PricingQuote = { quoteId: string; channel: 'WEB'; items: PricingQuoteItem[]; subtotal: string; discountTotal: string; finalTotal: string; campaignPromotion: { id: string; name: string; promotionType: 'PERCENTAGE'; discountValue: string } | null; currency: 'NPR'; issuedAt: string; expiresAt: string; signedQuoteToken: string };
type RequestState = 'loading' | 'ready' | 'unavailable';
type ShopContext = { categoryStatus: RequestState; storeStatus: RequestState; browseOnly: boolean; webCheckoutEnabled: boolean; items: CartItem[]; products: Product[]; categories: StorefrontCategory[]; stores: Store[]; offers: Offer[]; campaigns: Campaign[]; selectedStore: Store | null; setSelectedStore: (store: Store) => void; deliveryWard: string; selectWard: (id: string) => void; add: (product: Product, openDrawer?: boolean, quantity?: number) => void; change: (id: string, delta: number) => void; clear: () => void; drawer: boolean; setDrawer: (value: boolean) => void; loading: boolean; catalogAvailable: boolean; authenticated: boolean | null; cartReady: boolean; cartSyncError: string; retryCartSync: () => void; pricingQuote: PricingQuote | null; pricingQuoteNeedsConfirmation: boolean; requirePricingQuoteConfirmation: () => void; confirmPricingQuote: () => void; pricingBusy: boolean; pricingError: string; refreshPricingQuote: () => Promise<PricingQuote>; };
const Ctx = createContext<ShopContext | null>(null);

export function CommerceProvider({ children, browseOnly = false, webCheckoutEnabled: initialWebCheckoutEnabled = false, initialProducts = [], initialCategories = [], initialStores = [], initialOffers = [], initialCampaigns = [] }: { children: React.ReactNode; browseOnly?: boolean; webCheckoutEnabled?: boolean; initialProducts?: Product[]; initialCategories?: StorefrontCategory[]; initialStores?: Store[]; initialOffers?: Offer[]; initialCampaigns?: Campaign[] }) {
  const [webCheckoutEnabled, setWebCheckoutEnabled] = useState(initialWebCheckoutEnabled);
  const [categoryStatus, setCategoryStatus] = useState<RequestState>(initialCategories.length ? 'ready' : 'loading');
  const [storeStatus, setStoreStatus] = useState<RequestState>(initialStores.length ? 'ready' : 'loading');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [waking, setWaking] = useState(false);
  const [products, setProducts] = useState<Product[]>(initialProducts); const [categories, setCategories] = useState<StorefrontCategory[]>(initialCategories); const [stores, setStores] = useState<Store[]>(initialStores); const [offers, setOffers] = useState<Offer[]>(initialOffers); const [campaigns, setCampaigns] = useState<Campaign[]>(initialCampaigns); const [loading, setLoading] = useState(!initialProducts.length); const [catalogAvailable, setCatalogAvailable] = useState(Boolean(initialProducts.length)); const [items, setItems] = useState<CartItem[]>([]); const [drawer, setDrawer] = useState(false); const [selectedStore, setSelectedStoreState] = useState<Store | null>(initialStores.find((store) => !store.is_temporarily_closed) || null); const [hydrated, setHydrated] = useState(false);
  const [authenticated, setAuthenticated] = useState<boolean | null>(browseOnly && !webCheckoutEnabled ? false : null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [authEpoch, setAuthEpoch] = useState(0);
  const [cartSyncError, setCartSyncError] = useState('');
  const [cartRetryEpoch, setCartRetryEpoch] = useState(0);
  const [cartSync, setCartSync] = useState<{ key: string; cartId: string; snapshot: string } | null>(null);
  const cartSessionKey = useRef('');
  const cartMutationVersion = useRef(0);
  const cartSyncInFlight = useRef(false);
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => {
    const refresh = () => setAuthEpoch((value) => value + 1);
    window.addEventListener('pasalho:customer-auth-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('pasalho:customer-auth-changed', refresh); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    if (!browseOnly || process.env.NEXT_PUBLIC_PRELAUNCH_LOCK === 'true') return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await resilientFetch('/api/public/checkout-status', { cache: 'no-store', signal: controller.signal });
        const body: unknown = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) {
          const enabled = Boolean(body && typeof body === 'object' && (body as { enabled?: unknown }).enabled === true);
          setWebCheckoutEnabled(enabled);
          if (!enabled) { setAuthenticated(false); setCustomerId(null); setCartSync(null); cartSessionKey.current = ''; }
        }
      } catch {
        if (!controller.signal.aborted) { setWebCheckoutEnabled(false); setAuthenticated(false); setCustomerId(null); setCartSync(null); cartSessionKey.current = ''; }
      }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 15_000);
    window.addEventListener('focus', refresh);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [browseOnly]);
  useEffect(() => {
    if (!browseOnly && initialStores.length) return;
    const controller = new AbortController();
    void resilientFetch('/api/public/stores', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Store listing unavailable');
        const body: unknown = await response.json();
        if (!Array.isArray(body)) throw new Error('Store listing invalid');
        if (controller.signal.aborted) return;
        const nextStores = body as Store[];
        setStores(nextStores);
        setStoreStatus('ready');
        setSelectedStoreState((current) =>
          nextStores.find((store) => store.id === current?.id && !store.is_temporarily_closed) ||
          nextStores.find((store) => !store.is_temporarily_closed) || null,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setStoreStatus(current => current === 'ready' ? current : 'unavailable');
      });
    return () => controller.abort();
  }, [browseOnly, webCheckoutEnabled, initialStores.length]);
  const [ward, setWard] = useState({ storeId: '', id: '' });
  const deliveryWard = ward.storeId === selectedStore?.id ? ward.id : '';
  const selectWard = (id: string) => {
    if (!selectedStore) return;
    const next = { storeId: selectedStore.id, id };
    setWard(next);
    try { sessionStorage.setItem('pasalho-delivery-ward', JSON.stringify(next)); } catch { /* Optional storage */ }
  };
  const [pricingQuote, setPricingQuote] = useState<PricingQuote | null>(null);
  const [pricingQuoteNeedsConfirmation, setPricingQuoteNeedsConfirmation] = useState(false);
  const [pricingBusy, setPricingBusy] = useState(false);
  const [pricingError, setPricingError] = useState('');
  const quoteRequestId = useRef(0);
  const csrf = () => decodeURIComponent(document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || '');
  const requestPricingQuote = useCallback(async (signal?: AbortSignal) => {
    if (authenticated !== true || !selectedStore || !items.length) {
      throw new Error('Sign in, choose a store, and add products before requesting a quote.');
    }
    const requestId = ++quoteRequestId.current;
    const quoteItems = items.map(({ product, qty }) => {
      if (!product.sku) throw new Error(`${product.name} is missing its SKU and cannot be priced.`);
      return { sku: product.sku, quantity: qty };
    });
    const response = await resilientFetch('/api/customer-pricing/web/quotes', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      signal,
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify({ store_id: selectedStore.id, items: quoteItems }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.quote) {
      throw new Error(typeof body.error === 'string' ? body.error : 'Could not get an authoritative price quote.');
    }
    if (requestId === quoteRequestId.current) setPricingQuote(body.quote as PricingQuote);
    return body.quote as PricingQuote;
  }, [authenticated, items, selectedStore]);
  const refreshPricingQuote = useCallback(async () => {
    setPricingBusy(true);
    setPricingError('');
    try {
      const quote = await requestPricingQuote();
      return quote;
    } catch (error) {
      setPricingQuote(null);
      setPricingError(error instanceof Error ? error.message : 'Could not get an authoritative price quote.');
      throw error;
    } finally {
      setPricingBusy(false);
    }
  }, [requestPricingQuote]);
  useEffect(() => {
    if (browseOnly && !webCheckoutEnabled && authEpoch === 0) return;
    const controller = new AbortController();
    resilientFetch('/api/auth/session/validate', {
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = response.ok ? await response.json() : null;
        if (controller.signal.aborted) return;
        const id = typeof body?.customer?.id === 'string' ? body.customer.id : null;
        setAuthenticated(Boolean(id));
        setCustomerId(id);
        if (!id) {
          setCartSync(null);
          cartSessionKey.current = '';
          if (localStorage.getItem('pasalho-cart-owner')) {
            localStorage.removeItem('pasalho-cart-owner');
            localStorage.removeItem('pasalho-cart-source');
            localStorage.removeItem('pasalho-cart-dirty');
            localStorage.removeItem('pasalho-cart-merge-pending');
            setItems([]);
          }
        }
      })
      .catch(() => { if (!controller.signal.aborted) { setAuthenticated(false); setCustomerId(null); setCartSync(null); cartSessionKey.current = ''; } });
    return () => controller.abort();
  }, [browseOnly, webCheckoutEnabled, authEpoch]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    quoteRequestId.current += 1;
    const timer = window.setTimeout(() => {
      if (!active) return;
      if (browseOnly && !webCheckoutEnabled) {
        setPricingQuote(null);
        setPricingQuoteNeedsConfirmation(false);
        setPricingBusy(false);
        setPricingError('');
        return;
      }
      if (authenticated !== true || !selectedStore || !items.length) {
        setPricingQuote(null);
        setPricingQuoteNeedsConfirmation(false);
        setPricingBusy(false);
        setPricingError('');
        return;
      }
      setPricingQuote(null);
      setPricingBusy(true);
      setPricingError('');
      requestPricingQuote(controller.signal)
        .catch((error) => {
          if (active && !controller.signal.aborted) {
            setPricingError(error instanceof Error ? error.message : 'Could not get an authoritative price quote.');
          }
        })
        .finally(() => { if (active) setPricingBusy(false); });
    }, 0);
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, [authenticated, browseOnly, webCheckoutEnabled, items, selectedStore, requestPricingQuote]);
  useEffect(() => {
    if (!pricingQuote) return;
    const delay = Date.parse(pricingQuote.expiresAt) - Date.now();
    const timer = window.setTimeout(() => {
      setPricingQuoteNeedsConfirmation(true);
      void refreshPricingQuote().catch(() => undefined);
    }, Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [pricingQuote, refreshPricingQuote]);
  useEffect(() => { const timer = window.setTimeout(() => { try { const saved = localStorage.getItem('pasalho-cart-v1'); if (saved) { const parsed = JSON.parse(saved); if (Array.isArray(parsed)) { setItems(parsed); if (parsed.length && !localStorage.getItem('pasalho-cart-owner') && !localStorage.getItem('pasalho-cart-source')) localStorage.setItem('pasalho-cart-source', crypto.randomUUID()); } } const storeId = localStorage.getItem('pasalho-store'); if (storeId) setSelectedStoreState(current => current?.id === storeId ? current : { id: storeId, name: 'Selected store' });
    const area = JSON.parse(sessionStorage.getItem('pasalho-delivery-ward') || 'null');
    if (area?.storeId && typeof area.id === 'string') setWard(area); } catch { /* ignore malformed browser state */ } finally { setHydrated(true); } }, 0); return () => window.clearTimeout(timer); }, []);
  useEffect(() => { if (hydrated) localStorage.setItem('pasalho-cart-v1', JSON.stringify(items)); }, [hydrated, items]);
  useEffect(() => { if (!hydrated || !products.length) return; const timer = window.setTimeout(() => { const productsById = new Map(products.map((product) => [product.id, product])); setItems((current) => current.map((item) => { const product = productsById.get(item.product.id); return product ? { ...item, product } : item; })); }, 0); return () => window.clearTimeout(timer); }, [hydrated, products]);
  useEffect(() => {
    if (!hydrated || !customerId || !selectedStore || !products.length || (browseOnly && !webCheckoutEnabled)) return;
    const key = `${customerId}:${selectedStore.id}`;
    if (cartSessionKey.current === key) return;
    cartSessionKey.current = key;
    let active = true;
    const reconcile = async () => {
      let localBefore = itemsRef.current;
      const version = cartMutationVersion.current;
      const owner = localStorage.getItem('pasalho-cart-owner');
      let sourceId = localStorage.getItem('pasalho-cart-source');
      if (owner && owner !== customerId) {
        localBefore = [];
        sourceId = null;
        localStorage.removeItem('pasalho-cart-source');
        localStorage.removeItem('pasalho-cart-dirty');
        localStorage.removeItem('pasalho-cart-merge-pending');
        setItems([]);
      }
      if (localBefore.length && !owner && !sourceId) {
        sourceId = crypto.randomUUID();
        localStorage.setItem('pasalho-cart-source', sourceId);
      }
      const headers = { 'Content-Type': 'application/json', 'x-csrf-token': csrf() };
      let cartId: string;
      let rows: ServerCartItem[];
      let mergeBefore = localBefore;
      const pendingRaw = localStorage.getItem('pasalho-cart-merge-pending');
      if (sourceId && (localBefore.length || pendingRaw)) {
        const pending = pendingRaw ? JSON.parse(pendingRaw) as { store_id: string; source_id: string; items: ServerCartItem[] } : null;
        const mergeItems: ServerCartItem[] = pending?.source_id === sourceId && pending.store_id === selectedStore.id && Array.isArray(pending.items)
          ? pending.items : JSON.parse(cartSnapshot(localBefore));
        const catalog = new Map(products.map((product) => [product.id, product]));
        mergeBefore = mergeItems.map((row) => ({ product: catalog.get(row.product_id)!, qty: row.quantity }));
        if (mergeBefore.some((item) => !item.product)) throw new Error('A browser cart product is no longer in the catalogue. Please review your cart.');
        const payload = { store_id: selectedStore.id, source_id: sourceId, items: mergeItems };
        localStorage.setItem('pasalho-cart-merge-pending', JSON.stringify(payload));
        const response = await resilientFetch('/api/shopping-cart/merge-browser', { method: 'POST', credentials: 'include', headers, body: JSON.stringify(payload) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (body.code === 'CART_REVIEW_REQUIRED') localStorage.removeItem('pasalho-cart-merge-pending');
          const issue = Array.isArray(body.issues) ? body.issues[0] as { product_id?: string; code?: string } | undefined : undefined;
          const affectedProduct = products.find((product) => product.id === issue?.product_id);
          throw new Error(issue?.code
            ? `${affectedProduct?.name || 'A cart product'}: ${issue.code.replaceAll('_', ' ').toLowerCase()}. Adjust your cart and retry.`
            : typeof body.error === 'string' ? body.error : 'Could not merge your browser cart.');
        }
        cartId = body.cart_id;
        rows = body.items;
      } else {
        const response = await resilientFetch('/api/shopping-cart', { method: 'POST', credentials: 'include', headers, body: JSON.stringify({ store_id: selectedStore.id }) });
        const cart = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof cart.error === 'string' ? cart.error : 'Could not load your saved cart.');
        cartId = cart.id;
        if (owner === customerId && localStorage.getItem('pasalho-cart-dirty') === '1') {
          if (localBefore.some((item) => !products.some((product) => product.id === item.product.id))) throw new Error('A cart product is no longer in the catalogue. Please review your cart.');
          const snapshot = cartSnapshot(localBefore);
          const syncResponse = await resilientFetch(`/api/shopping-cart/${cartId}/items`, { method: 'PUT', credentials: 'include', headers, body: JSON.stringify({ items: JSON.parse(snapshot) }) });
          if (!syncResponse.ok) { const body = await syncResponse.json().catch(() => ({})); throw new Error(typeof body.error === 'string' ? body.error : 'Could not save your cart.'); }
          rows = JSON.parse(snapshot);
        } else {
          const itemsResponse = await resilientFetch(`/api/shopping-cart/${cartId}/items`, { credentials: 'include', cache: 'no-store' });
          if (!itemsResponse.ok) throw new Error('Could not load your saved cart.');
          rows = await itemsResponse.json();
        }
      }
      if (!active) return;
      const catalog = new Map(products.map((product) => [product.id, product]));
      if (!Array.isArray(rows) || rows.some((row) => !catalog.has(row.product_id))) throw new Error('A saved cart product is no longer in the catalogue. Please contact support before changing your cart.');
      const base = rows.flatMap((row) => { const product = catalog.get(row.product_id); return product ? [{ product, qty: Number(row.quantity) }] : []; });
      localStorage.setItem('pasalho-cart-owner', customerId);
      localStorage.removeItem('pasalho-cart-source');
      localStorage.removeItem('pasalho-cart-merge-pending');
      const changedDuringMerge = cartMutationVersion.current !== version || cartSnapshot(mergeBefore) !== cartSnapshot(localBefore);
      if (!changedDuringMerge) localStorage.removeItem('pasalho-cart-dirty');
      else localStorage.setItem('pasalho-cart-dirty', '1');
      setCartSync({ key, cartId, snapshot: cartSnapshot(base) });
      setItems((current) => changedDuringMerge ? applyCartEdits(base, mergeBefore, current) : base);
      setCartSyncError('');
    };
    void reconcile().catch((error) => { if (active) { cartSessionKey.current = ''; setCartSyncError(error instanceof Error ? error.message : 'Could not sync your cart.'); } });
    return () => { active = false; if (cartSessionKey.current === key) cartSessionKey.current = ''; };
  }, [hydrated, customerId, selectedStore, products, browseOnly, webCheckoutEnabled, cartRetryEpoch]);
  useEffect(() => {
    if (!cartSync || cartSync.key !== `${customerId}:${selectedStore?.id}` || cartSync.snapshot === cartSnapshot(items) || cartSyncInFlight.current) return;
    const snapshot = cartSnapshot(items);
    const timer = window.setTimeout(() => {
      if (cartSyncInFlight.current) return;
      cartSyncInFlight.current = true;
      void resilientFetch(`/api/shopping-cart/${cartSync.cartId}/items`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf() }, body: JSON.stringify({ items: JSON.parse(snapshot) }) })
        .then(async (response) => { if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(typeof body.error === 'string' ? body.error : 'Could not save your cart.'); } setCartSync((current) => current?.key === cartSync.key ? { ...current, snapshot } : current); if (cartSnapshot(itemsRef.current) === snapshot) localStorage.removeItem('pasalho-cart-dirty'); setCartSyncError(''); })
        .catch((error) => setCartSyncError(error instanceof Error ? error.message : 'Could not save your cart.'))
        .finally(() => { cartSyncInFlight.current = false; if (cartSessionKey.current !== cartSync.key) setCartRetryEpoch((value) => value + 1); });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [items, cartSync, customerId, selectedStore, cartRetryEpoch]);
  // Retry failed preview reads on reconnect. Never replay checkout or cart writes.
  useEffect(() => {
    if (!browseOnly || webCheckoutEnabled || loading ||
        (catalogAvailable && categoryStatus !== 'unavailable')) return;
    const reconnect = () => {
      if (!catalogAvailable) setLoading(true);
      if (categoryStatus === 'unavailable') setCategoryStatus('loading');
      setCatalogAttempt(n => n + 1);
    };
    window.addEventListener('online', reconnect, { once: true });
    return () => window.removeEventListener('online', reconnect);
  }, [browseOnly, webCheckoutEnabled, loading, catalogAvailable, categoryStatus]);
  useEffect(() => {
    if (initialProducts.length && initialCategories.length && initialStores.length && initialCampaigns.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    const fetchArray = async <T,>(url: string): Promise<T[]> => {
      const response = await resilientFetch(url, { signal, timeoutMs: 5000, retries: 1 });
      if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
      const body: unknown = await response.json();
      if (!Array.isArray(body)) throw new Error('Catalog response is invalid');
      return body;
    };

    // A missing offer or store must not wipe out a published catalogue.
    // Preserve server-rendered data on transport errors, but respect a valid
    // empty array (e.g. after the last product has been unpublished).
    type Row = Record<string, unknown>;
    const preview = browseOnly && !webCheckoutEnabled;
    const productUrl = '/api/public/products?limit=2500';
    void (preview && !initialProducts.length
      ? loadPreviewRows<Row>(productUrl, signal, resilientFetch, () => setWaking(true))
      : fetchArray<Row>(productUrl))
      .then(rows => {
        if (signal.aborted) return;
        setProducts(publishedProducts(rows));
        setCatalogAvailable(true);
      })
      .catch(() => { if (!signal.aborted) setCatalogAvailable(previous => previous || initialProducts.length > 0); })
      .finally(() => { if (!signal.aborted) { setLoading(false); setWaking(false); } });
    void (preview && !initialCategories.length
      ? loadPreviewRows<Row>('/api/public/categories', signal, resilientFetch, () => {})
      : fetchArray<Row>('/api/public/categories'))
      .then(rows => {
        if (signal.aborted) return;
        setCategories(rows.map(mapCategory));
        setCategoryStatus('ready');
      })
      .catch(() => { if (!signal.aborted && !initialCategories.length) setCategoryStatus('unavailable'); });
    void fetchArray<Offer>('/api/public/offers')
      .then(rows => { if (!signal.aborted) setOffers(rows); })
      .catch(() => { if (!signal.aborted) setOffers([]); });
    void fetchArray<Campaign>('/api/public/campaigns?channel=WEB')
      .then(rows => { if (!signal.aborted) setCampaigns(rows); })
      .catch(() => { if (!signal.aborted) setCampaigns([]); });
    return () => controller.abort();
  }, [initialCategories.length, initialProducts.length, initialStores.length, initialCampaigns.length, browseOnly, webCheckoutEnabled, catalogAttempt]);
  const selected = (store: Store) => { setSelectedStoreState(store); localStorage.setItem('pasalho-store', store.id); };
  const noteCartMutation = () => { cartMutationVersion.current += 1; if (localStorage.getItem('pasalho-cart-owner')) localStorage.setItem('pasalho-cart-dirty', '1'); };
  const add = (product: Product, openDrawer = true, quantity = 1) => {
    if (!cartSync && !localStorage.getItem('pasalho-cart-owner') && !localStorage.getItem('pasalho-cart-source')) {
      localStorage.setItem('pasalho-cart-source', crypto.randomUUID());
    }
    noteCartMutation();
    setItems((current) => current.some(item => item.product.id === product.id)
      ? current.map(item => item.product.id === product.id ? { ...item, qty: Math.min(999, item.qty + quantity) } : item)
      : [...current, { product, qty: Math.min(quantity, 999) }]);
    if (openDrawer) setDrawer(true);
  };
  const change = (id: string, delta: number) => { noteCartMutation(); setItems((current) => current.map((item) => item.product.id === id ? { ...item, qty: Math.min(999, item.qty + delta) } : item).filter((item) => item.qty > 0)); };
  const clear = () => { cartMutationVersion.current += 1; setItems([]); setCartSync(null); cartSessionKey.current = ''; localStorage.removeItem('pasalho-cart-owner'); localStorage.removeItem('pasalho-cart-source'); localStorage.removeItem('pasalho-cart-dirty'); localStorage.removeItem('pasalho-cart-merge-pending'); setCartRetryEpoch((value) => value + 1); setPricingQuoteNeedsConfirmation(false); setDrawer(false); };
  const requirePricingQuoteConfirmation = () => setPricingQuoteNeedsConfirmation(true);
  const confirmPricingQuote = () => setPricingQuoteNeedsConfirmation(false);
  const cartReady = Boolean(authenticated && customerId && selectedStore && cartSync?.key === `${customerId}:${selectedStore.id}` && cartSync.snapshot === cartSnapshot(items) && !cartSyncError);
  return <Ctx.Provider value={{ categoryStatus, storeStatus, browseOnly, webCheckoutEnabled, deliveryWard, selectWard, items, products, categories, stores, offers, campaigns, selectedStore, setSelectedStore: selected, add, change, clear, drawer, setDrawer, loading, catalogAvailable, authenticated, cartReady, cartSyncError, retryCartSync: () => setCartRetryEpoch((value) => value + 1), pricingQuote, pricingQuoteNeedsConfirmation, requirePricingQuoteConfirmation, confirmPricingQuote, pricingBusy, pricingError, refreshPricingQuote }}>
    {browseOnly && !webCheckoutEnabled && !catalogAvailable && (waking || !loading) && (
      <div className="shell" role="status" style={{ paddingBlock: 12 }}>
        {loading ? 'The catalogue is taking longer to load. Retrying automatically…' :
          <button type="button" onClick={() => { setLoading(true); setCatalogAttempt(n => n + 1); }}>Retry loading products</button>}{' '}
        <Link href="/contact">Contact PASALHO about stock and prices</Link>
      </div>
    )}
    {browseOnly && !webCheckoutEnabled && catalogAvailable && !loading && categoryStatus === 'unavailable' && (
      <div className="shell" role="status" style={{ paddingBlock: 12 }}>
        Categories could not load.{' '}
        <button type="button" onClick={() => { setCategoryStatus('loading'); setCatalogAttempt(n => n + 1); }}>Retry categories</button>
      </div>
    )}
    {children}<BasketShortcut /><CartDrawer /></Ctx.Provider>;
}
export const useShop = () => { const value = useContext(Ctx); if (!value) throw new Error('shop provider missing'); return value; };

export function SearchBox() {
  const { products, browseOnly, loading, catalogAvailable } = useShop();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const result = useMemo(() => open ? searchProducts(products, query).slice(0, 8) : [], [open, products, query]);
  const selected = result[active];
  const closeSearch = () => { setOpen(false); setActive(-1); };

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.isComposing
        && !document.querySelector('dialog[open], [aria-modal="true"]')) {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
        setOpen(true);
      }
    };
    const dismiss = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) closeSearch();
    };
    document.addEventListener('keydown', shortcut);
    document.addEventListener('pointerdown', dismiss);
    return () => {
      document.removeEventListener('keydown', shortcut);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, []);

  useEffect(() => {
    if (selected) document.getElementById('product-option-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [selected, active]);

  return (
    <div className="search-wrap" ref={wrapper}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closeSearch(); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          input.current?.focus();
          closeSearch();
        }
      }}>
      <label className="search-box">
        <Search size={21} aria-hidden />
        <input ref={input} value={query} autoComplete="off" maxLength={120}
          onChange={event => { setQuery(event.target.value); setActive(-1); setOpen(true); }}
          onFocus={() => { setActive(-1); setOpen(true); }}
          onClick={() => setOpen(true)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              const count = open ? result.length : Math.min(searchProducts(products, query).length, 8);
              if (count) setActive(event.key === 'ArrowDown' ? (active + 1) % count : active <= 0 ? count - 1 : active - 1);
            } else if (event.key === 'Enter' && open && (selected || (query.trim() && result.length))) {
              event.preventDefault();
              closeSearch();
              input.current?.blur();
              router.push('/product/' + (selected || result[0]).slug);
            }
          }}
          placeholder="Search products · सामान खोज्नुहोस्" aria-label="Search products" role="combobox"
          aria-autocomplete="list" aria-expanded={open && !!result.length}
          aria-controls={open && result.length ? 'product-search-results' : undefined}
          aria-activedescendant={selected ? 'product-option-' + active : undefined} />
        <kbd aria-hidden>Ctrl K</kbd>
      </label>
      {open && <div className="search-panel">
        {result.length ? (
          <>
            {browseOnly && <p className="search-meta">Preview · Prices and stock subject to confirmation</p>}
            <div role="listbox" id="product-search-results" aria-label="Product search results">
              {result.map((product, i) => (
                <Link href={`/product/${product.slug}`} prefetch={false} className="search-result" key={product.id}
                  onClick={closeSearch} tabIndex={-1} role="option" id={'product-option-' + i} aria-selected={active === i}>
                  <Image src={product.image} alt="" width={56} height={56} />
                  <span><b>{product.name}</b><small>{[product.category, product.unit].filter(Boolean).join(' · ')}</small></span>
                  <strong>{formatPrice(product.price)}</strong>
                </Link>
              ))}
            </div>
          </>
        ) : (
          <div className="p-3 text-sm">
            <p role="status">{loading ? 'Loading products…' : !catalogAvailable ? 'Catalogue temporarily unavailable.' : 'No matching products.'}</p>
            {!loading && browseOnly && <SuggestProductLink query={query} onSelect={closeSearch} />}
          </div>
        )}
      </div>}
    </div>
  );
}

export function MegaMenu({ open, onClose }: { open: boolean; onClose: () => void }) { const { categories } = useShop(); const [active, setActive] = useState<StorefrontCategory | null>(null); const current = active || categories[0]; if (!open) return null; return <div className="mega" role="dialog" aria-label="Shop categories"><div className="mega-depts">{categories.slice(0, 8).map((category) => <button className={current?.id === category.id ? 'active' : ''} onMouseEnter={() => setActive(category)} onFocus={() => setActive(category)} key={category.id}>{category.name}<span>›</span></button>)}</div><div><p className="eyebrow">Explore {current?.name}</p><div className="mega-links"><Link onClick={onClose} href={current ? `/category/${current.slug || slugify(current.name)}` : '/shop'}>Shop all</Link><Link onClick={onClose} href="/offers">Offers</Link></div></div></div>; }

export function ProductCard({ product, compact = false }: { product: Product; compact?: boolean }) {
  const { add, change, items, browseOnly, webCheckoutEnabled } = useShop();
  const qty = items.find(item => item.product.id === product.id)?.qty ?? 0;
  const unavailable = isUnavailable(product);
  const variableWeight = isVariableWeight(product);
  const requestOnly = browseOnly && !webCheckoutEnabled;
  const addLabel = qty ? `Increase quantity of ${product.name}` : requestOnly
    ? `Add to WhatsApp request: ${product.name}` : `Add to cart: ${product.name}`;
  const href = `/product/${product.slug}`;
  const save = product.originalPrice ? Math.round((1 - product.price / product.originalPrice) * 100) : 0;
  return <article className={`product-card ${compact ? 'compact' : ''}`}>
    <div className="product-image">
      <Link href={href}><Image src={product.image} fill sizes="(max-width: 600px) 70vw, 260px" alt={product.imageIllustrative ? `Illustrative ingredient photo for ${product.name}` : product.image === '/placeholder-product.svg' ? 'Product photo pending' : product.name} /></Link>
      {product.imageIllustrative && <span className="illustrative-badge">Illustrative photo</span>}
      {!browseOnly && save ? <span className="deal-badge">Save {save}%</span> : null}
      {!browseOnly && <button className="wish" aria-label={`Wishlist ${product.name}`}><Heart size={19} /></button>}
      {!variableWeight && (!unavailable || qty > 0) && (
        <div className="product-quick-add">
          {qty > 0 && <>
            <button type="button" onClick={() => change(product.id, -1)} aria-label={`Decrease quantity of ${product.name}`}><Minus size={18} aria-hidden="true" /></button>
            <output aria-label={`Quantity of ${product.name}`}>{qty}</output>
          </>}
          <button type="button" onClick={() => add(product, false)} disabled={unavailable || qty >= 999} aria-label={product.unit ? addLabel + ' · ' + product.unit : addLabel}><Plus size={20} aria-hidden="true" /></button>
        </div>
      )}
    </div>
    <div className="product-copy">{product.brand !== 'Brand not specified' && <span className="brand">{product.brand}</span>}<Link href={href}><h3>{product.name}</h3>
        {product.unit && <span className="block text-sm text-slate-700">{product.unit}</span>}
      </Link>{!browseOnly && <div className="rating"><Star size={14} fill="currentColor" /> {product.rating || '—'} <span>({product.reviews})</span></div>}
      <div className="price-row"><div><strong>{formatPrice(product.price)}</strong>{!browseOnly && product.originalPrice ? <del>{formatPrice(product.originalPrice)}</del> : null}</div></div>
      <p className="stock">{browseOnly ? 'Indicative price · Stock not yet confirmed' : `● ${product.availability}`}</p>
      {unavailable ? <p className="stock">Currently unavailable</p> : variableWeight ? <Link className="product-quantity-link" href={href}>View details</Link> : null}
    </div>
  </article>;
}
export function Quantity({ id, qty }: { id: string; qty: number }) { const { change } = useShop(); return <div className="quantity"><button onClick={() => change(id, -1)} aria-label="Decrease quantity"><Minus size={16} /></button><span>{qty}</span><button onClick={() => change(id, 1)} aria-label="Increase quantity"><Plus size={16} /></button></div>; }
export function CartButton() { const { items, setDrawer } = useShop(); const count = items.reduce((n, item) => n + item.qty, 0); return <button className="nav-action" onClick={() => setDrawer(true)} aria-label={`Cart with ${count} items`}><ShoppingCart /><span>Cart</span>{count ? <i>{count}</i> : null}</button>; }

function BasketShortcut() {
  const { items, setDrawer, browseOnly, webCheckoutEnabled } = useShop();
  const pathname = usePathname();
  const count = items.reduce((total, item) => total + item.qty, 0);
  if (!count || (pathname !== '/' && !/^\/(?:shop|category|product)(?:\/|$)/.test(pathname))) return null;
  return (
    <button type="button" className="basket-shortcut" onClick={() => setDrawer(true)}>
      <ShoppingCart size={19} aria-hidden="true" />
      {browseOnly && !webCheckoutEnabled ? 'Review request' : 'View basket'} · {count}
    </button>
  );
}

function CartDrawer() {
  const { items, drawer, setDrawer, authenticated, cartSyncError, retryCartSync, pricingQuote, pricingBusy, pricingError, browseOnly, webCheckoutEnabled } = useShop();
  const subtotal = pricingQuote ? Number(pricingQuote.finalTotal) : authenticated === false ? items.reduce((n, item) => n + item.product.price * item.qty, 0) : 0;
  const quoteLines = new Map(pricingQuote?.items.map((line) => [line.sku, line]) || []);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!drawer) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const background = Array.from(document.querySelectorAll<HTMLElement>('.utility, header.site-header, main, footer, .mobile-nav, .whatsapp-enquiry, .basket-shortcut'));
    const priorInert = background.map((element) => element.inert);
    background.forEach((element) => { element.inert = true; });
    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawer(false);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      background.forEach((element, index) => { element.inert = priorInert[index]; });
      document.body.style.overflow = priorOverflow;
      previousFocus?.focus();
    };
  }, [drawer, setDrawer]);

  if (!drawer) return null;
    return <><button className="drawer-backdrop" onClick={() => setDrawer(false)} aria-label="Close cart" /><aside className="cart-drawer open" role="dialog" aria-modal="true" aria-labelledby="cart-drawer-title" ref={dialogRef}><header><div><p className="eyebrow">Your basket</p><h2 id="cart-drawer-title">Cart ({items.length})</h2></div><button onClick={() => setDrawer(false)} aria-label="Close" ref={closeRef}><X /></button></header>{cartSyncError && <div className="px-4 py-2 text-sm text-red-700"><p role="alert">{cartSyncError}</p><button type="button" className="underline" onClick={retryCartSync}>Retry cart sync</button></div>}{items.length ? <><div className="drawer-items">
    <DeliveryEstimate cart subtotal={pricingQuote || authenticated === false ? subtotal : null} />
    {items.map((item) => { const line = item.product.sku ? quoteLines.get(item.product.sku) : undefined; return <div className="drawer-item" key={item.product.id}><Image src={item.product.image} width={80} height={80} alt="" /><div><b>{item.product.name}</b><small className="block">{item.product.unit}</small><strong>{line ? formatPrice(Number(line.lineTotal)) : authenticated === false ? formatPrice(item.product.price * item.qty) : pricingBusy ? 'Updating price…' : 'Price unavailable'}</strong>{line && <small className="block text-slate-500">Regular {formatPrice(Number(line.regularUnitPrice))} · Applied {formatPrice(Number(line.appliedUnitPrice))}</small>}<Quantity id={item.product.id} qty={item.qty} /></div></div>; })}
    <BasketSuggestions />
    </div><div className="drawer-summary"><p><span>{browseOnly && !webCheckoutEnabled ? 'Estimated subtotal' : 'Subtotal'}</span><strong>{pricingBusy ? 'Updating price…' : pricingQuote || authenticated === false ? formatPrice(subtotal) : 'Price unavailable'}</strong></p>{pricingQuote && Number(pricingQuote.discountTotal) > 0 && <p className="text-sm text-emerald-800">Savings{pricingQuote.campaignPromotion ? ` · ${pricingQuote.campaignPromotion.name}` : ''} {formatPrice(Number(pricingQuote.discountTotal))}</p>}{pricingError && <p role="alert" className="text-sm text-red-700">{pricingError}</p>}<Link href="/cart" onClick={() => setDrawer(false)} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#168b52] px-5 py-3 font-bold text-white"><ShoppingCart size={19} /> {browseOnly && !webCheckoutEnabled ? 'Review request' : 'Review cart & checkout'}</Link><Link href="/whatsapp-order" onClick={() => setDrawer(false)} className="mt-3 flex items-center justify-center gap-2 text-center text-sm font-bold text-emerald-800"><MessageCircle size={17} /> {browseOnly && !webCheckoutEnabled ? 'Prepare WhatsApp request' : 'Order through WhatsApp'}</Link>{browseOnly && !webCheckoutEnabled && <small className="mt-2 block text-slate-600">The store confirms stock, price, and delivery before accepting.</small>}</div></> : <div className="empty-cart"><ShoppingCart size={48} /><h3>Your cart is ready for good things</h3><button className="primary-btn" onClick={() => setDrawer(false)}>Start shopping</button></div>}</aside></>;
}
export function MobileNav() {
  const { items } = useShop();
  const pathname = usePathname();
  const count = items.reduce((total, item) => total + item.qty, 0);
  const browsing = /^\/(?:shop|category|product|products)(?:\/|$)/.test(pathname);
  return <nav className="mobile-nav" aria-label="Mobile bottom navigation">
    <Link href="/" aria-current={pathname === '/' ? 'page' : undefined}><BrandLogo size={24} wordmark={false} /><span>Home</span></Link>
    <Link href="/shop" aria-current={browsing ? 'page' : undefined}><Menu aria-hidden="true" /><span>Browse</span></Link>
    {pathname !== '/cart' && pathname !== '/whatsapp-order' && <a href={WHATSAPP_ENQUIRY_URL} className="mobile-chat" target="_blank" rel="noopener noreferrer" aria-label="Chat with PASALHO"><ChatIcon aria-hidden="true" /><span>Chat</span></a>}
    <Link href="/stores" aria-current={pathname === '/stores' ? 'page' : undefined}><MapPin aria-hidden="true" /><span>Stores</span></Link>
    <Link href="/cart" aria-current={pathname === '/cart' ? 'page' : undefined} aria-label={`Cart, ${count} item${count === 1 ? '' : 's'}`}><ShoppingCart aria-hidden="true" /><span>Cart{count ? ` (${count})` : ''}</span></Link>
  </nav>;
}
export function LocationPicker() { const { stores, selectedStore, setSelectedStore } = useShop(); return <label className="location-picker"><MapPin /><span><small>Showing availability near</small><select value={selectedStore?.id || ''} onChange={(e) => { const store = stores.find((s) => s.id === e.target.value); if (store) setSelectedStore(store); }} aria-label="Choose store"><option value="">Select a store</option>{stores.map((store) => <option key={store.id} value={store.id} disabled={store.is_temporarily_closed}>{store.name}{store.is_temporarily_closed ? ' — temporarily closed' : ''}</option>)}</select></span><ChevronDown /></label>; }
