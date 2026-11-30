"use client";

import { useEffect, useState } from "react";
import { resilientFetch } from "@/lib/resilientFetch";
import { apiErrorMessage } from "@/lib/apiErrorMessage";

type CreatorAccess = {
  id: string;
  display_name: string;
  creator_code: string;
  contact_email: string | null;
  google_linked: boolean;
  status: string;
};

function csrfToken() {
  return decodeURIComponent(document.cookie.split("; ").find((entry) => entry.startsWith("csrf_token="))?.split("=").slice(1).join("=") || "");
}

export function CreatorGoogleAccessPanel() {
  const [creators, setCreators] = useState<CreatorAccess[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await resilientFetch("/api/creators", { credentials: "include", cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(apiErrorMessage(body, "Could not load creators."));
    const items = Array.isArray(body.items) ? body.items as CreatorAccess[] : [];
    setCreators(items);
    setDrafts(Object.fromEntries(items.map((creator) => [creator.id, creator.contact_email || ""])));
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load creators.")); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function save(creator: CreatorAccess) {
    const email = (drafts[creator.id] || "").trim();
    if (!email) return;
    setBusyId(creator.id); setError(""); setNotice("");
    try {
      const response = await resilientFetch(`/api/creators/${creator.id}/contact`, {
        method: "PATCH", credentials: "include",
        headers: { "content-type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify({ contact_email: email }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiErrorMessage(body, "Could not update creator email."));
      setNotice(`Google sign-in email saved for ${creator.display_name}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update creator email.");
    } finally { setBusyId(""); }
  }

  return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="text-lg font-bold text-slate-950">Creator Google access</h2>
    <p className="mt-1 text-sm text-slate-600">Before a creator signs in, save the exact email on their Google account. The first successful sign-in permanently links that Google account to the creator profile.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="mt-3 text-sm text-emerald-800">{notice}</p>}
    <div className="mt-4 space-y-3">
      {creators.map((creator) => <div key={creator.id} className="grid gap-2 border-t border-slate-100 pt-3 md:grid-cols-[1fr_1.5fr_auto] md:items-end">
        <div><strong className="block text-sm">{creator.display_name}</strong><span className="text-xs text-slate-500">{creator.creator_code} · {creator.status} · {creator.google_linked ? "Google linked" : "Not linked"}</span></div>
        <label className="text-xs font-semibold text-slate-600">Verified Google email
          <input type="email" disabled={creator.google_linked} value={drafts[creator.id] || ""} onChange={(event) => setDrafts((current) => ({ ...current, [creator.id]: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal disabled:bg-slate-100" />
        </label>
        <button type="button" disabled={creator.google_linked || busyId === creator.id || !drafts[creator.id]?.trim() || drafts[creator.id]?.trim() === creator.contact_email} onClick={() => void save(creator)} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busyId === creator.id ? "Saving…" : "Save email"}</button>
      </div>)}
      {!creators.length && <p className="text-sm text-slate-500">No creators yet. Create one below with a Google email.</p>}
    </div>
  </section>;
}
