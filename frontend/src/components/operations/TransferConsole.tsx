'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useStaffSession } from '@/components/StaffSessionProvider';
import { resilientFetch } from '@/lib/resilientFetch';

type Store = { id: string; name: string };
type Batch = { product_id: string; product_name: string; batch_id: string; expiry_date: string; quantity: string };
type Transfer = { id: string; transfer_number: string; from_store_id: string; to_store_id: string; status: string; notes: string | null; metadata?: Record<string, unknown> };
type Line = { id: string; product_id: string; product_name: string; batch_id: string; quantity_requested: number; quantity_shipped: number; quantity_received: number; metadata?: { variance_quantity?: number; variance_reason?: string } };

function csrfToken() { return decodeURIComponent(document.cookie.match(/(?:^|; )csrf_token=([^;]+)/)?.[1] || ''); }
async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await resilientFetch(path, {
    credentials: 'include', cache: 'no-store', ...options,
    headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken(), ...options?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || `Request failed (${response.status})`);
  return body as T;
}

export function TransferConsole() {
  const { session, hasCapability } = useStaffSession();
  const assignedStore = session?.storeAssignment?.id;
  const canRequest = hasCapability('transfers.request');
  const canApprove = hasCapability('transfers.approve');
  const [stores, setStores] = useState<Store[]>([]);
  const [destinations, setDestinations] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchKey, setBatchKey] = useState('');
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [selected, setSelected] = useState<Transfer | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (selectedStore: string) => {
    if (!selectedStore) return;
    try {
      const [nextTransfers, nextBatches, destinationContext] = await Promise.all([
        api<Transfer[]>(`/api/transfers?store_id=${encodeURIComponent(selectedStore)}&limit=200`),
        api<Batch[]>(`/api/transfers/source-batches?store_id=${encodeURIComponent(selectedStore)}`),
        api<{ items: Store[] }>(`/api/transfers/destinations?from_store_id=${encodeURIComponent(selectedStore)}`),
      ]);
      setTransfers(nextTransfers); setBatches(nextBatches); setDestinations(destinationContext.items);
      setDestinationId((current) => destinationContext.items.some((store) => store.id === current) ? current : '');
      setSelected((current) => nextTransfers.find((transfer) => transfer.id === current?.id) || null);
      setError('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load transfers'); }
  }, []);
  const open = useCallback(async (transfer: Transfer) => {
    setSelected(transfer); setError('');
    try { setLines(await api<Line[]>(`/api/transfers/${transfer.id}/items`)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load transfer items'); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      try {
        const context = await api<{ items: Store[] }>('/api/transfers/stores');
        setStores(context.items);
        setStoreId((current) => current || (assignedStore && context.items.some((store) => store.id === assignedStore) ? assignedStore : context.items[0]?.id || ''));
      } catch (err) { setError(err instanceof Error ? err.message : 'Could not load store scope'); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [assignedStore]);
  useEffect(() => { const timer = window.setTimeout(() => void load(storeId), 0); return () => window.clearTimeout(timer); }, [load, storeId]);

  async function action(run: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setNotice('');
    try { await run(); setNotice(success); await load(storeId); }
    catch (err) { setError(err instanceof Error ? err.message : 'Transfer action failed'); }
    finally { setBusy(false); }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const batch = batches.find((row) => `${row.product_id}:${row.batch_id}` === batchKey);
    const quantity = Number(data.get('quantity'));
    if (!batch || !destinations.some((store) => store.id === destinationId) ||
        !Number.isInteger(quantity) || quantity <= 0) {
      setError('Choose a destination store, source batch, and whole positive quantity.'); return;
    }
    void action(async () => {
      const transfer = await api<Transfer>('/api/transfers', { method: 'POST', body: JSON.stringify({
        from_store_id: storeId, to_store_id: destinationId,
        items: [{ product_id: batch.product_id, batch_id: batch.batch_id, quantity_requested: quantity }],
      }) });
      await open(transfer); setBatchKey('');
    }, 'Transfer requested. Approval is required before dispatch.');
  }

  function statusAction(kind: 'approve' | 'reject' | 'cancel' | 'resolve-variance', body: Record<string, unknown> = {}) {
    if (!selected) return;
    const transfer = selected;
    void action(async () => {
      const next = await api<Transfer>(`/api/transfers/${transfer.id}/${kind}`, {
        method: 'POST', body: JSON.stringify(body),
      });
      await open(next);
    }, { approve: 'Transfer approved.', reject: 'Transfer rejected.',
      cancel: 'Transfer cancelled.', 'resolve-variance': 'Variance resolved.' }[kind]);
  }

  function ship(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    const transfer = selected; const data = new FormData(event.currentTarget);
    const items = lines.map((line) => ({ item_id: line.id, quantity_shipped: Number(data.get(line.id)) }));
    if (items.some((item, index) => !Number.isInteger(item.quantity_shipped) ||
        item.quantity_shipped <= 0 || item.quantity_shipped > Number(lines[index].quantity_requested))) {
      setError('Count a whole dispatch quantity for every line.'); return;
    }
    void action(async () => {
      const next = await api<Transfer>(`/api/transfers/${transfer.id}/ship`, { method: 'POST', body: JSON.stringify({ items }) });
      await open(next);
    }, 'Dispatched stock removed from source inventory.');
  }

  function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    const transfer = selected; const data = new FormData(event.currentTarget);
    const items = lines.map((line) => ({
      item_id: line.id, quantity_received: Number(data.get(line.id)),
      variance_reason: String(data.get(`${line.id}:reason`) || '').trim() || undefined,
    }));
    if (items.some((item, index) => !Number.isInteger(item.quantity_received) ||
        item.quantity_received < 0 || item.quantity_received > Number(lines[index].quantity_shipped) ||
        (item.quantity_received < Number(lines[index].quantity_shipped) && !item.variance_reason))) {
      setError('Count every line and explain each shortage.'); return;
    }
    void action(async () => {
      const next = await api<Transfer>(`/api/transfers/${transfer.id}/receive`, { method: 'POST', body: JSON.stringify({ items }) });
      await open(next);
    }, 'Actual received stock posted. Shortages remain for manager review.');
  }

  const canApproveSelected = canApprove && !!selected &&
    stores.some((store) => store.id === selected.from_store_id) &&
    stores.some((store) => store.id === selected.to_store_id);
  const canActAtSource = canRequest && selected?.from_store_id === storeId;
  const canActAtDestination = canRequest && selected?.to_store_id === storeId;

  return <div className="space-y-6"><div><p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">Store operations</p>
    <h1 className="mt-1 text-3xl font-bold text-slate-950">Store transfers</h1>
    <p className="mt-2 text-slate-600">Request and approve stock moves, count dispatch and receipt, then review shortages.</p></div>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">{notice}</p>}
    <section className="rounded-2xl bg-white p-5 shadow-sm"><label className="text-sm font-semibold">Store view<select value={storeId} onChange={(event) => { setStoreId(event.target.value); setDestinations([]); setDestinationId(''); setSelected(null); }} className="mt-1 block min-w-64 rounded-lg border border-slate-300 p-2">
      {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>
      {!stores.length && <p className="mt-2 text-sm text-slate-600">No authorized store is available.</p>}
    </section>
    {canRequest && destinations.length > 0 && <form onSubmit={create} className="grid gap-3 rounded-2xl bg-white p-5 shadow-sm md:grid-cols-3"><h2 className="text-xl font-semibold md:col-span-3">Request transfer</h2>
      <label className="text-sm">Destination<select value={destinationId} onChange={(event) => setDestinationId(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 p-2"><option value="">Choose store</option>{destinations.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>
      <label className="text-sm">Source batch<select value={batchKey} onChange={(event) => setBatchKey(event.target.value)} required className="mt-1 w-full rounded-lg border border-slate-300 p-2"><option value="">Choose batch</option>{batches.map((batch) => <option key={`${batch.product_id}:${batch.batch_id}`} value={`${batch.product_id}:${batch.batch_id}`}>{batch.product_name} · {batch.batch_id} · {batch.quantity} available</option>)}</select></label>
      <label className="text-sm">Quantity<input name="quantity" type="number" min="1" step="1" required className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
      <button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">Request transfer</button>
    </form>}
    <div className="grid gap-5 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]"><section className="rounded-2xl bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Transfers</h2><button onClick={() => void load(storeId)} className="text-sm font-semibold text-emerald-800">Refresh</button></div>
      <div className="mt-3 space-y-2">{transfers.map((transfer) => <button key={transfer.id} onClick={() => void open(transfer)} className={`w-full rounded-lg border p-3 text-left ${selected?.id === transfer.id ? 'border-emerald-700 bg-emerald-50' : 'border-slate-200'}`}><strong>{transfer.transfer_number}</strong><span className="block text-sm text-slate-600">{transfer.status} · {stores.find((store) => store.id === transfer.from_store_id)?.name || 'Source'} → {stores.find((store) => store.id === transfer.to_store_id)?.name || 'Destination'}</span></button>)}{!transfers.length && <p className="text-sm text-slate-600">No transfers for this store.</p>}</div>
    </section><section className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="text-xl font-semibold">{selected?.transfer_number || 'Select a transfer'}</h2>
      {selected && <><p className="mt-1 text-sm text-slate-600">Status: {selected.status}</p><div className="mt-4 space-y-2">{lines.map((line) => <article key={line.id} className="rounded-lg border border-slate-200 p-3"><strong>{line.product_name || line.product_id}</strong><p className="text-sm text-slate-600">Batch {line.batch_id} · requested {line.quantity_requested} · shipped {line.quantity_shipped} · received {line.quantity_received}</p>{line.metadata?.variance_quantity ? <p className="text-sm text-amber-800">Shortage {line.metadata.variance_quantity}: {line.metadata.variance_reason}</p> : null}</article>)}</div>
        {selected.status === 'REQUESTED' && <div className="mt-4 flex flex-wrap gap-2">{canApproveSelected && <><button disabled={busy} onClick={() => statusAction('approve')} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">Approve</button><button disabled={busy} onClick={() => statusAction('reject', { notes: 'Rejected by approver' })} className="rounded-lg border border-red-300 px-4 py-2 text-red-800">Reject</button></>}{canActAtSource && <button disabled={busy} onClick={() => statusAction('cancel')} className="rounded-lg border border-slate-300 px-4 py-2">Cancel</button>}</div>}
        {selected.status === 'APPROVED' && canActAtSource && <><form onSubmit={ship} className="mt-4 space-y-2"><h3 className="font-semibold">Count dispatch</h3>{lines.map((line) => <label key={line.id} className="block text-sm">{line.product_name || line.batch_id}<input name={line.id} type="number" min="1" max={line.quantity_requested} step="1" required defaultValue={line.quantity_requested} className="ml-2 w-24 rounded-lg border border-slate-300 p-2" /></label>)}<button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">Dispatch stock</button></form><button disabled={busy} onClick={() => statusAction('cancel')} className="mt-3 rounded-lg border border-slate-300 px-4 py-2">Cancel before dispatch</button></>}
        {selected.status === 'IN_TRANSIT' && canActAtDestination && <form onSubmit={receive} className="mt-4 space-y-3"><h3 className="font-semibold">Count arrival</h3>{lines.map((line) => <div key={line.id} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-2"><label className="text-sm">{line.product_name || line.batch_id} received<input name={line.id} type="number" min="0" max={line.quantity_shipped} step="1" required defaultValue={line.quantity_shipped} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label><label className="text-sm">Shortage reason, if any<input name={`${line.id}:reason`} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label></div>)}<button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">Post received stock</button></form>}
        {selected.status === 'VARIANCE' && canApproveSelected && <form onSubmit={(event) => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get('reason') || '').trim(); if (reason) statusAction('resolve-variance', { reason }); }} className="mt-4 space-y-2"><label className="block text-sm">Manager resolution reason<input name="reason" required className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label><button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">Approve variance</button></form>}
      </>}
    </section></div>
  </div>;
}
