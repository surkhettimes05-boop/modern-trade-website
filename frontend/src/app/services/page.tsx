import Link from 'next/link';
import { isBrowseOnly } from '@/lib/publicLaunch';
import { getWebCheckoutEnabled } from '@/lib/webCheckoutStatus';

export default async function ServicesPage() {
  const webCheckoutEnabled = await getWebCheckoutEnabled();
  if (isBrowseOnly()) return <div className="shell page max-w-3xl">
    <p className="eyebrow">PASALHO SERVICES</p>
    <h1 className="text-4xl font-bold">Preparing to open in Birendranagar</h1>
    <p className="mt-4 text-lg text-slate-700">Store location, operating hours, pickup, and delivery areas have not been confirmed. {webCheckoutEnabled ? 'Website cash-on-delivery checkout is open for eligible orders. Card and wallet payments are not active.' : 'Website checkout and online payments are not open.'}</p>
    <p className="mt-4 text-slate-700">{webCheckoutEnabled ? 'Browse our published catalogue and sign in to review the current price, stock, and delivery or pickup options before placing an order.' : 'Browse our published catalogue and prepare a manual WhatsApp request. PASALHO will confirm stock, final price, fulfilment, and acceptance.'}</p>
    <div className="mt-7 flex flex-wrap gap-3"><Link className="primary-btn" href="/shop">Browse products</Link>{webCheckoutEnabled && <Link className="secondary-btn" href="/account">Sign in</Link>}<Link className="secondary-btn" href="/contact">Contact PASALHO</Link></div>
  </div>;
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">Pasalho shopping in Birendranagar</h1>
        <p className="text-xl text-gray-600 mb-8">
          Shopping, pickup and delivery options for Birendranagar, Surkhet
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Grocery Shopping</h3>
            <p className="text-gray-600">
              Fresh produce, dairy, bakery items, and daily essentials
            </p>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Household Items</h3>
            <p className="text-gray-600">
              Cleaning supplies, kitchenware, and home essentials
            </p>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Store-specific hours</h3>
            <p className="text-gray-600">
              Check current opening hours for a published Pasalho store in Birendranagar.
            </p>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Birendranagar pilot payments</h3>
            <p className="text-gray-600">
              Pay cash on delivery or cash at store pickup for eligible orders in the pilot area.
            </p>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Quick Checkout</h3>
            <p className="text-gray-600">
              Fast and efficient checkout process
            </p>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">Customer Support</h3>
            <p className="text-gray-600">
              Friendly staff ready to assist you
            </p>
          </div>
        </div>

        <div className="mt-12 p-6 bg-emerald-50 border border-emerald-200 rounded-lg">
          <h2 className="text-lg font-semibold text-emerald-900 mb-2">Serving Birendranagar, Surkhet</h2>
          <p className="text-emerald-800">Delivery eligibility, pickup timing, opening hours and stock are shown using the selected store whenever current information is available.</p>
        </div>
      </div>
    </div>
  );
}
