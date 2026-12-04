"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { resilientFetch } from "@/lib/resilientFetch";

type Collection = {
  id: string;
  order_id: string;
  order_number: string;
  collected_amount: string;
  currency: string;
  collected_at: string;
  status: string;
  counted_amount: string | null;
  variance: string | null;
  reason: string | null;
};

function csrfToken() {
  return decodeURIComponent(document.cookie.match(/(?:^|; )csrf_token=([^;]+)/)?.[1] || "");
}

function money(amount: string | number, currency = "NPR") {
  return new Intl.NumberFormat("en-NP", { style: "currency", currency }).format(Number(amount));
}

export function CodReconciliationConsole() {
  const { session } = useStaffSession();
  const storeId = session?.storeAssignment?.id;
  const [collections, setCollections] = useState<Collection[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState("UNSETTLED");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pageSize = 25;

  const load = useCallback(async () => {
    if (!storeId) { setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ store_id: storeId, limit: String(pageSize), offset: String(offset) });
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      const response = await resilientFetch(`/api/web-orders/cod-collections?${params}`, { credentials: "include", cache: "no-store" });
      const body = await response.json() as { items?: Collection[]; total?: number; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not load COD collections");
      setCollections(body.items || []);
      setTotal(Number(body.total || 0));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load COD collections");
    } finally {
      setLoading(false);
    }
  }, [storeId, offset, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function settle(event: FormEvent<HTMLFormElement>, collection: Collection) {
    event.preventDefault();
    if (busyId) return;
    const rawAmount = (amounts[collection.id] || "").trim();
    const counted = Number(rawAmount);
    const variance = Math.round(counted * 100) - Math.round(Number(collection.collected_amount) * 100);
    const reason = (reasons[collection.id] || "").trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(rawAmount) || !Number.isFinite(counted)) {
      setError("Enter the counted cash amount in NPR with at most two decimal places.");
      return;
    }
    if (variance !== 0 && !reason) {
      setError("Explain the cash difference before recording it.");
      return;
    }
    setBusyId(collection.id); setError(""); setNotice("");
    try {
      const response = await resilientFetch(`/api/web-orders/${collection.order_id}/cod-settlement`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify({ counted_amount: counted, idempotency_key: `cod-settlement:${collection.id}:${crypto.randomUUID()}`, ...(reason ? { reason } : {}) }),
      });
      const body = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not record the cash count");
      setNotice(`${collection.order_number}: cash count recorded as ${body.status || "settled"}.`);
      setAmounts((current) => ({ ...current, [collection.id]: "" }));
      setReasons((current) => ({ ...current, [collection.id]: "" }));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record the cash count");
    } finally {
      setBusyId("");
    }
  }

  if (!storeId) return <section className="rounded-2xl bg-white p-6"><h1 className="text-2xl font-bold">COD cash reconciliation</h1><p className="mt-2 text-slate-600">A store assignment is required to reconcile cash.</p></section>;

  return <div className="space-y-6">
    <header><p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">Store operations</p><h1 className="mt-1 text-3xl font-bold">COD cash reconciliation</h1><p className="mt-2 text-slate-600">Count the physical cash received for completed COD orders. Record any difference with a reason for manager review.</p></header>
    <div className="flex flex-wrap items-end gap-3"><label className="text-sm font-semibold">Show
      <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setOffset(0); }} className="mt-1 block rounded-lg border border-slate-300 bg-white p-2.5">
        <option value="UNSETTLED">Unsettled</option><option value="DISCREPANCY">Discrepancies</option><option value="MATCHED">Matched</option><option value="ALL">All</option>
      </select></label><button type="button" onClick={() => void load()} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold">Refresh</button><span className="text-sm text-slate-600">{total} records</span></div>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}
    {loading ? <p className="rounded-xl bg-white p-6 text-slate-600">Loading cash collections…</p> : collections.length === 0 ? <p className="rounded-xl bg-white p-6 text-slate-600">No {statusFilter === "ALL" ? "COD cash" : statusFilter.toLowerCase()} collections in this store.</p> : <div className="grid gap-4 lg:grid-cols-2">
      {collections.map((collection) => <article key={collection.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-bold">{collection.order_number}</h2><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{collection.status}</span></div>
        <p className="mt-2 text-sm">Collected at completion: <strong>{money(collection.collected_amount, collection.currency)}</strong></p>
        <p className="mt-1 text-xs text-slate-500">{new Date(collection.collected_at).toLocaleString("en-NP")}</p>
        {collection.status === "UNSETTLED" ? <form onSubmit={(event) => void settle(event, collection)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <label className="block text-sm font-semibold">Physical cash counted (NPR)<input type="number" inputMode="decimal" min="0" step="0.01" required value={amounts[collection.id] || ""} onChange={(event) => setAmounts((current) => ({ ...current, [collection.id]: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5" /></label>
          <label className="block text-sm font-semibold">Reason for a difference<textarea rows={2} maxLength={500} value={reasons[collection.id] || ""} onChange={(event) => setReasons((current) => ({ ...current, [collection.id]: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5" /></label>
          <button type="submit" disabled={Boolean(busyId)} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busyId === collection.id ? "Recording…" : "Record cash count"}</button>
        </form> : <div className="mt-4 space-y-1 border-t border-slate-100 pt-4 text-sm"><p>Counted: <strong>{money(collection.counted_amount || 0, collection.currency)}</strong></p><p>Variance: <strong>{money(collection.variance || 0, collection.currency)}</strong></p>{collection.reason && <p className="text-amber-900">Reason: {collection.reason}</p>}</div>}
      </article>)}
    </div>}
    <div className="flex gap-3"><button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Previous</button><button type="button" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Next</button></div>
  </div>;
}
