"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { useAdminShell } from "./AdminShellContext";
import { isUnavailable, isVariableWeight, publishedProducts, searchProducts, type Product } from "@/lib/catalog";
import { formatPrice } from "@/lib/market";
import { loadPreviewRows } from "@/lib/loadPreviewRows";
import { resilientFetch } from "@/lib/resilientFetch";

const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-950";
const link = "font-semibold text-emerald-800 underline underline-offset-2";

export function StorefrontReview() {
  const [open, setOpen] = useState(false);
  const { selectedStoreId } = useAdminShell();
  return <section className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-semibold text-slate-950">Website catalogue</h2>
        <p>{process.env.NEXT_PUBLIC_PRELAUNCH_LOCK === "true" ? "Pre-launch · Checkout closed · " : ""}
          Public storefront · Indicative prices</p>
      </div>
      <button type="button" className="rounded-lg bg-emerald-900 px-4 py-2 text-white" aria-expanded={open}
        onClick={() => setOpen(!open)}>{open ? "Close catalogue review" : "Review website catalogue"}</button>
    </div>
    {open && <Catalogue store={selectedStoreId} />}
  </section>;
}

type Area = { ward_id: number; municipality: string; ward_number: number; delivery_fee: number;
  minimum_order_value: number; free_delivery_threshold: number | null; estimated_delivery_hours: number | null };

function Catalogue({ store }: { store: string }) {
  const { hasCapability } = useStaffSession();
  const [attempt, setAttempt] = useState(0);
  const [rows, setRows] = useState<Product[]>();
  const [areas, setAreas] = useState<Area[] | null>();
  const [status, setStatus] = useState("Loading catalogue…");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [request, setRequest] = useState("");
  const scoped = store && store !== "all";
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const products = "/api/public/products?limit=2500";
    void loadPreviewRows<Record<string, unknown>>(products, signal, resilientFetch,
      () => setStatus("Waiting for the catalogue. Retrying automatically…"))
      .then(data => {
        if (signal.aborted) return;
        const visible = publishedProducts(data);
        setRows(visible);
        setStatus(visible.length + " published packs" + (data.length === 2500 ? " · first 2,500 listings only" : "") +
          " · " + (data.length - visible.length) + " excluded for missing or invalid prices");
      })
      .catch(() => { if (!signal.aborted) setStatus("Catalogue unavailable. Retry to check current prices."); });
    if (scoped) void loadPreviewRows<Area>("/api/public/delivery-areas?store_id=" + encodeURIComponent(store),
      signal, resilientFetch, () => {})
      .then(data => { if (!signal.aborted) setAreas(data); })
      .catch(() => { if (!signal.aborted) setAreas(null); });
    return () => controller.abort();
  }, [attempt, store, scoped]);

  const products = rows || [];
  const matches = searchProducts(products, query);
  const lines = request.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const checked = lines.map(line => {
    const match = /^(\d+) x .+ - Rs\. ([\d,.]+) \[SKU:([A-Za-z0-9_.-]{1,80})\]$/.exec(line);
    if (!match) return null;
    const found = products.filter(p => p.sku === match[3]);
    const qty = Number(match[1]);
    if (found.length !== 1 || !Number.isSafeInteger(qty) || qty < 1 || qty > 9999) return null;
    const product = found[0];
    const total = qty * product.price;
    return { product, qty, total, changed: Math.abs(Number(match[2].replaceAll(",", "")) - total) >= 0.005,
      verify: isUnavailable(product) || isVariableWeight(product) };
  });
  return <div className="space-y-4 border-t border-slate-200 pt-4">
    <div className="flex flex-wrap items-center gap-3">
      <span role="status">{status}</span>
      <button type="button" className={link} onClick={() => {
        setRows(undefined); setAreas(undefined); setPage(0); setStatus("Loading catalogue…"); setAttempt(n => n + 1);
      }}>Reload catalogue</button>
      <Link className={link} href="/shop">View shop</Link>
      {hasCapability("inventory.read") && <Link className={link} href="/admin/inventory">Check inventory</Link>}
    </div>
    {rows && <>
      <label className="block">Find a product or check a suggestion
        <input className={field} value={query} maxLength={120} placeholder="Name, SKU or pack size · नेपाली / English"
          onChange={e => { setQuery(e.target.value); setPage(0); }} />
      </label>
      {!matches.length && <p>No published match. Check <Link className={link} href="/admin/catalog/products">existing drafts</Link> first.
        {hasCapability("catalog.write") && <> <Link href="/admin/catalog/products?create=1" className={link}>Create product</Link></>}</p>}
      <ul className="divide-y divide-slate-100">
        {matches.slice(page * 10, page * 10 + 10).map(p => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3 [overflow-wrap:anywhere]">
          <div>
            <Link className={link} href={"/product/" + p.slug}>{p.name} · {p.unit || "Check pack"}</Link>
            <p>{p.sku || "Missing SKU"} · {p.category} · {p.availability}</p>
          </div>
          {hasCapability("inventory.read") && p.sku && <StoreComparison product={p} store={store} />}
          <div>{formatPrice(p.price)} · <Link className={link} href={"/admin/catalog/products/" + encodeURIComponent(p.id)}>Review product</Link></div>
        </li>)}
      </ul>
      {matches.length > 10 && <div className="flex gap-3">
        <button type="button" disabled={!page} className={link} onClick={() => setPage(page - 1)}>Previous packs</button>
        {page + 1} / {Math.ceil(matches.length / 10)}
        <button type="button" disabled={(page + 1) * 10 >= matches.length} className={link} onClick={() => setPage(page + 1)}>Next packs</button>
      </div>}
    </>}
    <details>
      <summary className="cursor-pointer font-semibold">Delivery estimates by ward</summary>
      {!scoped ? "Select one store above to check its delivery areas." : areas === undefined ? "Loading areas…" :
        !areas ? "Delivery unavailable. Reload to retry." : !areas.length ? "No delivery wards listed." :
        areas.map(a => <p key={a.ward_id} className="mt-2">{a.municipality} · Ward {a.ward_number} · {formatPrice(a.delivery_fee)} delivery
          {" · Minimum "}{formatPrice(a.minimum_order_value)}
          {a.delivery_fee > 0 && Number(a.free_delivery_threshold) > 0 && " · Free from " + formatPrice(Math.max(a.minimum_order_value, Number(a.free_delivery_threshold)))}
          {Number(a.estimated_delivery_hours) > 0 && " · " + a.estimated_delivery_hours + " h"}</p>)}
    </details>
    {hasCapability("orders.read") && <details>
      <summary className="cursor-pointer font-semibold">Check a WhatsApp request</summary>
      <p className="my-2">Requests and suggestions arrive in WhatsApp. Paste only the item lines with SKU codes. This check stays in this tab and does not create an order or reserve stock.</p>
      <label>WhatsApp item lines<textarea className={field} rows={3} autoComplete="off" maxLength={8000} value={request} onChange={e => setRequest(e.target.value)} /></label>
      <button type="button" className={link} onClick={() => setRequest("")}>Clear item lines</button>
      {rows && !!lines.length && <div aria-live="polite">
        {checked.map((item, i) => <p key={i}>Line {i + 1} · {item ?
          <>{item.qty} × {item.product.name} {item.product.unit} · {formatPrice(item.total)}
            {item.changed && " · Price changed"}{item.verify && " · Check stock or weight"}</> :
          "Check format, quantity or missing / ambiguous SKU"}</p>)}
        {checked.every(x => x && !x.verify) && <strong>Current subtotal {formatPrice(checked.reduce((sum, x) => sum + (x?.total || 0), 0))}</strong>}
        <p>Confirm pack, stock, price and delivery with the customer.</p>
      </div>}
    </details>}
  </div>;
}

function StoreComparison({ product, store }: { product: Product; store: string }) {
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  async function compare() {
    setBusy(true);
    const params = new URLSearchParams({ search: product.sku || "", limit: "200" });
    if (store !== "all") params.set("store_id", store);
    try {
      const response = await resilientFetch("/api/admin/products?" + params, { cache: "no-store", credentials: "include" });
      if (!response.ok) throw new Error();
      const data = await response.json() as { items: { id: string; sku: string; stock: string | number; price: string | number | null; status: string }[] };
      const row = data.items.find(item => item.id === product.id && item.sku === product.sku);
      if (!row) throw new Error();
      const price = Number(row.price);
      setResult((store === "all" ? "Authorized stock " : "Store stock ") + row.stock +
        " · " + row.status + " · " + (price > 0 ? formatPrice(price) +
          (price === product.price ? " matches website" : " differs from website") : "No active price"));
    } catch {
      setResult("Cannot verify this pack. Check the product record.");
    } finally {
      setBusy(false);
    }
  }
  return <div>
    <button type="button" className={link} disabled={busy} onClick={compare}>{busy ? "Checking…" : "Compare stock and price"}</button>
    {result && <p aria-live="polite">{result}</p>}
  </div>;
}
