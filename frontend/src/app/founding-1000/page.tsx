import Link from 'next/link';
import { notFound } from 'next/navigation';

export const metadata = { title: 'Founding 1000', description: 'Join the PASALHO founding community in Surkhet.' };

export default function Founding1000Page() {
  if (process.env.NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED !== 'true') notFound();
  return (
    <section className="shell page mx-auto max-w-3xl">
      <div className="rounded-3xl bg-emerald-950 p-6 text-white sm:p-10">
        <p className="text-sm font-bold uppercase tracking-widest text-amber-300">Founding 1000 · Birendranagar</p>
        <h1 className="mt-4 text-4xl font-black">Be part of our first 1,000 members.</h1>
        <p lang="ne" className="mt-4 text-xl">सुर्खेतमा किनमेलको नयाँ सुरुवात।</p>
        <p className="mt-4">Free registration. No payment required. Help shape PASALHO before our store opens.</p>
        <a className="mt-6 inline-block rounded-xl bg-amber-300 px-6 py-3 font-bold" style={{color:'#123b29'}} href="https://tally.so/r/larWB6">Join Founding 1000 — FREE</a>
      </div>
      <h2 className="mt-8 text-2xl font-bold">How it works</h2>
      <ol className="mt-4 list-decimal space-y-3 pl-6 text-slate-700">
        <li>Complete the free registration form on Tally.</li>
        <li>PASALHO reviews your application and verifies membership.</li>
        <li>Choose whether to receive optional offers and updates.</li>
      </ol>
      <h2 className="mt-8 text-2xl font-bold">Frequently asked questions</h2>
      <div className="mt-4 space-y-3">
        {[
          ['Does applying confirm membership?', 'No. Applications are verified by PASALHO.'],
          ['Will I receive discounts immediately?', 'The store is not open yet. Specific member benefits will be announced once confirmed.'],
          ['Can I browse without becoming a member?', 'Yes. Registration is completely voluntary.']
        ].map(([question, answer]) => <details key={question} className="rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer font-bold">{question}</summary><p className="mt-3 text-slate-700">{answer}</p></details>)}
      </div>
      <p className="mt-6 text-sm text-slate-600">Your application is processed through Tally. <Link href="/privacy" className="font-bold underline">Read our registration privacy notice.</Link></p>
    </section>
  );
}
