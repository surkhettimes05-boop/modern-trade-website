import Link from 'next/link';

export default function TermsPage() {
  return <main className="shell page mx-auto max-w-3xl">
    <p className="eyebrow">PASALHO POLICIES</p>
    <h1 className="text-4xl font-bold">Terms of use are being finalized</h1>
    <p className="mt-5 text-lg text-slate-700">PASALHO has not published approved terms for website orders or store purchases. This page does not set purchase, delivery, cancellation, or refund conditions.</p>
    <p className="mt-4 text-slate-700">Before making a purchase or accepting a manual WhatsApp request, ask PASALHO to confirm the applicable price, stock, fulfilment, and purchase conditions directly.</p>
    <p className="mt-6 text-slate-700">For questions, <Link className="font-bold text-emerald-800 underline" href="/contact">contact PASALHO</Link>. The current website opening status is on the <Link className="font-bold text-emerald-800 underline" href="/launch-info">launch updates page</Link>.</p>
  </main>;
}
