"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { FirebaseGoogleSignInButton } from "@/components/GoogleSignInButton";
import { creatorReferralUrl } from "@/lib/creatorReferralUrl";
import BrandLogo from "@/components/BrandLogo";

type Creator = { id: string; code: string; name: string; phone_masked: string; referral_slug: string; referral_url: string };
type Purchase = { source_system: string; source_transaction_number: string; eligible_spend_npr: string; reward_amount_npr: string; cogs_npr: string | null; cost_status: string; event_status: string; eligible_at: string; available_at: string };
type Dashboard = {
  summary: { clicks: number; registrations: number; purchases: number; purchasing_customers: number; attributed_sales_npr: string; gross_rewards_npr: string; verified_cogs_npr: string; purchases_missing_cogs: number; contribution_after_cogs_and_rewards_npr: string | null };
  ledger: { balance_npr: string; earned_npr: string; reversed_npr: string; paid_npr: string };
  purchases: Purchase[];
  lite_commission: { code: string; balance_npr: string; pending_npr: string; available_npr: string; recent: Array<{ event_type: string; source_type: string; eligible_spend_npr: string; amount_npr: string; created_at: string; available_at: string }> } | null;
  profitability_status: string;
};
const money = (v: string | number) => new Intl.NumberFormat("en-NP", { style: "currency", currency: "NPR", maximumFractionDigits: 2 }).format(Number(v || 0));

export default function CreatorPortalPage() {
  const [stage, setStage] = useState<"sign-in" | "dashboard">("sign-in");
  const [creator, setCreator] = useState<Creator | null>(null);
  const [data, setData] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      fetch("/api/creator-portal/me", { credentials: "include", cache: "no-store" }),
      fetch("/api/creator-portal/overview", { credentials: "include", cache: "no-store" }),
    ]);
    if (!a.ok || !b.ok) throw new Error("Creator login required.");
    const me = await a.json(); const overview = await b.json();
    setCreator({ ...me.creator, referral_url: creatorReferralUrl(me.creator.referral_slug) });
    setData(overview); setStage("dashboard");
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load().catch(() => undefined); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function signInWithGoogle(credential: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/creator-portal/google", {
        method: "POST", credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Creator Google sign-in failed.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Creator Google sign-in failed.");
    } finally { setBusy(false); }
  }
  async function logout() {
    const raw = document.cookie.split("; ").find((v) => v.startsWith("pasalho_creator_csrf="))?.split("=").slice(1).join("=") || "";
    await fetch("/api/creator-portal/logout", { method: "POST", credentials: "include", headers: { "x-csrf-token": decodeURIComponent(raw) } });
    setCreator(null); setData(null); setStage("sign-in");
  }

  return <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 text-slate-900">
    {stage !== "dashboard" ? <section className="mx-auto mt-12 max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
      <BrandLogo size={48} />
      <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">Pasalho Creator Programme</p>
      <h1 className="mt-3 text-3xl font-bold">Creator sign in</h1>
      <p className="mb-6 mt-2 text-sm text-slate-600">Continue with the Google account whose verified email is on your PASALHO creator profile.</p>
      <FirebaseGoogleSignInButton disabled={busy} onCredential={signInWithGoogle} onError={setError} />
      {busy && <p role="status" className="mt-4 text-sm text-slate-600">Signing in…</p>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </section> : creator && data && <>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><BrandLogo size={38} /><p className="mt-3 text-sm font-semibold uppercase tracking-wider text-emerald-700">Pasalho Creator Programme</p><h1 className="mt-2 text-3xl font-bold">Welcome, {creator.name}</h1><p className="mt-1 text-sm text-slate-500">Creator ID: {creator.code} · {creator.phone_masked}</p></div>
        <button onClick={logout} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Sign out</button>
      </header>
      <section className="mt-8 rounded-2xl bg-slate-900 p-6 text-white">
        <p className="text-sm text-slate-300">Your referral link</p><a className="mt-2 block break-all text-lg font-semibold underline" href={creator.referral_url} target="_blank" rel="noreferrer">{creator.referral_url}</a>
        <div className="mt-4 flex flex-wrap items-start gap-3"><button onClick={() => void navigator.clipboard.writeText(creator.referral_url)} className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900">Copy link</button><div className="rounded-lg bg-white p-3"><QRCodeSVG value={creator.referral_url} size={176} level="M" aria-label="Creator referral QR code" /></div></div>
      </section>
      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Referral clicks', data.summary.clicks],
          ['Registered customers', data.summary.registrations],
          ['Attributed purchases', data.summary.purchases],
          ['Attributed sales', money(data.summary.attributed_sales_npr)],
        ].map(([label, value]) => <article key={String(label)} className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p></article>)}
      </section>
      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Website and legacy rewards ledger (includes pending)</p><p className="mt-2 text-3xl font-bold">{money(data.ledger.balance_npr)}</p><p className="mt-2 text-xs text-slate-500">Earned {money(data.ledger.earned_npr)} · Reversed {money(data.ledger.reversed_npr)} · Paid {money(data.ledger.paid_npr)} · Cash-out settlement is not enabled yet</p></article>
        <article className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Contribution after verified COGS and creator rewards</p><p className="mt-2 text-3xl font-bold">{data.summary.contribution_after_cogs_and_rewards_npr === null ? "Not yet measurable" : money(data.summary.contribution_after_cogs_and_rewards_npr)}</p><p className="mt-2 text-xs text-slate-500">{data.summary.purchases_missing_cogs > 0 ? `${data.summary.purchases_missing_cogs} attributed purchases are missing cost evidence.` : "Based on verified POS cost snapshots only. This is before delivery, staff, rent, tax and other operating expenses; it is not net profit or ROI."}</p></article>
      </section>
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-bold">Pasalho Lite commission</h2>
        {data.lite_commission ? <>
          <p className="mt-2 text-3xl font-bold">{money(data.lite_commission.balance_npr)}</p>
          <p className="mt-2 text-sm text-slate-600">Pending {money(data.lite_commission.pending_npr)} · Available {money(data.lite_commission.available_npr)}</p>
          <p className="mt-2 text-xs text-slate-500">Calculated and held in Pasalho Lite after eligible POS sales or paid COD deliveries. Returns reverse the corresponding commission.</p>
          {data.lite_commission.recent.length > 0 && <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-2">Date</th><th className="p-2">Event</th><th className="p-2">Channel</th><th className="p-2">Eligible spend</th><th className="p-2">Commission</th></tr></thead><tbody>{data.lite_commission.recent.map((entry, i) => <tr key={`${entry.created_at}-${i}`} className="border-t border-slate-100"><td className="p-2">{new Date(entry.created_at).toLocaleDateString("en-NP")}</td><td className="p-2">{entry.event_type}</td><td className="p-2">{entry.source_type === "SALE" ? "POS" : "COD"}</td><td className="p-2">{money(entry.eligible_spend_npr)}</td><td className="p-2">{money(entry.amount_npr)}</td></tr>)}</tbody></table></div>}
        </> : <p className="mt-2 text-sm text-amber-700">Lite commission data is temporarily unavailable. No commission balance is estimated here.</p>}
      </section>
      <section className="mt-8 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-5"><h2 className="font-bold">Recent attributed purchases</h2></div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-500"><tr><th className="p-3">Date</th><th className="p-3">Channel</th><th className="p-3">Order</th><th className="p-3">Sales</th><th className="p-3">COGS</th><th className="p-3">Reward</th><th className="p-3">Status</th></tr></thead><tbody>{data.purchases.map((p, i) => <tr key={p.source_system + p.source_transaction_number + i} className="border-t border-slate-100"><td className="p-3">{new Date(p.eligible_at).toLocaleDateString('en-NP')}</td><td className="p-3">{p.source_system}</td><td className="p-3">{p.source_transaction_number || '—'}</td><td className="p-3">{money(p.eligible_spend_npr)}</td><td className="p-3">{p.cost_status === "VERIFIED" && p.cogs_npr !== null ? money(p.cogs_npr) : "Unknown"}</td><td className="p-3">{money(p.reward_amount_npr)}</td><td className="p-3">{p.event_status}</td></tr>)}</tbody></table></div>
        {!data.purchases.length && <p className="p-5 text-sm text-slate-500">No attributed purchases yet. Share your link to start tracking.</p>}
      </section>
    </>}
  </main>;
}
