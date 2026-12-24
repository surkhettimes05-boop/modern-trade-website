import { buildMetadata } from '@/lib/seo';
import { buildWhatsAppUrl } from '@/lib/whatsappOrder';

export const metadata = buildMetadata({
  title: 'Supply PASALHO',
  path: '/suppliers',
  description: 'Share wholesale prices, pack sizes and delivery terms with PASALHO in Birendranagar, Surkhet.',
});

const quotation = 'PASALHO supplier enquiry:\nBusiness or farm name:\nProduct categories and brands:\nWholesale prices and pack sizes:\nMinimum order quantity:\nDelivery to Birendranagar:\nLead time:\nPayment terms:\n';

export default function SuppliersPage() {
  return <section className="shell page mx-auto max-w-4xl">
    <div className="rounded-3xl bg-emerald-950 p-6 text-white sm:p-10">
      <p className="text-sm font-bold uppercase tracking-widest text-amber-300">Procurement · Surkhet</p>
      <h1 className="mt-4 text-4xl font-black">Grow with PASALHO.</h1>
      <p className="mt-4 text-lg">We welcome enquiries from local farmers, manufacturers, authorized distributors and wholesalers.</p>
    </div>
    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      {['FMCG and household essentials', 'Rice, pulses and spices', 'Fresh produce and farm products', 'Other everyday essentials'].map(category => <div key={category} className="rounded-2xl border border-slate-200 p-5 font-bold">{category}</div>)}
    </div>
    <h2 className="mt-8 text-2xl font-bold">What to include in your quotation</h2>
    <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700">
      <li>Product, brand, pack size and wholesale price</li>
      <li>Minimum order quantity and delivery terms for Birendranagar</li>
      <li>Lead times, payment terms and product documentation where applicable</li>
    </ul>
    <a className="primary-btn mt-6 inline-flex" href={buildWhatsAppUrl(quotation)} target="_blank" rel="noopener noreferrer">Prepare supplier enquiry on WhatsApp</a>
    <p className="mt-4 text-sm text-slate-600">You choose whether to send the message. Do not include bank credentials or sensitive documents. All enquiries are subject to review; no purchase commitment is made.</p>
  </section>;
}
