import Link from 'next/link';
import { MapPin, MessageCircle, Phone } from 'lucide-react';
import { WHATSAPP_ENQUIRY_URL, WHATSAPP_ORDER_DISPLAY_NUMBER } from '@/lib/whatsappOrder';

export default function ContactPage() {
  return <div className="shell page max-w-4xl">
    <p className="eyebrow">CONTACT PASALHO</p>
    <h1 className="text-4xl font-bold">We’re here to help</h1>
    <p className="mt-3 max-w-2xl text-lg text-slate-700">Ask about our catalogue, Founding 1000, or the planned Birendranagar store. Our team will respond when available.</p>
    <div className="mt-8 grid gap-5 sm:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <MessageCircle className="text-emerald-800" aria-hidden="true" /><h2 className="mt-4 text-xl font-bold">WhatsApp enquiry</h2>
        <p className="mt-2 text-slate-600">Open a chat with PASALHO. You choose whether to send a message.</p>
        <a className="primary-btn mt-5 w-full" href={WHATSAPP_ENQUIRY_URL} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <Phone className="text-emerald-800" aria-hidden="true" /><h2 className="mt-4 text-xl font-bold">Call us</h2>
        <p className="mt-2 text-slate-600">Speak to PASALHO at {WHATSAPP_ORDER_DISPLAY_NUMBER}.</p>
        <a className="secondary-btn mt-5 w-full" href="tel:+9779822403262">Call {WHATSAPP_ORDER_DISPLAY_NUMBER}</a>
      </section>
    </div>
    <div className="mt-8 rounded-2xl bg-[#f6f3eb] p-6"><div className="flex items-start gap-3"><MapPin className="shrink-0 text-emerald-800" aria-hidden="true" /><div><h2 className="font-bold">Preparing to open in Birendranagar, Surkhet</h2><p className="mt-1 text-slate-700">The store location, opening date, hours, and delivery area will be announced after they are confirmed.</p></div></div></div>
    <p className="mt-6 text-slate-700">Already choosing groceries? <Link className="font-bold text-emerald-800 underline" href="/shop">Browse products</Link> and prepare a manual WhatsApp order request from your cart.</p>
  </div>;
}
