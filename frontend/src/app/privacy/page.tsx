import Link from 'next/link';

export default function PrivacyPage() {
  return <main className="shell page mx-auto max-w-3xl">
    <p className="eyebrow">PASALHO POLICIES</p>
    <h1 className="text-4xl font-bold">Privacy at PASALHO</h1>
    <h2 className="mt-6 text-xl font-bold">WhatsApp order requests</h2>
    <p className="mt-2">Review the draft before opening WhatsApp. The link includes your basket, name, number, delivery address and any map or notes you add. WhatsApp handles the link and chat under its own privacy terms. PASALHO receives the message when you send it. Staff use it to review your request, contact you and record accepted orders. Do not include payment credentials.</p>
    <p className="mt-2">Remembering delivery details is optional. Use Forget saved details on the request form to remove them from this browser, or clear site data. Saved details expire after 30 days. A separate draft reference helps identify retries for up to one day. For questions about your chat or store records, <Link className="underline" href="/contact">contact the store</Link>.</p>
    <h2 className="mt-6 text-xl font-bold">Founding 1000 privacy notice</h2>
    <p className="mt-3 text-sm text-slate-600">Effective 8 December 2026 · Pre-launch registration</p>
    <p className="mt-5 text-lg text-slate-700">This notice explains how PASALHO handles information submitted through the Founding 1000 application form. Registration is voluntary and free; submitting an application does not confirm membership until verification.</p>
    <h2 className="mt-8 text-xl font-bold">Information we collect</h2>
    <p className="mt-2 text-slate-700">When you apply, the form asks for your preferred language, name, mobile number, neighbourhood or ward, membership consent, and preference for offers and updates. You may also provide optional feedback about grocery shopping. Please do not include payment details or sensitive personal information.</p>
    <h2 className="mt-8 text-xl font-bold">Why we use it</h2>
    <p className="mt-2 text-slate-700">We use your application to review and verify membership, identify duplicate registrations, contact you about your application and administer the Founding 1000 programme. We use optional shopping feedback to help plan our store. Offers and promotional updates are optional and are sent only if you choose to receive them.</p>
    <h2 className="mt-8 text-xl font-bold">Where your application is processed</h2>
    <p className="mt-2 text-slate-700">The registration form is hosted by Tally. PASALHO is responsible for the information it collects through the form; Tally processes submissions on its behalf and states that form data is stored in Europe. See <a className="font-bold text-emerald-800 underline" href="https://tally.so/help/gdpr" target="_blank" rel="noopener noreferrer">Tally’s data protection information</a>. Joining the optional WhatsApp community is a separate choice and is subject to WhatsApp’s own privacy terms.</p>
    <h2 className="mt-8 text-xl font-bold">Access and retention</h2>
    <p className="mt-2 text-slate-700">PASALHO will restrict access to application information to people who need it for these purposes, protect it against unauthorized access and retain it only as needed for membership administration or applicable legal obligations. We will not use it for unrelated marketing without your permission.</p>
    <h2 className="mt-8 text-xl font-bold">Your choices and requests</h2>
    <p className="mt-2 text-slate-700">You may ask to access or correct your details, withdraw consent for promotional messages, or request removal of your application by contacting PASALHO through our <Link className="font-bold text-emerald-800 underline" href="/contact">contact page</Link>. We may need to verify your identity before acting on a request. You can browse our catalogue without applying for membership.</p>
    <p lang="ne" className="mt-8 rounded-xl bg-[#f6f3eb] p-4 text-slate-700">सदस्यता आवेदनका लागि दिइएको नाम, मोबाइल नम्बर, टोल वा वडा र सहमति PASALHO ले सदस्यता जाँच तथा व्यवस्थापन गर्न प्रयोग गर्छ। अफर र प्रचारसम्बन्धी जानकारी प्राप्त गर्ने विकल्प ऐच्छिक हो। आफ्नो विवरण सच्याउन, हटाउन वा सहमति फिर्ता लिन PASALHO लाई सम्पर्क गर्नुहोस्। आवेदन Tally मार्फत संकलन हुन्छ।</p>
    <p className="mt-6 text-sm text-slate-600">The Founding 1000 notice applies only to registration. Ordering is separate and does not enroll you in the programme.</p>
  </main>;
}
