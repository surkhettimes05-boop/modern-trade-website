"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { resilientFetch } from "@/lib/resilientFetch";

type Ticket = {
  id: string;
  ticket_id: string;
  subject: string;
  description?: string;
  category: string;
  status: string;
  order_id?: string | null;
  created_at: string;
  messages?: Array<{ id: string; sender_type: string; message: string; created_at: string }>;
};

function csrfToken() {
  return decodeURIComponent(document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || "");
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await resilientFetch(path, { credentials: "include", cache: "no-store", ...options });
  const body = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function SupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [orderId, setOrderId] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadTickets = useCallback(async () => {
    try {
      const rows = await api<Ticket[]>("/api/customer/support/tickets");
      setTickets(rows);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load support requests");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const order = new URLSearchParams(window.location.search).get("order_id");
      if (order && /^[0-9a-f-]{36}$/i.test(order)) {
        setOrderId(order);
        setCategory("ORDER");
      }
      void loadTickets();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadTickets]);

  async function openTicket(id: string) {
    setError("");
    try {
      setSelected(await api<Ticket>(`/api/customer/support/tickets/${id}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this request");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const created = await api<Ticket>("/api/customer/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify({ subject, description, category, ...(orderId ? { order_id: orderId } : {}) }),
      });
      setSubject(""); setDescription("");
      setNotice(`Request ${created.ticket_id} was recorded. You can follow its status below.`);
      await loadTickets();
      await openTicket(created.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit your request");
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy || !reply.trim()) return;
    setBusy(true); setError("");
    try {
      await api(`/api/customer/support/tickets/${selected.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify({ message: reply.trim() }),
      });
      setReply("");
      await openTicket(selected.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send your message");
    } finally {
      setBusy(false);
    }
  }

  return <main className="shell page max-w-5xl space-y-6">
    <nav className="flex flex-wrap gap-4 text-sm font-semibold text-emerald-800">
      <Link href="/account/dashboard">← Account</Link>
      <Link href="/account/orders">Your orders</Link>
    </nav>
    <div><h1>Support requests</h1><p className="mt-2 text-slate-600">Tell us about an order or product issue and track your request here. Return requests are reviewed by staff; submitting one does not approve a refund.</p></div>
    {orderId && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">This request will be linked to your selected order.</p>}
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold">New request</h2>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <label className="block text-sm font-semibold text-slate-800">Category
          <select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5">
            <option value="GENERAL">General</option><option value="ORDER">Order</option><option value="DELIVERY">Delivery</option><option value="PRODUCT">Product</option><option value="PAYMENT">Cash on delivery</option><option value="RETURN">Return request</option>
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-800">Subject
          <input value={subject} onChange={(event) => setSubject(event.target.value)} required minLength={5} maxLength={120} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5" />
        </label>
        <label className="block text-sm font-semibold text-slate-800">What happened?
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} required minLength={20} maxLength={2000} rows={5} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5" />
        </label>
        <button type="submit" disabled={busy} className="rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Submitting…" : "Submit request"}</button>
      </form>
    </section>
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold">Your requests</h2>
      {loading ? <p className="mt-3 text-sm text-slate-600">Loading requests…</p> : tickets.length === 0 ? <p className="mt-3 text-sm text-slate-600">No requests yet.</p> : <ul className="mt-4 divide-y divide-slate-100">
        {tickets.map((ticket) => <li key={ticket.id}><button type="button" onClick={() => void openTicket(ticket.id)} className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left hover:text-emerald-800"><span><strong>{ticket.subject}</strong><span className="ml-2 text-xs text-slate-500">{ticket.ticket_id}</span></span><span className="text-sm">{ticket.status}</span></button></li>)}
      </ul>}
    </section>
    {selected && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Selected support request">
      <div className="flex flex-wrap justify-between gap-2"><h2 className="text-lg font-bold">{selected.subject}</h2><span className="text-sm font-semibold text-slate-600">{selected.status}</span></div>
      <p className="mt-1 text-xs text-slate-500">{selected.ticket_id} · {dateTime(selected.created_at)}</p>
      <p className="mt-4 whitespace-pre-wrap text-sm text-slate-800">{selected.description}</p>
      <h3 className="mt-6 font-semibold">Messages</h3>
      {!selected.messages?.length ? <p className="mt-2 text-sm text-slate-600">No follow-up messages yet.</p> : <ol className="mt-3 space-y-3">{selected.messages.map((message) => <li key={message.id} className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-600">{message.sender_type === "STAFF" ? "PASALHO staff" : "You"} · {dateTime(message.created_at)}</p><p className="mt-2 whitespace-pre-wrap text-sm">{message.message}</p></li>)}</ol>}
      {selected.status !== "CLOSED" && <form onSubmit={sendReply} className="mt-5 space-y-3"><label className="block text-sm font-semibold">Add a message<textarea value={reply} onChange={(event) => setReply(event.target.value)} required maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5" /></label><button type="submit" disabled={busy || !reply.trim()} className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Send message</button></form>}
    </section>}
  </main>;
}
