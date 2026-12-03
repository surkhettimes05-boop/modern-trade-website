import Link from 'next/link';

export default function PrivacyPage() {
  return <main className="shell page mx-auto max-w-3xl">
    <p className="eyebrow">PASALHO POLICIES</p>
    <h1 className="text-4xl font-bold">Privacy policy is being finalized</h1>
    <p className="mt-5 text-lg text-slate-700">PASALHO has not published an approved privacy policy. This page is a status notice, not a full description of how personal information is handled.</p>
    <p className="mt-4 text-slate-700">You can browse the product catalogue without creating a customer account. If you open WhatsApp from this site, you choose whether to send a message there. Avoid sending sensitive information in an enquiry.</p>
    <p className="mt-6 text-slate-700">For a question about information you have shared with PASALHO, <Link className="font-bold text-emerald-800 underline" href="/contact">contact PASALHO</Link> directly.</p>
  </main>;
}
