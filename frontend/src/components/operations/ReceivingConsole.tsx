'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useStaffSession } from '@/components/StaffSessionProvider';
import { resilientFetch } from '@/lib/resilientFetch';

type PurchaseOrder = { id: string; po_number: string; supplier_id: string; store_id: string; status: string; approval_status: string };
type PurchaseOrderItem = { id: string; product_id: string; product_name: string; quantity_ordered: number; quantity_received: number };
type Receipt = { id: string; receiving_number: string; po_id: string; supplier_id: string; store_id: string; status: string; has_discrepancies: boolean };
type ReceiptItem = { id: string; product_id: string; quantity_received: number; quantity_accepted: number; quantity_rejected: number; quality_check_status: string; batch_id: string | null; expiry_date: string | null; discrepancy_notes: string | null };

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

export function ReceivingConsole() {
  const { session, hasCapability } = useStaffSession();
  const storeId = session?.storeAssignment?.id;
  const canManage = hasCapability('procurement.manage');
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [selected, setSelected] = useState<Receipt | null>(null);
  const [poItems, setPoItems] = useState<PurchaseOrderItem[]>([]);
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [newPoId, setNewPoId] = useState('');
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!storeId) return;
    try {
      const [nextOrders, nextReceipts] = await Promise.all([
        api<PurchaseOrder[]>(`/api/purchase-orders?store_id=${encodeURIComponent(storeId)}&limit=200`),
        api<Receipt[]>(`/api/receiving?store_id=${encodeURIComponent(storeId)}&limit=200`),
      ]);
      setOrders(nextOrders);
      setReceipts(nextReceipts);
      setSelected((current) => nextReceipts.find((receipt) => receipt.id === current?.id) || null);
      setError('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load receiving'); }
  }, [storeId]);

  const open = useCallback(async (receipt: Receipt) => {
    setSelected(receipt); setError('');
    try {
      const [nextItems, nextPoItems] = await Promise.all([
        api<ReceiptItem[]>(`/api/receiving/${receipt.id}/items`),
        api<PurchaseOrderItem[]>(`/api/purchase-orders/${receipt.po_id}/items`),
      ]);
      setItems(nextItems); setPoItems(nextPoItems);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load receipt'); }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  async function action(run: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setNotice('');
    try { await run(); setNotice(success); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Receiving action failed'); }
    finally { setBusy(false); }
  }

  function createReceipt() {
    const po = orders.find((order) => order.id === newPoId);
    if (!po || !storeId) return;
    void action(async () => {
      const receipt = await api<Receipt>('/api/receiving', {
        method: 'POST', body: JSON.stringify({ po_id: po.id, supplier_id: po.supplier_id, store_id: storeId }),
      });
      await open(receipt); setNewPoId('');
    }, 'Receipt opened. Record and check each delivered batch before completion.');
  }

  function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const poItem = poItems.find((item) => item.id === data.get('po_item_id'));
    if (!poItem) return;
    const quantityReceived = Number(data.get('quantity_received'));
    const quantityAccepted = Number(data.get('quantity_accepted'));
    const quantityRejected = quantityReceived - quantityAccepted;
    if (!Number.isInteger(quantityReceived) || !Number.isInteger(quantityAccepted) ||
        quantityReceived <= 0 || quantityAccepted < 0 || quantityRejected < 0) {
      setError('Enter valid whole quantities. Accepted cannot exceed delivered.'); return;
    }
    if (quantityRejected > 0 && !String(data.get('discrepancy_notes') || '').trim()) {
      setError('Describe damaged or rejected stock.'); return;
    }
    void action(async () => {
      await api(`/api/receiving/${selected.id}/items`, {
        method: 'POST', body: JSON.stringify({
          po_item_id: poItem.id, product_id: poItem.product_id,
          quantity_ordered: Number(poItem.quantity_ordered), quantity_received: quantityReceived,
          quantity_accepted: quantityAccepted, quantity_rejected: quantityRejected,
          batch_id: String(data.get('batch_id') || '').trim() || undefined,
          expiry_date: data.get('expiry_date') || undefined,
          discrepancy_type: quantityRejected > 0 ? 'DAMAGED' : undefined,
          discrepancy_quantity: quantityRejected,
          discrepancy_notes: String(data.get('discrepancy_notes') || '').trim() || undefined,
        }),
      });
      await open(selected); form.reset();
    }, 'Delivered item recorded. Check its quality before completing the receipt.');
  }

  function checkQuality(item: ReceiptItem, passed: boolean) {
    if (!selected) return;
    void action(async () => {
      await api(`/api/receiving/items/${item.id}/quality-check`, {
        method: 'POST', body: JSON.stringify({ quality_check_status: passed ? 'PASSED' : 'FAILED' }),
      });
      await open(selected);
    }, passed ? 'Quality check passed.' : 'Quality check failed; correct quantities before completion.');
  }

  function correctItem(event: FormEvent<HTMLFormElement>, item: ReceiptItem) {
    event.preventDefault();
    if (!selected) return;
    const data = new FormData(event.currentTarget);
    const received = Number(data.get('quantity_received'));
    const accepted = Number(data.get('quantity_accepted'));
    const rejected = received - accepted;
    if (!Number.isInteger(received) || !Number.isInteger(accepted) ||
        received <= 0 || accepted < 0 || rejected < 0) {
      setError('Enter valid whole quantities. Accepted cannot exceed delivered.'); return;
    }
    const notes = String(data.get('discrepancy_notes') || '').trim();
    if (rejected > 0 && !notes) { setError('Describe damaged or rejected stock.'); return; }
    void action(async () => {
      await api(`/api/receiving/items/${item.id}`, { method: 'PUT', body: JSON.stringify({
        quantity_received: received, quantity_accepted: accepted, quantity_rejected: rejected,
        batch_id: String(data.get('batch_id') || '').trim(),
        expiry_date: data.get('expiry_date') || undefined,
        discrepancy_type: rejected > 0 ? 'DAMAGED' : undefined,
        discrepancy_quantity: rejected, discrepancy_notes: notes,
      }) });
      await open(selected); setEditingItem(null);
    }, 'Delivered item corrected. Check quality again before completion.');
  }

  function changeStatus(kind: 'complete' | 'cancel') {
    if (!selected) return;
    const receipt = selected;
    void action(async () => {
      const next = await api<Receipt>(`/api/receiving/${receipt.id}/${kind}`, { method: 'POST' });
      await open(next);
    }, kind === 'complete' ? 'Accepted stock posted to inventory.' : 'Open receipt cancelled.');
  }

  const eligible = orders.filter((po) => po.approval_status === 'APPROVED' &&
    ['SENT', 'ACKNOWLEDGED', 'PARTIAL_RECEIVED'].includes(po.status));
  return <div className="space-y-6">
    <div><p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">Store operations</p>
      <h1 className="mt-1 text-3xl font-bold text-slate-950">Purchase receiving</h1>
      <p className="mt-2 text-slate-600">Record delivered quantities, rejected stock, batch expiry, and a quality check before adding stock.</p></div>
    {!storeId && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4">A store assignment is required.</p>}
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">{notice}</p>}
    {canManage && storeId && <section className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">Open a receipt</h2>
      <div className="mt-3 flex flex-wrap gap-3"><select aria-label="Approved purchase order" value={newPoId} onChange={(event) => setNewPoId(event.target.value)} className="min-w-64 rounded-lg border border-slate-300 p-2">
        <option value="">Select approved purchase order</option>{eligible.map((po) => <option key={po.id} value={po.id}>{po.po_number} · {po.status}</option>)}
      </select><button disabled={busy || !newPoId} onClick={createReceipt} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">Open receipt</button></div>
      {!eligible.length && <p className="mt-2 text-sm text-slate-600">No approved purchase orders are ready for this store.</p>}
    </section>}
    <div className="grid gap-5 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
      <section className="rounded-2xl bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Receipts</h2><button onClick={() => void load()} className="text-sm font-semibold text-emerald-800">Refresh</button></div>
        <div className="mt-3 space-y-2">{receipts.map((receipt) => <button key={receipt.id} onClick={() => void open(receipt)} className={`w-full rounded-lg border p-3 text-left ${selected?.id === receipt.id ? 'border-emerald-700 bg-emerald-50' : 'border-slate-200'}`}>
          <strong>{receipt.receiving_number}</strong><span className="block text-sm text-slate-600">{receipt.status}{receipt.has_discrepancies ? ' · variance' : ''}</span>
        </button>)}{!receipts.length && <p className="text-sm text-slate-600">No receipts for this store.</p>}</div>
      </section>
      <section className="rounded-2xl bg-white p-5 shadow-sm"><h2 className="text-xl font-semibold">{selected ? selected.receiving_number : 'Select a receipt'}</h2>
        {selected && <><p className="mt-1 text-sm text-slate-600">Purchase order {orders.find((po) => po.id === selected.po_id)?.po_number || selected.po_id} · {selected.status}</p>
          <div className="mt-4 space-y-3">{items.map((item) => <article key={item.id} className="rounded-lg border border-slate-200 p-3">
            <strong>{poItems.find((poItem) => poItem.product_id === item.product_id)?.product_name || item.product_id}</strong>
            <p className="text-sm text-slate-600">Delivered {item.quantity_received}; accepted {item.quantity_accepted}; rejected {item.quantity_rejected}. Batch {item.batch_id || 'missing'}. Quality {item.quality_check_status}.</p>
            {item.discrepancy_notes && <p className="text-sm text-amber-800">{item.discrepancy_notes}</p>}
            {canManage && selected.status === 'IN_PROGRESS' && <div className="mt-2 flex flex-wrap gap-2"><button disabled={busy} onClick={() => checkQuality(item, true)} className="rounded border border-emerald-700 px-3 py-1 text-sm text-emerald-800">Pass quality</button><button disabled={busy} onClick={() => checkQuality(item, false)} className="rounded border border-red-300 px-3 py-1 text-sm text-red-800">Fail quality</button><button disabled={busy} onClick={() => setEditingItem(editingItem === item.id ? null : item.id)} className="rounded border border-slate-300 px-3 py-1 text-sm">Correct item</button></div>}
            {canManage && selected.status === 'IN_PROGRESS' && editingItem === item.id && <form onSubmit={(event) => correctItem(event, item)} className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="text-sm">Delivered<input name="quantity_received" type="number" min="1" step="1" required defaultValue={item.quantity_received} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
              <label className="text-sm">Accepted<input name="quantity_accepted" type="number" min="0" step="1" required defaultValue={item.quantity_accepted} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
              <label className="text-sm">Batch ID<input name="batch_id" defaultValue={item.batch_id || ''} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
              <label className="text-sm">Expiry date<input name="expiry_date" type="date" defaultValue={item.expiry_date?.slice(0, 10) || ''} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
              <label className="text-sm">Damage / variance notes<input name="discrepancy_notes" defaultValue={item.discrepancy_notes || ''} className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
              <button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">Save correction</button>
            </form>}
          </article>)}{!items.length && <p className="text-sm text-slate-600">No delivered items recorded.</p>}</div>
          {canManage && selected.status === 'IN_PROGRESS' && <><form onSubmit={addItem} className="mt-5 grid gap-3 border-t border-slate-200 pt-5 sm:grid-cols-2">
            <label className="text-sm">Purchase order item<select name="po_item_id" required className="mt-1 w-full rounded-lg border border-slate-300 p-2"><option value="">Select item</option>{poItems.map((item) => <option key={item.id} value={item.id}>{item.product_name || item.product_id} · {item.quantity_received}/{item.quantity_ordered} accepted</option>)}</select></label>
            <label className="text-sm">Delivered quantity<input name="quantity_received" type="number" min="1" step="1" required className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
            <label className="text-sm">Accepted quantity<input name="quantity_accepted" type="number" min="0" step="1" required className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
            <label className="text-sm">Batch ID<input name="batch_id" className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
            <label className="text-sm">Expiry date<input name="expiry_date" type="date" className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
            <label className="text-sm">Damage / variance notes<input name="discrepancy_notes" className="mt-1 w-full rounded-lg border border-slate-300 p-2" /></label>
            <button disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">Add delivered item</button>
          </form><div className="mt-5 flex flex-wrap gap-3"><button disabled={busy || !items.length} onClick={() => changeStatus('complete')} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">Complete and post stock</button><button disabled={busy} onClick={() => changeStatus('cancel')} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold">Cancel receipt</button></div></>}
        </>}
      </section>
    </div>
  </div>;
}
