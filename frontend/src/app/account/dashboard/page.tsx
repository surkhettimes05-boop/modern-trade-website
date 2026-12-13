'use client';

import { useCallback, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { resilientFetch } from '@/lib/resilientFetch';

interface Customer {
  id: string;
  phone_masked: string | null;
  preferred_name?: string;
  email?: string;
  language: string;
  verification_status: string;
  enrolled_at?: string;
}

export default function AccountDashboard() {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  const fetchAccountData = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      // Fetch customer profile
      const customerResponse = await resilientFetch('/api/auth/session/validate', {
      });

      if (!customerResponse.ok) {
        router.push('/account');
        return;
      }

      const customerData = await customerResponse.json();
      setCustomer(customerData.customer);
    } catch {
      setError('Failed to load account data');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void fetchAccountData(); }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchAccountData]);

  const handleLogout = async () => {
    try {
      const response = await resilientFetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'x-csrf-token': document.cookie.match(/(?:^|; )customer_csrf=([^;]+)/)?.[1] || '' },
      });
      if (!response.ok) throw new Error('Could not sign out. Please try again.');
      window.dispatchEvent(new Event('pasalho:customer-auth-changed'));
      router.push('/account');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign out.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-600">Loading...</div>
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-lg shadow-md p-8">
          <p className="text-red-600 text-center mb-4">{error || 'Failed to load account'}</p>
          <button
            onClick={fetchAccountData}
            className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-gray-900">Pasalho</h1>
          <button
            onClick={handleLogout}
            className="text-gray-600 hover:text-gray-900"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Customer Info */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Account Information</h2>
          <div className="space-y-3">
            {customer.phone_masked && <div className="flex justify-between">
              <span className="text-gray-600">Verified phone</span>
              <span className="font-medium">{customer.phone_masked}</span>
            </div>}
            {customer.preferred_name && (
              <div className="flex justify-between">
                <span className="text-gray-600">Name</span>
                <span className="font-medium">{customer.preferred_name}</span>
              </div>
            )}
            {customer.email && (
              <div className="flex justify-between">
                <span className="text-gray-600">Email</span>
                <span className="font-medium">{customer.email}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-600">Account verification</span>
              <span className={`font-medium ${
                customer.verification_status === 'VERIFIED' ? 'text-green-600' : 'text-yellow-600'
              }`}>
                {customer.verification_status}
              </span>
            </div>
            {customer.enrolled_at && (
              <div className="flex justify-between">
                <span className="text-gray-600">Account since</span>
                <span className="font-medium">
                  {new Date(customer.enrolled_at).toLocaleDateString()}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Quick Links */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <a href="/account/favorites" className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow">
            <h3 className="font-semibold text-gray-900 mb-2">Saved Products</h3>
            <p className="text-sm text-gray-600">Review products you saved for later</p>
          </a>
          <a
            href="/account/addresses"
            className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow cursor-pointer"
          >
            <h3 className="font-semibold text-gray-900 mb-2">Saved Addresses</h3>
            <p className="text-sm text-gray-600">Manage Home, Work, and mapped delivery locations</p>
          </a>
          <a
            href="/account/consent"
            className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow cursor-pointer"
          >
            <h3 className="font-semibold text-gray-900 mb-2">Consent Preferences</h3>
            <p className="text-sm text-gray-600">Manage your communication and data preferences</p>
          </a>
          <a
            href="/account/support"
            className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow cursor-pointer"
          >
            <h3 className="font-semibold text-gray-900 mb-2">Support</h3>
            <p className="text-sm text-gray-600">Get help with your account or orders</p>
          </a>
        </div>
      </main>
    </div>
  );
}
