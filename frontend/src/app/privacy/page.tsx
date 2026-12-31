import Link from 'next/link';

export default function PrivacyPage() {
  return <main className="shell page mx-auto max-w-3xl">
    <p className="eyebrow">PASALHO POLICIES</p>
    <h1 className="text-4xl font-bold">Founding 1000 privacy notice</h1>
    <p className="mt-3 text-sm text-slate-600">Effective 8 December 2026 · Pre-launch registration</p>
    <p className="mt-5 text-lg text-slate-700">This notice explains how PASALHO handles information submitted through the Founding 1000 application form. Registration is voluntary and free; submitting an application does not confirm membership until verification.</p>
    <h2 className="mt-8 text-xl font-bold">Information we collect</h2>
    <p className="mt-2 text-slate-700">We collect your account identifier, name, ward and registration time. We process your mobile number to create a protected matching value. When you use a creator link, we may also record the referral visit and creator.</p>
    <h2 className="mt-8 text-xl font-bold">Why we use it</h2>
    <p className="mt-2 text-slate-700">We use these details to prevent duplicates, verify your membership and link purchases to the original referral. A creator can earn 1% on eligible purchases for 12 months. This does not increase your price.</p>
    <h2 className="mt-8 text-xl font-bold">Where your application is processed</h2>
    <p className="mt-2 text-slate-700">PASALHO processes signed-in registrations through its website. If you applied previously through Tally, please contact the store before registering again. Show your private pass only to authorized store staff.</p>
    <h2 className="mt-8 text-xl font-bold">Access and retention</h2>
    <p className="mt-2 text-slate-700">PASALHO will restrict access to application information to people who need it for these purposes, protect it against unauthorized access and retain it only as needed for membership administration or applicable legal obligations. We will not use it for unrelated marketing without your permission.</p>
    <h2 className="mt-8 text-xl font-bold">Your choices and requests</h2>
    <p className="mt-2 text-slate-700">You may ask to access or correct your details, withdraw consent for promotional messages, or request removal of your application by contacting PASALHO through our <Link className="font-bold text-emerald-800 underline" href="/contact">contact page</Link>. We may need to verify your identity before acting on a request. You can browse our catalogue without applying for membership.</p>
    <p lang="ne" className="mt-8 rounded-xl bg-[#f6f3eb] p-4 text-slate-700">सदस्यता दर्ता र पहिचानका लागि हामी नाम, मोबाइल नम्बर र वडा प्रयोग गर्छौं। क्रिएटरको लिङ्कबाट दर्ता गर्दा क्रिएटरले १२ महिनासम्म योग्य खरिदमा १% कमिसन पाउन सक्छन्। आफ्नो पास सुरक्षित राख्नुहोस्।</p>
    <p className="mt-6 text-sm text-slate-600">This notice covers the pre-launch Founding 1000 application only. Additional privacy information will be published before other customer account or ordering services are launched.</p>
  </main>;
}
