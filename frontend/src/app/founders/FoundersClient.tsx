import { FOUNDING_FORM_URL } from '@/lib/founding';

export default function FoundersClient() {
  return (
    <main className="min-h-screen bg-[#f6f8f5] text-gray-950">
      <section className="mx-auto max-w-5xl px-4 py-12 sm:py-20">
        <div className="rounded-3xl bg-[#123d2b] px-6 py-10 text-white sm:px-12">
          <p className="mb-4 text-sm font-bold uppercase tracking-widest text-green-200">Pasalho Opening Community</p>
          <h1 className="text-4xl font-black sm:text-6xl">Join Founding 1,000</h1>
          <p className="mt-5 text-lg text-green-50">Register through our official membership form for opening updates and membership information.</p>
          <a href={FOUNDING_FORM_URL} target="_blank" rel="noopener noreferrer" className="mt-8 inline-block rounded-xl bg-white px-6 py-4 font-bold text-[#123d2b]">Join Founding 1000</a>
          <p className="mt-3 text-sm text-green-100">Opens our official registration form in a new tab.</p>
          <p className="mt-4 text-sm text-green-100">Submitting the form is an application, not confirmation of membership. Already registered? Please do not submit again.</p>
        </div>
      </section>
    </main>
  );
}
