import { buildMetadata } from '@/lib/seo';
import Link from 'next/link';
import { buildWhatsAppUrl } from '@/lib/whatsappOrder';

export const metadata = buildMetadata({
  title: 'Build PASALHO with us',
  path: '/build-with-us',
  description: 'Suggest products, brands and shopping improvements for PASALHO in Birendranagar, Surkhet.',
});

const topics = [
  { title: 'Products and brands', description: 'Which groceries, pack sizes or brands should we stock?', message: 'PASALHO product suggestion:\nProduct or brand:\nPreferred pack size:\n' },
  { title: 'Store location', description: 'Which area in Birendranagar would be convenient for you?', message: 'PASALHO location suggestion:\nArea or landmark:\nWhy it would be convenient:\n' },
  { title: 'Shopping experience', description: 'What would make everyday shopping better for your household?', message: 'PASALHO shopping feedback:\nWhat I would improve:\n' },
];

export default function BuildWithUsPage() {
  return <section className="shell page mx-auto max-w-4xl">
    <p className="eyebrow">COMMUNITY · SURKHET</p>
    <h1 className="text-4xl font-black">Build PASALHO with us.</h1>
    <p lang="ne" className="mt-3 text-xl font-bold text-emerald-900">तपाईंको सुझाव, हाम्रो तयारी।</p>
    <p className="mt-4 max-w-2xl text-lg text-slate-700">Tell us what you want from your future supermarket. Your feedback helps our team plan the first store.</p>
    <div className="mt-8 grid gap-4 sm:grid-cols-3">
      {topics.map(topic => <article key={topic.title} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-bold">{topic.title}</h2>
        <p className="mt-2 flex-1 text-slate-700">{topic.description}</p>
        <a className="primary-btn mt-5" href={buildWhatsAppUrl(topic.message)} target="_blank" rel="noopener noreferrer">Suggest on WhatsApp</a>
      </article>)}
    </div>
    <p className="mt-6 text-sm text-slate-600">These links open a draft message in WhatsApp; nothing is submitted automatically. Share only information you are comfortable providing. Suggestions do not guarantee availability or a particular store location.</p>
    <Link className="mt-6 inline-block font-bold text-emerald-900 underline" href="/launch-info">View launch updates</Link>
  </section>;
}
