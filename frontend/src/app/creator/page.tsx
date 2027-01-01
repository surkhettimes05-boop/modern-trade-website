"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { FirebaseGoogleSignInButton } from "@/components/GoogleSignInButton";
import { creatorReferralUrl } from "@/lib/creatorReferralUrl";
import BrandLogo from "@/components/BrandLogo";

type Creator = { id: string; code: string; name: string; phone_masked: string; referral_slug: string; referral_url: string };
import Statement, {type Report as Dashboard} from "./Statement";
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
    if(!overview.web)throw new Error("Creator reporting update required.");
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
      <Statement report={data} link={creator.referral_url} qr={<QRCodeSVG value={creator.referral_url} size={160} marginSize={4} />} />
    </>}
  </main>;
}
