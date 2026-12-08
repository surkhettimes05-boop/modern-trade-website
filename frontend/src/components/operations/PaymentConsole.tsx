'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useStaffSession } from '@/components/StaffSessionProvider';
import { resilientFetch } from '@/lib/resilientFetch';

type Intent = { id: string; intent_number: string; provider: string; order_reference: string | null; amount_npr: string; status: string; provider_transaction_id: string | null; created_at: string };
type Summary = { electronic: Array<{ provider: string; status: string; count: number; amount_npr: string }>; cod_collected: { count: number; amount_npr: string }; cod_discrepancies: number; pending_provider_reports: number };
type Reconciliation = { id: string; reconciliation_date: string; provider: string; reconciliation_status: string; transaction_count: number; provider_report_count: number | null };
type Refund = { id: string; refund_number: string; payment_intent_id: string; provider: string; amount_npr: string; status: string; reason: string };

function money(raw: string | number) { return new Intl.NumberFormat('en-NP', { style: 'currency', currency: 'NPR' }).format(Number(raw)); }
function csrfToken() { return decodeURIComponent(document.cookie.match(/(?:^|; )csrf_token=([^;]+)/)?.[1] || ''); }

export function PaymentConsole() {
  const { session, hasCapability } = useStaffSession();
  const storeId = session?.storeAssignment?.id;
  const [summary, setSummary] = useState<Summary | null>(null);
  const [intents, setIntents] = useState<Intent[]>([]);
  const [reconciliations, setReconciliations] = useState<Reconciliation[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [refundAccess, setRefundAccess] = useState(true);
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refundIntent, setRefundIntent] = useState<Intent | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundKey, setRefundKey] = useState('');
  const [refundMessage, setRefundMessage] = useState('');
  const [busyRefund, setBusyRefund] = useState(false);
  const canRequestRefund = hasCapability('refunds.approve') &&
    session?.mfa?.enabled && session.mfa.verified;
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (storeId) params.set('store_id', storeId);
      const filter = new URLSearchParams(params);
      if (provider) filter.set('provider', provider);
      if (status) filter.set('status', status);
      if (search) filter.set('search', search);
      if (dateFrom) filter.set('date_from', dateFrom);
      if (dateTo) filter.set('date_to', dateTo);
      const urls = [`/api/payments/summary?${params}`, `/api/payments/intents?${filter}`, `/api/payments/reconciliations?${params}`, `/api/payments/refunds?${params}&limit=50`];
      const responses = await Promise.all(urls.map((url) => resilientFetch(url, { credentials: 'include', cache: 'no-store' })));
      const bodies = await Promise.all(responses.map((response) => response.json()));
      if (responses.slice(0, 3).some((response) => !response.ok)) throw new Error(bodies.find((body) => body?.error)?.error || 'Payment reports are unavailable');
      setSummary(bodies[0] as Summary);
      setIntents(bodies[1] as Intent[]);
      setReconciliations(bodies[2] as Reconciliation[]);
      setRefundAccess(responses[3].ok);
      setRefunds(responses[3].ok ? bodies[3] as Refund[] : []);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Payment reports are unavailable'); }
    finally { setLoading(false); }
  }, [storeId, provider, status, search, dateFrom, dateTo]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void load(); }
  async function submitRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!refundIntent || !canRequestRefund || refundReason.trim().length < 10) return;
    setBusyRefund(true); setRefundMessage('');
    try {
      const response = await resilientFetch(`/api/payments/intents/${refundIntent.id}/refund`, {
        method: 'POST', credentials: 'include', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken() },
        body: JSON.stringify({ amount_npr: Number(refundIntent.amount_npr),
          reason: refundReason.trim(), idempotency_key: refundKey }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Refund request failed');
      setRefundMessage(`Refund request ${body.refund_number} recorded for review. No money was sent.`);
      setRefundIntent(null); setRefundReason(''); setRefundKey('');
      await load();
    } catch (reason) { setRefundMessage(reason instanceof Error ? reason.message : 'Refund request failed'); }
    finally { setBusyRefund(false); }
  }
  const completed = summary?.electronic.filter((row) => row.status === 'COMPLETED') || [];
  const pending = summary?.electronic.filter((row) => ['CREATED', 'PROCESSING', 'PENDING'].includes(row.status)) || [];
  const failed = summary?.electronic.filter((row) => ['FAILED', 'CANCELLED', 'EXPIRED'].includes(row.status)) || [];
  const refunded = summary?.electronic.filter((row) => row.status === 'REFUNDED') || [];
  const total = (rows: typeof completed) => rows.reduce((sum, row) => sum + Number(row.amount_npr), 0);
  return <main className="space-y-6">
    <header><p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">Finance operations · sandbox preview</p><h1 className="mt-1 text-3xl font-bold">Payments and reconciliation</h1><p className="mt-2 text-slate-600">Provider reports require a certified settlement export. Pending reports are not counted as zero settlements.</p></header>
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[['Electronic collected', money(total(completed))], ['COD collected', money(summary?.cod_collected.amount_npr || 0)], ['Electronic pending', String(pending.reduce((sum, row) => sum + row.count, 0))], ['Failed / expired', String(failed.reduce((sum, row) => sum + row.count, 0))], ['Refunded', money(total(refunded))], ['COD discrepancies', String(summary?.cod_discrepancies || 0)], ['Provider reports pending', String(summary?.pending_provider_reports || 0)]].map(([label, value]) => <section key={label} className="rounded-xl border bg-white p-4"><p className="text-xs uppercase text-slate-500">{label}</p><p className="mt-2 text-xl font-bold">{value}</p></section>)}
    </div>
    <form onSubmit={submit} className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-sm">Transaction or order<input value={search} onChange={(event) => setSearch(event.target.value)} className="mt-1 w-full rounded border p-2" /></label>
      <label className="text-sm">Provider<select value={provider} onChange={(event) => setProvider(event.target.value)} className="mt-1 w-full rounded border p-2"><option value="">All</option><option value="ESEWA">eSewa</option><option value="KHALTI">Khalti</option></select></label>
      <label className="text-sm">Status<select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-1 w-full rounded border p-2"><option value="">All</option>{['PROCESSING', 'PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED'].map((value) => <option key={value}>{value}</option>)}</select></label>
      <label className="text-sm">From<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 w-full rounded border p-2" /></label>
      <label className="text-sm">To<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 w-full rounded border p-2" /></label>
      <button type="submit" className="rounded bg-emerald-800 px-4 py-2 font-semibold text-white">Refresh</button>
    </form>
    <section className="overflow-x-auto rounded-xl border bg-white"><h2 className="p-4 text-xl font-bold">Electronic transactions</h2>{loading ? <p className="p-4">Loading…</p> : <table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-y bg-slate-50"><th className="p-3">Transaction</th><th className="p-3">Provider</th><th className="p-3">Order</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Provider reference</th><th className="p-3">Date</th>{canRequestRefund && <th className="p-3">Refund</th>}</tr></thead><tbody>{intents.map((intent) => <tr key={intent.id} className="border-t"><td className="p-3 font-semibold">{intent.intent_number}</td><td className="p-3">{intent.provider}</td><td className="p-3">{intent.order_reference || '—'}</td><td className="p-3">{money(intent.amount_npr)}</td><td className="p-3">{intent.status}</td><td className="p-3">{intent.provider_transaction_id || '—'}</td><td className="p-3">{new Date(intent.created_at).toLocaleString('en-NP')}</td>{canRequestRefund && <td className="p-3">{intent.status === 'COMPLETED' && !refunds.some((row) => row.payment_intent_id === intent.id && ['REQUESTED', 'PROCESSING', 'COMPLETED'].includes(row.status)) && <button type="button" className="font-semibold text-emerald-800 underline" onClick={() => { setRefundIntent(intent); setRefundReason(''); setRefundKey(crypto.randomUUID()); }}>Request full refund</button>}</td>}</tr>)}</tbody></table>}</section>
    {refundIntent && canRequestRefund && <form onSubmit={(event) => void submitRefund(event)} className="rounded-xl border bg-white p-4"><h2 className="text-xl font-bold">Request full refund</h2><p className="mt-2 text-sm">{refundIntent.intent_number} · {money(refundIntent.amount_npr)}. This records a request for approval; it does not send money.</p><label className="mt-4 block text-sm">Reason<textarea required minLength={10} maxLength={500} value={refundReason} onChange={(event) => setRefundReason(event.target.value)} className="mt-1 w-full rounded border p-2" /></label><div className="mt-3 flex gap-3"><button type="submit" disabled={busyRefund} className="rounded bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">Record request</button><button type="button" onClick={() => setRefundIntent(null)} className="rounded border px-4 py-2">Cancel</button></div></form>}
    {refundMessage && <p role="status" className="rounded border bg-white p-4">{refundMessage}</p>}
    <section className="rounded-xl border bg-white p-4"><h2 className="text-xl font-bold">Daily provider reconciliation</h2><p className="mt-1 text-sm text-slate-600">Refund execution and provider settlement matching remain unavailable until the merchant contract is certified.</p>{reconciliations.map((row) => <p key={row.id} className="mt-3 border-t pt-3 text-sm">{row.reconciliation_date} · {row.provider} · {row.reconciliation_status} · {row.transaction_count} local attempts · {row.provider_report_count ?? 'provider report pending'}</p>)}</section>
    <section className="rounded-xl border bg-white p-4"><h2 className="text-xl font-bold">Refund requests</h2><p className="mt-1 text-sm text-slate-600">Requests wait for approved merchant refund processing. A request does not send money.</p>{!refundAccess ? <p className="mt-3 text-sm">Refund approval access is required to view this queue.</p> : refunds.length === 0 ? <p className="mt-3 text-sm">No refund requests</p> : refunds.map((row) => <p key={row.id} className="mt-3 border-t pt-3 text-sm">{row.refund_number} · {row.provider} · {money(row.amount_npr)} · {row.status} · {row.reason}</p>)}</section>
  </main>;
}
