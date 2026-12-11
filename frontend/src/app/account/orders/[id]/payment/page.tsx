'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { resilientFetch } from '@/lib/resilientFetch';
import { formatPrice } from '@/lib/market';

type Order = { id: string; order_number: string; total_amount: number | string; payment_method: string; payment_status: string; status: string };
type Payment = { id: string; intent_number: string; provider: string; amount_npr: number | string; status: string; provider_payment_url?: string | null; form?: Record<string, string> | null };
type PaymentView = { order: Order; payment: Payment | null; message?: string };

function csrf() { return document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || ''; }
function sandboxUrl(raw: string | null | undefined, host: string) {
  if (!raw) return null;
  try { const url = new URL(raw); return url.protocol === 'https:' && url.hostname === host ? url.href : null; }
  catch { return null; }
}

export default function OrderPaymentPage() {
  const { id } = useParams<{ id: string }>();
  const [view, setView] = useState<PaymentView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const response = await resilientFetch(`/api/customer/orders/${encodeURIComponent(id)}/payment`, { credentials: 'include', cache: 'no-store' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not load payment');
    setView(body as PaymentView);
  }, [id]);
  const action = useCallback(async (kind: 'verify' | 'retry') => {
    setBusy(true); setError('');
    try {
      const response = await resilientFetch(`/api/customer/orders/${encodeURIComponent(id)}/payment/${kind}`, {
        method: 'POST', credentials: 'include', headers: { 'x-csrf-token': csrf() },
      });
      const body = await response.json();
      if (!response.ok && response.status !== 202) throw new Error(body.error || 'Payment check failed');
      setView(body as PaymentView);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Payment check failed');
    } finally { setBusy(false); }
  }, [id]);
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => load().then(() => {
      if (active && new URLSearchParams(window.location.search).get('verify') === '1') void action('verify');
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load payment'); }), 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [load, action]);
  const payment = view?.payment;
  const order = view?.order;
  const paid = order?.payment_status === 'PAID' && payment?.status === 'COMPLETED';
  const fulfillmentReview = paid && order?.status === 'PENDING_PAYMENT';
  const retryable = payment && ['FAILED', 'CANCELLED', 'EXPIRED'].includes(payment.status);
  const khaltiUrl = payment?.provider === 'KHALTI' ? sandboxUrl(payment.provider_payment_url, 'test-pay.khalti.com') : null;
  const esewaUrl = payment?.provider === 'ESEWA' ? sandboxUrl(payment.provider_payment_url, 'rc-epay.esewa.com.np') : null;
  return <main className="shell page max-w-2xl">
    <Link href={`/account/orders/${encodeURIComponent(id)}`} className="text-emerald-700">← Order details</Link>
    <h1 className="mt-4">Payment status</h1>
    {order && <section className="mt-5 rounded-2xl border bg-white p-5">
      <p className="font-semibold">Order {order.order_number}</p>
      <p className="mt-2">Amount due: <strong>{formatPrice(Number(order.total_amount))}</strong></p>
      <p className="mt-2">Method: {order.payment_method}</p>
      <p className="mt-2" role="status">{fulfillmentReview ? 'Payment verified. Stock reservation needs staff review before fulfillment.' : paid ? 'Payment verified. Your receipt is ready.' : `Payment ${payment?.status?.toLowerCase() || 'not started'}. Your order is ${order.payment_status.toLowerCase()}.`}</p>
      {payment && <p className="mt-2 text-sm text-slate-600">Transaction {payment.intent_number}</p>}
    </section>}
    {error && <p role="alert" className="mt-4 rounded bg-red-50 p-3 text-red-700">{error}</p>}
    {view?.message && <p role="status" className="mt-4 rounded bg-amber-50 p-3 text-amber-900">{view.message}</p>}
    {paid && <Link href={`/account/orders/${encodeURIComponent(id)}`} className="primary-btn mt-5 inline-block">View receipt and order</Link>}
    {!paid && payment?.status === 'PENDING' && khaltiUrl && <a href={khaltiUrl} className="primary-btn mt-5 inline-block">Continue to Khalti sandbox</a>}
    {!paid && payment?.status === 'PENDING' && esewaUrl && payment.form && <form action={esewaUrl} method="POST" className="mt-5">
      {Object.entries(payment.form).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
      <button className="primary-btn" type="submit">Continue to eSewa sandbox</button>
    </form>}
    {!paid && <div className="mt-5 flex flex-wrap gap-3">
      <button type="button" disabled={busy} onClick={() => void action('verify')} className="rounded-lg border border-emerald-700 px-4 py-2 font-semibold text-emerald-800 disabled:opacity-50">{busy ? 'Checking…' : 'Check provider status'}</button>
      {(retryable || !payment) && <button type="button" disabled={busy} onClick={() => void action('retry')} className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-50">Retry payment safely</button>}
    </div>}
    <p className="mt-5 text-sm text-slate-600">A return from the provider does not confirm payment. PASALHO checks the provider directly before marking this order paid. If a payment is processing, contact support before paying again.</p>
  </main>;
}
