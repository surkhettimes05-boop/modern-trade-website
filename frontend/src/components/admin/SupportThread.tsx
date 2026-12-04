"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { resilientFetch } from "@/lib/resilientFetch";
import { ConfirmActionDialog } from "@/components/admin/ConfirmActionDialog";

type Message = { id: string; sender_type: string; message: string; is_internal: boolean; created_at: string };
const statuses = ["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"];

function csrfToken() {
  return decodeURIComponent(document.cookie.match(/(?:^|; )csrf_token=([^;]+)/)?.[1] || "");
}

export function SupportThread({ id, status, onStatusChange }: {
  id: string;
  status: string;
  onStatusChange: (status: string) => void;
}) {
  const { hasCapability } = useStaffSession();
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [nextStatus, setNextStatus] = useState(status);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [closeOpen, setCloseOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canManage = hasCapability("customers.manage");

  const load = useCallback(async () => {
    try {
      const response = await resilientFetch(`/api/admin/support/${id}/messages`, { credentials: "include", cache: "no-store" });
      const body = await response.json() as Message[] | { error?: string };
      if (!response.ok) throw new Error(Array.isArray(body) ? "Could not load messages" : body.error || "Could not load messages");
      setMessages(body as Message[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load messages");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim() || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await resilientFetch(`/api/admin/support/${id}/messages`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify({ message: reply.trim() }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not send reply");
      setReply(""); setNotice("Reply sent to the customer.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send reply");
    } finally {
      setBusy(false);
    }
  }

  async function saveStatus(value: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await resilientFetch(`/api/admin/support/${id}/status`, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify({ status: value }),
      });
      const body = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not update status");
      onStatusChange(body.status || value);
      setNotice("Ticket status updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update status");
    } finally {
      setBusy(false); setCloseOpen(false);
    }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="font-semibold text-slate-950">Conversation</h2>
    {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {loading ? <p className="mt-4 text-sm text-slate-600">Loading messages…</p> : messages.length === 0 ? <p className="mt-4 text-sm text-slate-600">No follow-up messages yet.</p> : <ol className="mt-4 space-y-3">{messages.map((message) => <li key={message.id} className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-600">{message.sender_type === "CUSTOMER" ? "Customer" : "Staff"}{message.is_internal ? " · internal" : ""} · {new Date(message.created_at).toLocaleString("en-NP")}</p><p className="mt-2 whitespace-pre-wrap text-sm">{message.message}</p></li>)}</ol>}
    {canManage && <div className="mt-6 grid gap-4 border-t border-slate-100 pt-5 md:grid-cols-2">
      <form onSubmit={sendReply} className="space-y-2"><label className="block text-sm font-semibold">Reply to customer<textarea value={reply} onChange={(event) => setReply(event.target.value)} required maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5" /></label><button type="submit" disabled={busy || status === "CLOSED" || !reply.trim()} className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Send reply</button></form>
      <div className="space-y-2"><label className="block text-sm font-semibold">Ticket status<select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5">{statuses.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label><button type="button" disabled={busy || nextStatus === status} onClick={() => nextStatus === "CLOSED" ? setCloseOpen(true) : void saveStatus(nextStatus)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Save status</button></div>
    </div>}
    {closeOpen && <ConfirmActionDialog title="Close support ticket" description="The customer will no longer be able to add messages to this ticket. Reopen it if more help is needed." confirmLabel="Close ticket" confirmationPhrase="CLOSE TICKET" busy={busy} onClose={() => setCloseOpen(false)} onConfirm={() => void saveStatus("CLOSED")} />}
  </section>;
}
