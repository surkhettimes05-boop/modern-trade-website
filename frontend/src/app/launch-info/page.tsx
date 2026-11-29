import Link from 'next/link';
import { isCreatorPortalEnabled, isMembershipPortalEnabled } from '@/lib/publicLaunch';
import { getWebCheckoutEnabled } from '@/lib/webCheckoutStatus';
import { FOUNDING_FORM_URL } from '@/lib/founding';

export const metadata = {
  title: 'PASALHO catalogue preview',
  description: 'Browse the PASALHO catalogue while customer registration and ordering are prepared.',
};

export default async function LaunchInfo() {
  const webCheckoutEnabled = await getWebCheckoutEnabled();
  const membershipEnabled = isMembershipPortalEnabled();
  const creatorEnabled = isCreatorPortalEnabled();
  return (
    <section className="shell page mx-auto max-w-3xl py-14">
      <span className="inline-flex rounded-full bg-amber-100 px-4 py-2 text-xs font-bold uppercase tracking-widest text-amber-900">
        Public catalogue preview
      </span>
      <h1 className="mt-5 text-4xl font-black tracking-tight text-slate-950">Welcome to PASALHO</h1>
      <p className="mt-5 text-lg leading-8 text-slate-700">
        We are preparing our grocery shopping service in Birendranagar, Surkhet.
        You can browse the published product catalogue now. Store location and opening details will be announced when confirmed. {webCheckoutEnabled
          ? `Website cash-on-delivery checkout is open.${membershipEnabled ? ' Free membership enrollment is available after Google sign-in; member pricing is not active yet.' : ' Membership enrollment is not open yet.'}${creatorEnabled ? ' Approved active creators can sign in to their portal with Google; creator applications are handled by Pasalho.' : ' The creator portal is not open yet.'}`
          : 'Online checkout is not open. You can prepare a manual WhatsApp request from the cart; the store must confirm it before it becomes an order.'}
      </p>
      <p className="mt-4 font-semibold text-emerald-900">{webCheckoutEnabled
        ? 'Website orders use cash on delivery. The store reviews each order; payments by card or wallet are not active.'
        : 'No online checkout or payments are active. A WhatsApp message is only a request until the store confirms stock, price, delivery, and acceptance.'}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link className="rounded-lg bg-emerald-900 px-6 py-3 font-bold text-white" href="/shop">Browse products</Link>
        <a className="rounded-lg border border-emerald-800 px-6 py-3 font-bold text-emerald-900" href={FOUNDING_FORM_URL} target="_blank" rel="noopener noreferrer">Join Founding 1000</a>
        {(webCheckoutEnabled || membershipEnabled) && <Link className="rounded-lg border border-emerald-800 px-6 py-3 font-bold text-emerald-900" href="/account">Continue with Google</Link>}
        {membershipEnabled && <Link className="rounded-lg border border-emerald-800 px-6 py-3 font-bold text-emerald-900" href="/membership">Membership</Link>}
        {creatorEnabled && <Link className="rounded-lg border border-emerald-800 px-6 py-3 font-bold text-emerald-900" href="/creator">Creator portal</Link>}
      </div>
    </section>
  );
}
