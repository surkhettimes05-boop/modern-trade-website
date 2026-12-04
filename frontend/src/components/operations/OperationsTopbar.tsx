'use client';

import { LogOut, Store } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useStaffSession } from '@/components/StaffSessionProvider';
import { resilientFetch } from '@/lib/resilientFetch';

export function OperationsTopbar() {
  const router = useRouter();
  const { session, hasCapability } = useStaffSession();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const store = session?.storeAssignment;
  const name = session?.user?.name || 'Staff member';
  const initials = name.split(' ').map((part) => part[0]).join('').slice(0, 2);

  async function logout() {
    const csrf = document.cookie
      .split('; ')
      .find((entry) => entry.startsWith('csrf_token='))
      ?.split('=')[1];
    setLoggingOut(true);
    try {
      await resilientFetch('/api/operations-auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'x-csrf-token': csrf || '' },
      });
    } finally {
      router.replace('/staff-login');
      router.refresh();
    }
  }

  return (
    <header className="border-b border-gray-200 bg-white px-4 py-4 sm:px-6 print:hidden">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2">
          <Store className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-medium text-emerald-950">{store?.name || 'Assigned Nepal store'}</p>
            <p className="text-xs text-emerald-700">{store?.code || 'Store assignment required'}</p>
          </div>
        </div>

        <div className="relative flex items-center gap-1">
          <button
            type="button"
            aria-label="Open staff account menu"
            aria-expanded={accountMenuOpen}
            onClick={() => setAccountMenuOpen((open) => !open)}
            className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-gray-100"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-green-100 text-sm font-medium text-green-700">
              {initials}
            </span>
            <span className="hidden text-left sm:block">
              <span className="block text-sm font-medium text-gray-900">{name}</span>
              <span className="block text-xs text-gray-500">{session?.role?.name || session?.role?.key}</span>
            </span>
          </button>

          <button
            type="button"
            aria-label="Logout"
            disabled={loggingOut}
            onClick={() => void logout()}
            className="rounded-lg p-2 text-red-600 transition-colors hover:bg-red-50 disabled:text-gray-400 sm:hidden"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </button>

          {accountMenuOpen ? (
            <div className="absolute right-0 z-50 mt-2 w-52 rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
              <div className="border-b border-gray-200 px-4 py-2">
                <p className="text-sm font-medium text-gray-900">{name}</p>
                <p className="text-xs text-gray-500">{session?.user?.username}</p>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void logout()}
                className="hidden w-full items-center gap-2 px-4 py-2 text-left text-sm text-red-600 hover:bg-gray-100 disabled:text-gray-400 sm:flex"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {loggingOut ? 'Logging out…' : 'Logout'}
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <nav aria-label="Store operations" className="mt-3 flex flex-wrap gap-2 md:hidden">
        {hasCapability('dashboard.read') && <Link href="/operations/dashboard" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-950">Dashboard</Link>}
        {hasCapability('orders.read') && <Link href="/operations/orders" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-950">Orders</Link>}
        {hasCapability('pos.execute') && <Link href="/operations/pos" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-950">Cash desk</Link>}
        {hasCapability('shifts.manage') && <Link href="/operations/shifts" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-950">Shifts</Link>}
      </nav>
    </header>
  );
}
