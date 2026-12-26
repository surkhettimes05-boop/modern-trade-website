'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { BasketSuggestions } from '@/components/BasketSuggestions';
import { resilientFetch } from '@/lib/resilientFetch';
import { formatPrice } from '@/lib/market';

type Order = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  total_amount: number;
  feedback_submitted?: boolean;
  items?: { product_id: string }[];
  events?: { id: string; to_status?: string; created_at: string }[];
};

function OrderFeedback({ id }: { id: string }) {
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const motivation = String(form.get('motivation') || '').trim();
    const hesitation = String(form.get('hesitation') || '').trim();
    if (!motivation && !hesitation) {
      setError('Please answer at least one question.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await resilientFetch('/api/customer/orders/' + id + '/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': decodeURIComponent(document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || ''),
        },
        body: JSON.stringify({ motivation, hesitation }),
      });
      if (response.ok) setSubmitted(true);
      else setError(response.status === 409 ? 'Feedback is closed or already submitted.' : 'Could not save your feedback. Please retry.');
    } catch {
      setError('Could not connect. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (submitted) return <p role="status" className="mt-5 font-semibold text-emerald-800">Thank you for your feedback.</p>;
  return <form onSubmit={send} className="mt-6 grid gap-4 rounded-2xl bg-emerald-50 p-5 text-sm">
    <div><h2 className="text-lg font-bold">How was your shopping experience?</h2>
      <p className="text-slate-600">Optional · Please leave out personal details.</p></div>
    <label>What made you buy today?
      <textarea name="motivation" rows={2} maxLength={500} className="mt-1 block w-full rounded-lg border border-emerald-200 bg-white p-3" />
    </label>
    <label>What almost stopped you?
      <textarea name="hesitation" rows={2} maxLength={500} className="mt-1 block w-full rounded-lg border border-emerald-200 bg-white p-3" />
    </label>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <button className="primary-btn justify-self-start" disabled={busy}>{busy ? 'Sending…' : 'Send feedback'}</button>
  </form>;
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await resilientFetch('/api/customer/orders/' + id, { signal: controller.signal, cache: 'no-store' });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Could not load order');
        setOrder(body);
        setError('');
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load order');
      }
    }
    void load();
    window.addEventListener('focus', load);
    return () => { controller.abort(); window.removeEventListener('focus', load); };
  }, [id]);

  if (error) return <div className="shell page"><p role="alert" className="text-red-700">{error}</p></div>;
  if (!order || order.id !== id) return <div className="shell page">Loading order…</div>;
  const active = !['CANCELLED', 'REFUNDED', 'FAILED'].includes(order.status)
    && !['REFUNDED', 'FAILED'].includes(order.payment_status);
  const paid = order.payment_status === 'PAID';
  return <div className="shell page">
    <div className="mx-auto max-w-2xl">
      <Link href="/account/orders" className="text-emerald-700">← All orders</Link>
      {active && <p className="mt-5 font-semibold text-emerald-800">Thank you for your order!</p>}
      <h1 className="mt-3 break-words">{order.order_number}</h1>
      <p className="mt-2 font-semibold">Status: {order.status}</p>
      <p className="text-slate-600">Total: {formatPrice(Number(order.total_amount))} {paid ? '· Paid' : active && order.payment_method === 'COD' ? '· Cash on delivery' : ''}</p>
      <Link href={`/account/support?order_id=${encodeURIComponent(id)}`} className="mt-4 inline-block text-sm font-semibold text-emerald-700 underline">Get help or request a return</Link>
      {active && (paid || order.payment_method === 'COD') && order.items?.length
        ? <BasketSuggestions purchased={order.items.map(item => item.product_id)} /> : null}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-bold">Timeline</h2>
        {order.events?.map(event => <p className="mt-3 text-sm" key={event.id}>{event.to_status} · {new Date(event.created_at).toLocaleString()}</p>)}
      </section>
      {active && !order.feedback_submitted && <OrderFeedback key={id} id={id} />}
    </div>
  </div>;
}
