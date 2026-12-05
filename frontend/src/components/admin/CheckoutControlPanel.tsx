"use client";

import { useCallback, useEffect, useState } from "react";
import { resilientFetch } from "@/lib/resilientFetch";
import { useStaffSession } from "@/components/StaffSessionProvider";
import { ConfirmActionDialog } from "@/components/admin/ConfirmActionDialog";

type ReadinessCheck = { key: string; label: string; ready: boolean; detail: string };
type CheckoutControl = { enabled: boolean; acceptingOrders?: boolean; readiness: ReadinessCheck[]; appAcceptingOrders?: boolean; appReadiness?: ReadinessCheck[]; error?: string };

function csrfToken() {
  return decodeURIComponent(document.cookie.split("; ").find((entry) => entry.startsWith("csrf_token="))?.split("=").slice(1).join("=") || "");
}

export function CheckoutControlPanel() {
  const { session } = useStaffSession();
  const canChange = session?.scope?.type === "GLOBAL" && (
    session?.role?.key === "platform_admin" || session?.capabilities?.includes("system.manage")
  );
  const [status, setStatus] = useState<CheckoutControl | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [editingGate, setEditingGate] = useState<string | null>(null);
  const [revokeGate, setRevokeGate] = useState<string | null>(null);
  const [signerName, setSignerName] = useState("");
  const [evidenceReference, setEvidenceReference] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await resilientFetch("/api/admin/checkout-control", { credentials: "include", cache: "no-store" });
      const body = await response.json() as CheckoutControl;
      if (!response.ok) throw new Error(body.error || "Could not load checkout status");
      setStatus(body);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load checkout status");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function changeCheckout() {
    if (!status || !canChange) return;
    const enabled = !status.enabled;
    const action = enabled ? "OPEN CHECKOUT" : "CLOSE CHECKOUT";
    setBusy(true);
    setError("");
    try {
      const response = await resilientFetch("/api/admin/checkout-control", {
        method: "PATCH",
        credentials: "include",
        cache: "no-store",
        headers: { "content-type": "application/json", "x-csrf-token": csrfToken() },
        body: JSON.stringify({ enabled, confirmation: action }),
      });
      const body = await response.json() as CheckoutControl;
      if (!response.ok) {
        if (body.readiness) setStatus({ enabled: body.enabled, acceptingOrders: body.acceptingOrders, readiness: body.readiness });
        throw new Error(body.error || "Could not change checkout status");
      }
      setStatus(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change checkout status");
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  }

  async function changeApproval(gateKey: string, revoke: boolean) {
    if (!canChange) return;
    setBusy(true);
    setError("");
    try {
      const response = await resilientFetch(`/api/admin/checkout-control/approvals/${encodeURIComponent(gateKey)}`, {
        method: revoke ? "DELETE" : "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "content-type": "application/json", "x-csrf-token": csrfToken() },
        ...(!revoke ? { body: JSON.stringify({ signer_name: signerName.trim(), evidence_reference: evidenceReference.trim() }) } : {}),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not update release signoff");
      setEditingGate(null);
      setRevokeGate(null);
      setSignerName("");
      setEvidenceReference("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update release signoff");
    } finally {
      setBusy(false);
    }
  }

  const ready = Boolean(status?.readiness.length && status.readiness.every((check) => check.ready));
  const structuralChecks = status?.readiness.filter((check) => !check.key.startsWith("approval:")) || [];
  const approvalChecks = status?.readiness.filter((check) => check.key.startsWith("approval:")) || [];
  const appChecks = status?.appReadiness?.filter((check) => check.key === "app_switches" || check.key === "app_otp") || [];
  const appIdentityCheck = status?.appReadiness?.find((check) => check.key === "approval:app_identity");
  return <section data-testid="checkout-control-panel" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold text-slate-950">Website checkout</h2>
        <p className="mt-1 text-sm text-slate-600">Cash on delivery orders. This switch affects customers immediately and can be closed again here.</p>
      </div>
      <strong className={`rounded-full px-3 py-1 text-sm ${status?.enabled && status.acceptingOrders !== false ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
        {status ? status.enabled ? status.acceptingOrders === false ? "Paused by release gate" : "Open" : "Closed" : "Checking…"}
      </strong>
    </div>
    <ul className="mt-5 space-y-2 text-sm">
      {structuralChecks.map((check) => <li key={check.key} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-2">
        <span>{check.ready ? "✓" : "○"} {check.label}</span>
        <span className={check.ready ? "text-emerald-800" : "text-amber-900"}>{check.detail}</span>
      </li>)}
    </ul>
    <h3 className="mt-6 font-semibold text-slate-950">Launch signoffs</h3>
    <p className="mt-1 text-sm text-slate-600">Record the named approver and a reviewable evidence reference for each gate. Recording a signoff attests that the underlying evidence has been checked.</p>
    <ul className="mt-3 space-y-3 text-sm">
      {approvalChecks.map((check) => {
        const gateKey = check.key.slice("approval:".length);
        return <li key={check.key} className="border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><strong className="font-medium text-slate-900">{check.ready ? "✓" : "○"} {check.label}</strong><p className={check.ready ? "text-emerald-800" : "text-amber-900"}>{check.detail}</p></div>
            {canChange && <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => { setEditingGate(gateKey); setSignerName(""); setEvidenceReference(""); }} className="font-semibold text-emerald-900 underline">{check.ready ? "Update signoff" : "Record signoff"}</button>
              {check.ready && <button type="button" disabled={busy} onClick={() => setRevokeGate(gateKey)} className="font-semibold text-red-700 underline">Revoke</button>}
            </div>}
          </div>
          {editingGate === gateKey && <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void changeApproval(gateKey, false); }}>
            <label className="font-medium text-slate-800">Named approver<input required minLength={3} maxLength={120} value={signerName} onChange={(event) => setSignerName(event.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2" /></label>
            <label className="font-medium text-slate-800">Evidence reference<input required minLength={8} maxLength={500} value={evidenceReference} onChange={(event) => setEvidenceReference(event.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2" /></label>
            <div className="flex gap-2 sm:col-span-2"><button type="submit" disabled={busy} className="rounded bg-emerald-900 px-3 py-2 font-semibold text-white disabled:opacity-50">Save signoff</button><button type="button" onClick={() => setEditingGate(null)} className="rounded border border-slate-300 px-3 py-2">Cancel</button></div>
          </form>}
        </li>;
      })}
    </ul>
    {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
    <div className="mt-5 flex flex-wrap items-center gap-3">
      {canChange && <button type="button" onClick={() => setConfirmOpen(true)} disabled={!status || busy || (!status.enabled && !ready)} className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? "Saving…" : status?.enabled ? "Close website checkout" : "Open website checkout"}
      </button>}
      <button type="button" onClick={() => void refresh()} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800">Refresh checks</button>
    </div>
    {!canChange && <p className="mt-3 text-sm text-slate-600">A global system administrator can change checkout status.</p>}
    {!ready && <p className="mt-3 text-sm text-amber-900">Complete the checks above before opening checkout. Test Google sign-in and a real order before launch.</p>}
    <div className="mt-8 border-t border-slate-200 pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h3 className="font-semibold text-slate-950">Native app orders</h3><p className="mt-1 text-sm text-slate-600">The app has separate production settings and OTP identity evidence. Shared store, catalogue, policy, cash, recovery, and security signoffs above also apply.</p></div>
        <strong className={`rounded-full px-3 py-1 text-sm ${status?.appAcceptingOrders ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>{status ? status.appAcceptingOrders ? "Ready" : "Closed by release gate" : "Checking…"}</strong>
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {appChecks.map((check) => <li key={check.key} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-2"><span>{check.ready ? "✓" : "○"} {check.label}</span><span className={check.ready ? "text-emerald-800" : "text-amber-900"}>{check.detail}</span></li>)}
      </ul>
      {appIdentityCheck && <div className="mt-4 border-t border-slate-100 pt-3 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><strong className="font-medium text-slate-900">{appIdentityCheck.ready ? "✓" : "○"} {appIdentityCheck.label}</strong><p className={appIdentityCheck.ready ? "text-emerald-800" : "text-amber-900"}>{appIdentityCheck.detail}</p></div>
          {canChange && <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => { setEditingGate("app_identity"); setSignerName(""); setEvidenceReference(""); }} className="font-semibold text-emerald-900 underline">{appIdentityCheck.ready ? "Update signoff" : "Record signoff"}</button>{appIdentityCheck.ready && <button type="button" disabled={busy} onClick={() => setRevokeGate("app_identity")} className="font-semibold text-red-700 underline">Revoke</button>}</div>}
        </div>
        {editingGate === "app_identity" && <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void changeApproval("app_identity", false); }}>
          <label className="font-medium text-slate-800">Named approver<input required minLength={3} maxLength={120} value={signerName} onChange={(event) => setSignerName(event.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2" /></label>
          <label className="font-medium text-slate-800">Evidence reference<input required minLength={8} maxLength={500} value={evidenceReference} onChange={(event) => setEvidenceReference(event.target.value)} className="mt-1 w-full rounded border border-slate-300 p-2" /></label>
          <div className="flex gap-2 sm:col-span-2"><button type="submit" disabled={busy} className="rounded bg-emerald-900 px-3 py-2 font-semibold text-white disabled:opacity-50">Save signoff</button><button type="button" onClick={() => setEditingGate(null)} className="rounded border border-slate-300 px-3 py-2">Cancel</button></div>
        </form>}
      </div>}
    </div>
    {confirmOpen && status && <ConfirmActionDialog
      title={status.enabled ? "Close website checkout" : "Open website checkout"}
      description={status.enabled ? "New customer orders will be refused immediately." : "Customers can place real cash on delivery orders immediately. Confirm that all launch approvals and operational checks are complete."}
      confirmLabel={status.enabled ? "Close checkout" : "Open checkout"}
      confirmationPhrase={status.enabled ? "CLOSE CHECKOUT" : "OPEN CHECKOUT"}
      busy={busy}
      onClose={() => setConfirmOpen(false)}
      onConfirm={() => void changeCheckout()}
    />}
    {revokeGate && <ConfirmActionDialog
      title="Revoke launch signoff"
      description={revokeGate === "app_identity" ? "This will stop new native app orders immediately." : "This will stop new website and native app orders immediately if either channel is open."}
      confirmLabel="Revoke signoff"
      confirmationPhrase="REVOKE SIGNOFF"
      busy={busy}
      onClose={() => setRevokeGate(null)}
      onConfirm={() => void changeApproval(revokeGate, true)}
    />}
  </section>;
}
