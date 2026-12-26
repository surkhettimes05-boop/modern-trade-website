import Link from 'next/link';

export default function TermsPage() {
  return <main className="shell page mx-auto max-w-3xl">
    <p className="eyebrow">PASALHO POLICIES</p>
    <h1 className="text-4xl font-bold">WhatsApp ordering conditions</h1>
    <p className="mt-5 text-lg text-slate-700">Sending a request does not reserve goods or create a confirmed purchase. Wait for staff to confirm the pack, available quantity, final price, delivery fee, payment method and delivery time. Keep the request number. To correct or cancel a request, reply in the same chat with that number. Ask staff to confirm any applicable cancellation and refund conditions before accepting the order.</p>
    <p className="mt-4 text-slate-700">Before making a purchase or accepting a manual WhatsApp request, ask PASALHO to confirm the applicable price, stock, fulfilment, and purchase conditions directly.</p>
    <p className="mt-6 text-slate-700">For questions, <Link className="font-bold text-emerald-800 underline" href="/contact">contact PASALHO</Link>. The current website opening status is on the <Link className="font-bold text-emerald-800 underline" href="/launch-info">launch updates page</Link>.</p>
  </main>;
}
