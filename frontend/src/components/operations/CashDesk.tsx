'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStaffSession } from '@/components/StaffSessionProvider';
import { resilientFetch } from '@/lib/resilientFetch';

type Product = { id: string; sku: string; name: string; unit_price: string; available_quantity: number };
type Shift = { id: string; shift_number: string; opening_cash: string; opened_at: string; status: string; expected_cash?: string; cash_variance?: string; closing_cash?: string };
type SaleItem = { product_id: string; product_name: string; quantity: string; line_total: string };
type Tender = { amount: string; cash_received: string; change_amount: string };
type Sale = { id: string; sale_number: string; sale_status: string; total_amount: string; items: SaleItem[]; tenders: Tender[] };

class ApiError extends Error { constructor(message: string, readonly status: number) { super(message); } }

function csrfToken() {
  return decodeURIComponent(document.cookie.match(/(?:^|; )csrf_token=([^;]+)/)?.[1] || '');
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await resilientFetch(path, {
    credentials: 'include', cache: 'no-store', ...options,
    headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken(), ...options?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(body.error || body.message || `Request failed (${response.status})`, response.status);
  return body as T;
}

function money(value: number | string) {
  return `NPR ${Number(value).toFixed(2)}`;
}

function draftStorageKey(storeId: string) { return `pasalho-cash-draft:${storeId}`; }

export function CashDesk() {
  const { session, hasCapability } = useStaffSession();
  const storeId = session?.storeAssignment?.id;
  const [products, setProducts] = useState<Product[]>([]);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [shift, setShift] = useState<Shift | null>(null);
  const [search, setSearch] = useState('');
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [sale, setSale] = useState<Sale | null>(null);
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pendingDraft = useRef<Record<string, unknown> | null>(null);

  const load = useCallback(async (term: string) => {
    if (!storeId) return;
    try {
      const [found, openShift] = await Promise.all([
        api<Product[]>(`/api/pos/catalog?store_id=${encodeURIComponent(storeId)}&limit=100&search=${encodeURIComponent(term)}`),
        api<Shift>(`/api/shifts/open?store_id=${encodeURIComponent(storeId)}`).catch((err) => {
          if (err instanceof ApiError && err.status === 404) return null;
          throw err;
        }),
      ]);
      setCatalog(found);
      setProducts((current) => [...found, ...current.filter((p) => !found.some((item) => item.id === p.id))]);
      setShift(openShift); setError('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load cash desk'); }
  }, [storeId]);
  useEffect(() => { const timer = window.setTimeout(() => void load(search), 250); return () => window.clearTimeout(timer); }, [load, search]);
  useEffect(() => {
    if (!storeId) return;
    const timer = window.setTimeout(async () => {
      const saved = window.sessionStorage.getItem(draftStorageKey(storeId));
      if (!saved) return;
      let request: Record<string, unknown>;
      try { request = JSON.parse(saved) as Record<string, unknown>; }
      catch { window.sessionStorage.removeItem(draftStorageKey(storeId)); return; }
      if (request.store_id !== storeId || typeof request.sale_number !== 'string' || !Array.isArray(request.items)) {
        window.sessionStorage.removeItem(draftStorageKey(storeId)); return;
      }
      try {
        const detail = await api<Sale>(`/api/pos/sale/number/${encodeURIComponent(request.sale_number)}`);
        setSale(detail);
        setNotice('Recovered the most recent sale in this tab.');
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          pendingDraft.current = request;
          const items = request.items as Array<{ product_id: string; quantity: number }>;
          setBasket(Object.fromEntries(items.map((item) => [item.product_id, item.quantity])));
          setNotice('A draft request was interrupted. Retry Create draft to recover the same sale.');
        } else setError(err instanceof Error ? err.message : 'Could not recover the pending sale');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storeId]);

  const selected = useMemo(() => products.filter((p) => basket[p.id] > 0), [products, basket]);
  const estimate = selected.reduce((sum, p) => sum + Number(p.unit_price) * basket[p.id], 0);
  const visible = catalog;

  function quantity(product: Product, next: number) {
    if (sale || pendingDraft.current) return;
    setBasket((current) => ({ ...current, [product.id]: Math.max(0, Math.min(product.available_quantity, next)) }));
  }

  async function createDraft() {
    if (!storeId || !shift || !selected.length || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const key = crypto.randomUUID();
      pendingDraft.current ||= {
        sale_number: `POS-${Date.now()}-${key.slice(0, 8)}`,
        store_id: storeId, idempotency_key: key, currency: 'NPR', payment_method: 'CASH',
        total_amount: estimate,
        items: selected.map((p) => ({ product_id: p.id, quantity: basket[p.id], unit_price: Number(p.unit_price), line_total: Number(p.unit_price) * basket[p.id] })),
      };
      window.sessionStorage.setItem(draftStorageKey(storeId), JSON.stringify(pendingDraft.current));
      const result = await api<{ sale_id: string }>('/api/pos/sale', {
        method: 'POST', body: JSON.stringify(pendingDraft.current),
      });
      const detail = await api<Sale>(`/api/pos/sale/${result.sale_id}`);
      setSale(detail);
      pendingDraft.current = null;
      setNotice('Draft created. Count the cash before completing the sale.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        pendingDraft.current = null;
        window.sessionStorage.removeItem(draftStorageKey(storeId));
        setError(err.message);
      } else setError(`${err instanceof Error ? err.message : 'Could not create draft'} Retry Create draft to recover the same sale.`);
    }
    finally { setBusy(false); }
  }

  async function completeSale() {
    if (!sale || busy) return;
    const amount = Number(cash);
    if (!cash || !Number.isFinite(amount) || amount < Number(sale.total_amount) || !/^\d+(?:\.\d{1,2})?$/.test(cash)) {
      setError('Enter the counted cash amount, at least the sale total, with at most two decimals.'); return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`/api/pos/sale/${sale.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'COMPLETED', cash_received: amount }) });
      setSale(await api<Sale>(`/api/pos/sale/${sale.id}`));
      setNotice('Cash sale completed and recorded.');
      await load(search);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not complete sale'); }
    finally { setBusy(false); }
  }

  async function voidDraft() {
    if (!sale || busy || sale.sale_status === 'COMPLETED') return;
    const reason = window.prompt('Reason for voiding this draft');
    if (!reason?.trim()) return;
    setBusy(true); setError('');
    try {
      await api(`/api/pos/sale/${sale.id}/void`, { method: 'POST', body: JSON.stringify({ void_reason: reason.trim() }) });
      window.sessionStorage.removeItem(draftStorageKey(storeId!));
      setSale(null); setBasket({}); setCash(''); setNotice('Draft voided.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not void draft'); }
    finally { setBusy(false); }
  }

  if (!storeId) return <p className="rounded-xl bg-white p-6">A store assignment is required to use the cash desk.</p>;
  return <div className="space-y-6">
    <div className="print:hidden"><h1 className="text-3xl font-bold text-emerald-950">Cash desk</h1><p className="mt-2 text-slate-600">Cash sales at {session?.storeAssignment?.name}. Prices and stock are checked by the server before completion.</p></div>
    {!shift && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 print:hidden">An open cash shift is required. {hasCapability('shifts.manage') ? <><Link className="font-semibold underline" href="/operations/shifts">Open a shift</Link> before taking payment.</> : 'Ask a shift manager to open one before taking payment.'}</div>}
    {shift && <p className="rounded-xl bg-emerald-50 p-4 text-emerald-950 print:hidden">Open shift: {shift.shift_number}</p>}
    {(error || notice) && <p role="status" className={`rounded-xl p-4 print:hidden ${error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-900'}`}>{error || notice}</p>}
    {!sale && <div className="grid gap-6 lg:grid-cols-[1fr_22rem] print:hidden">
      <section className="rounded-xl bg-white p-5 shadow-sm"><label className="block font-medium" htmlFor="pos-search">Find product</label><input id="pos-search" className="mt-2 w-full rounded-lg border p-3" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or SKU" />
        <div className="mt-4 max-h-[34rem] space-y-2 overflow-auto">{visible.length === 0 && <p className="text-slate-600">No priced products found.</p>}{visible.map((p) => <div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="font-semibold">{p.name}</p><p className="text-sm text-slate-600">{p.sku} · {money(p.unit_price)} · {p.available_quantity} available</p></div><div className="flex items-center gap-2"><button type="button" aria-label={`Remove one ${p.name}`} onClick={() => quantity(p, (basket[p.id] || 0) - 1)} className="rounded border px-3 py-1">−</button><span className="w-5 text-center">{basket[p.id] || 0}</span><button type="button" aria-label={`Add one ${p.name}`} disabled={p.available_quantity < 1} onClick={() => quantity(p, (basket[p.id] || 0) + 1)} className="rounded border px-3 py-1 disabled:opacity-40">+</button></div></div>)}</div>
      </section>
      <section className="h-fit rounded-xl bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Basket</h2>{selected.length === 0 ? <p className="mt-3 text-slate-600">Add a product to begin.</p> : <ul className="mt-3 space-y-2">{selected.map((p) => <li key={p.id} className="flex justify-between gap-3"><span>{p.name} × {basket[p.id]}</span><span>{money(Number(p.unit_price) * basket[p.id])}</span></li>)}</ul>}<div className="mt-4 flex justify-between border-t pt-4 font-bold"><span>Estimated total</span><span>{money(estimate)}</span></div><p className="mt-2 text-sm text-slate-600">The draft confirms the final price.</p><button type="button" disabled={!shift || !selected.length || busy} onClick={() => void createDraft()} className="mt-4 w-full rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white disabled:opacity-40">Create draft</button></section>
    </div>}
    {sale && <section className="rounded-xl bg-white p-6 shadow-sm print:rounded-none print:p-0 print:shadow-none"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-2xl font-bold">{sale.sale_status === 'COMPLETED' ? 'Cash receipt' : 'Draft sale'}</h2><p className="text-slate-600">{sale.sale_number}</p></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold">{sale.sale_status}</span></div><ul className="mt-5 space-y-2 border-y py-4">{sale.items.map((item, index) => <li key={`${item.product_id}-${index}`} className="flex justify-between gap-3"><span>{item.product_name} × {item.quantity}</span><span>{money(item.line_total)}</span></li>)}</ul><div className="mt-4 flex justify-between text-xl font-bold"><span>Total</span><span>{money(sale.total_amount)}</span></div>
      {sale.sale_status === 'COMPLETED' ? <><div className="mt-4 space-y-1">{sale.tenders.map((tender, index) => <div key={index}><p>Cash received: {money(tender.cash_received)}</p><p>Change: {money(tender.change_amount)}</p></div>)}</div><div className="mt-6 flex gap-3 print:hidden"><button type="button" onClick={() => window.print()} className="rounded-lg border px-4 py-2">Print receipt</button><button type="button" onClick={() => { window.sessionStorage.removeItem(draftStorageKey(storeId)); setSale(null); setBasket({}); setCash(''); setNotice(''); }} className="rounded-lg bg-emerald-800 px-4 py-2 text-white">New sale</button></div></> : <div className="mt-5 space-y-3"><label htmlFor="cash-received" className="block font-medium">Counted cash received</label><input id="cash-received" inputMode="decimal" value={cash} onChange={(event) => setCash(event.target.value)} className="w-full max-w-xs rounded-lg border p-3" placeholder="0.00" /><div className="flex flex-wrap gap-3"><button type="button" disabled={!shift || busy} onClick={() => void completeSale()} className="rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white disabled:opacity-40">Complete cash sale</button><button type="button" disabled={busy} onClick={() => void voidDraft()} className="rounded-lg border px-4 py-3 disabled:opacity-40">Void draft</button></div></div>}
    </section>}
  </div>;
}

export function CashShifts() {
  const { session } = useStaffSession();
  const storeId = session?.storeAssignment?.id;
  const [shift, setShift] = useState<Shift | null>(null);
  const [opening, setOpening] = useState('0.00');
  const [closing, setClosing] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    if (!storeId) return;
    try { setShift(await api<Shift>(`/api/shifts/open?store_id=${encodeURIComponent(storeId)}`)); }
    catch (err) {
      if (err instanceof ApiError && err.status === 404) setShift(null);
      else setError(err instanceof Error ? err.message : 'Could not load shift');
    }
  }, [storeId]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  async function act(kind: 'open' | 'close') {
    if (!storeId || busy) return;
    const value = kind === 'open' ? opening : closing;
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) { setError('Enter a cash amount with at most two decimals.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const result = kind === 'open'
        ? await api<Shift>('/api/shifts', { method: 'POST', body: JSON.stringify({ store_id: storeId, opening_cash: Number(value) }) })
        : await api<Shift>(`/api/shifts/${shift?.id}/close`, { method: 'POST', body: JSON.stringify({ closing_cash: Number(value) }) });
      setNotice(kind === 'open' ? `Opened ${result.shift_number}.` : `Closed ${result.shift_number}. Expected ${money(result.expected_cash || 0)}; variance ${money(result.cash_variance || 0)}.`);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Shift action failed'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-6"><div><h1 className="text-3xl font-bold text-emerald-950">Cash shifts</h1><p className="mt-2 text-slate-600">Count opening and closing cash for {session?.storeAssignment?.name || 'your assigned store'}.</p></div>{(error || notice) && <p role="status" className={`rounded-xl p-4 ${error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-900'}`}>{error || notice}</p>}{!storeId ? <p>A store assignment is required.</p> : shift ? <section className="max-w-xl rounded-xl bg-white p-6 shadow-sm"><h2 className="text-xl font-bold">{shift.shift_number}</h2><p className="mt-2">Opening cash: {money(shift.opening_cash)}</p><label htmlFor="closing-cash" className="mt-5 block font-medium">Counted closing cash</label><input id="closing-cash" inputMode="decimal" className="mt-2 w-full rounded-lg border p-3" value={closing} onChange={(event) => setClosing(event.target.value)} placeholder="0.00" /><button disabled={busy} type="button" onClick={() => void act('close')} className="mt-4 rounded-lg bg-emerald-800 px-4 py-3 text-white disabled:opacity-40">Close shift and show variance</button><p className="mt-4"><Link href="/operations/pos" className="font-semibold text-emerald-800 underline">Go to cash desk</Link></p></section> : <section className="max-w-xl rounded-xl bg-white p-6 shadow-sm"><label htmlFor="opening-cash" className="block font-medium">Counted opening cash</label><input id="opening-cash" inputMode="decimal" className="mt-2 w-full rounded-lg border p-3" value={opening} onChange={(event) => setOpening(event.target.value)} /><button disabled={busy} type="button" onClick={() => void act('open')} className="mt-4 rounded-lg bg-emerald-800 px-4 py-3 text-white disabled:opacity-40">Open shift</button></section>}</div>;
}
