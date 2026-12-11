'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function PaymentReturnPage() {
  const router = useRouter();
  useEffect(() => {
    const orderId = localStorage.getItem('pasalho-pending-payment-order');
    if (orderId && /^[0-9a-f-]{36}$/i.test(orderId)) {
      router.replace(`/account/orders/${orderId}/payment?verify=1`);
    }
  }, [router]);
  return <main className="shell page max-w-xl">
    <h1>Checking your payment</h1>
    <p className="mt-3 text-slate-700">PASALHO will confirm payment directly with the provider. Your order history shows the latest verified status.</p>
    <Link href="/account/orders" className="primary-btn mt-5 inline-block">View my orders</Link>
  </main>;
}
