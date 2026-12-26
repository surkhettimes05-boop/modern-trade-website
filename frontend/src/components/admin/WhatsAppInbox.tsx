"use client";
import { useEffect, useState } from "react";
import { useStaffSession } from "@/components/StaffSessionProvider";

type Entry = { received_at: string; kind: "order" | "suggestion"; reference: string | null; summary: string };

export function WhatsAppInbox() {
  const { session } = useStaffSession();
  if (session?.scope?.type !== "GLOBAL" || !(session.role?.key === "platform_admin" || session.capabilities?.includes("system.manage"))) return null;
  return <Inbox />;
}

function Inbox() {
  const [items, setItems] = useState<Entry[]>([]);
  const [status, setStatus] = useState("Loading requests…");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch("/api/admin/whatsapp-inbox", { cache:"no-store", signal:controller.signal });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!Array.isArray(data.items)) throw new Error();
        if (!controller.signal.aborted) {
          setItems(data.items);
          setStatus("Checked " + new Date().toLocaleTimeString("en-NP", {timeZone:"Asia/Kathmandu"}) + " NPT");
        }
      } catch {
        if (!controller.signal.aborted) { setItems([]); setStatus("Inbox unavailable. Check WhatsApp directly."); }
      } finally { busy = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [attempt]);
  const shown = items.filter(item => filter === "all" || item.kind === filter);
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
    <h2 className="font-semibold text-slate-950">WhatsApp inbox</h2>
    <p>Latest 100 requests and suggestions from the last 30 days. Verify each request in WhatsApp before confirming stock or price. No order is placed here.</p>
    <div className="flex flex-wrap items-center gap-3">
      <select aria-label="WhatsApp message type" className="rounded border p-2" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">All messages</option><option value="order">Order requests</option><option value="suggestion">Suggestions</option>
      </select>
      <button type="button" className="font-semibold text-emerald-800 underline" onClick={() => setAttempt(n => n+1)}>Refresh inbox</button>
      <span aria-live="polite">{status}</span>
    </div>
    {status.startsWith("Checked") && !shown.length && <p>No matching messages.</p>}
    <div className="max-h-96 divide-y overflow-auto">{shown.map((item,i) =>
      <article className="py-3 [overflow-wrap:anywhere]" key={i}>
        <strong>{item.kind === "order" ? "Order request" : "Suggestion"} {item.reference}</strong>
        <p>{new Date(item.received_at).toLocaleString("en-NP",{timeZone:"Asia/Kathmandu"})} NPT</p>
        <p className="whitespace-pre-wrap">{item.summary}</p>
      </article>)}</div>
  </section>;
}
