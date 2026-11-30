'use client';

import Link from 'next/link';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useStaffSession } from '@/components/StaffSessionProvider';
import { MARKET } from '@/lib/market';
import { resilientFetch } from '@/lib/resilientFetch';
import { apiErrorMessage } from '@/lib/apiErrorMessage';
import { creatorReferralUrl } from '@/lib/creatorReferralUrl';
import { CreatorAnalyticsDashboard } from '@/components/admin/CreatorAnalyticsDashboard';
import { CreatorManualPayouts } from '@/components/admin/CreatorManualPayouts';
import { CreatorGoogleAccessPanel } from '@/components/admin/CreatorGoogleAccessPanel';

type RecordValue = Record<string, unknown>;
type Resource = { title: string; endpoint?: string; capability?: string; fields?: string[]; unavailable?: string };

const resources: Record<string, Resource> = {
  dashboard: { title: 'Dashboard', endpoint: '/api/admin/dashboard', capability: 'dashboard.read' },
  'catalog/products': { title: 'Products', endpoint: '/api/admin/products', capability: 'catalog.read', fields: ['sku', 'name_en', 'description_en'] },
  'catalog/categories': { title: 'Categories', endpoint: '/api/public/categories', capability: 'catalog.read', unavailable: 'Category management is read-only until the category CRUD API is enabled.' },
  'content/pages': { title: 'Content Pages', endpoint: '/api/admin/pages', capability: 'content.read', fields: ['slug', 'title_en', 'content_en'] },
  'commerce/orders': { title: 'Orders', endpoint: '/api/web-orders', capability: 'orders.read' },
  customers: { title: 'Customers', endpoint: '/api/customers', capability: 'customers.read' },
  stores: { title: 'Stores', endpoint: '/api/admin/stores', capability: 'stores.read', fields: ['name_en', 'address_en', 'phone', 'email'] },
  inventory: { title: 'Inventory', endpoint: '/api/batches', capability: 'inventory.read' },
  'procurement/suppliers': { title: 'Suppliers', endpoint: '/api/suppliers', capability: 'procurement.read' },
  'procurement/purchase-orders': { title: 'Purchase Orders', endpoint: '/api/purchase-orders', capability: 'procurement.read' },
  'procurement/receiving': { title: 'Receiving', endpoint: '/api/receiving', capability: 'procurement.read' },
  'organization/staff': { title: 'Staff', endpoint: '/api/staff', capability: 'staff.read' },
  'organization/roles': { title: 'Roles', endpoint: '/api/roles', capability: 'roles.manage', unavailable: 'Role management is currently read-only through the capability seed.' },
  audit: { title: 'Audit', endpoint: '/api/audit-reports', capability: 'audit.read' },
  'marketing/creators': { title: 'Creator Programme', endpoint: '/api/creators', capability: 'system.manage', fields: ['display_name', 'contact_phone', 'contact_email'] },
  settings: { title: 'Settings', endpoint: '/api/operations-auth/session', capability: 'settings.manage' },
};

function label(value: string) { return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()); }

export function AdminWorkbench() {
  const pathname = usePathname();
  const { session, hasCapability } = useStaffSession();
  const key = pathname.replace(/^\/admin\/?/, '').replace(/\/$/, '') || 'dashboard';
  const resource = resources[key] || { title: 'Admin workspace', unavailable: 'This admin destination is not configured yet.' };
  const [records, setRecords] = useState<RecordValue[]>([]);
  const [dashboard, setDashboard] = useState<RecordValue | null>(null);
  const [loading, setLoading] = useState(Boolean(resource.endpoint));
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [creatorRevision, setCreatorRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const creatorNeedsMfa = key === 'marketing/creators' && (!session?.mfa?.enabled || !session.mfa.verified);

  const load = useCallback(async () => {
    if (creatorNeedsMfa) { setLoading(false); return; }
    if (!resource.endpoint) { setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const response = await resilientFetch(resource.endpoint, { credentials: 'include', cache: 'no-store' });
      const body = await response.json() as RecordValue | RecordValue[];
      if (!response.ok) throw new Error(apiErrorMessage(body, 'Unable to load data'));
      if (key === 'dashboard') setDashboard(body as RecordValue);
      else {
        const rows = Array.isArray(body) ? body : Array.isArray((body as RecordValue).items) ? (body as RecordValue).items as RecordValue[] : [body];
        setRecords(key === 'marketing/creators' ? rows.map((row) => ({
          ...row,
          referral_url: typeof row.referral_slug === 'string' ? creatorReferralUrl(row.referral_slug) : row.referral_url,
        })) : rows);
      }
    } catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Unable to load data'); }
    finally { setLoading(false); }
  }, [creatorNeedsMfa, key, resource.endpoint]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const filtered = useMemo(() => records.filter((record) => JSON.stringify(record).toLowerCase().includes(search.toLowerCase())), [records, search]);
  const canWrite = Boolean(resource.fields?.length && resource.capability && hasCapability(resource.capability.replace('.read', '.write')));

  async function createRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resource.endpoint || !resource.fields) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = Object.fromEntries(resource.fields.map((field) => [field, String(form.get(field) || '')]));
    const csrf = decodeURIComponent(document.cookie.split('; ').find((entry) => entry.startsWith('csrf_token='))?.split('=').slice(1).join('=') || '');
    setCreating(true);
    setError('');
    setNotice('');
    try {
      const response = await resilientFetch(resource.endpoint, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(payload) });
      const body = await response.json() as RecordValue;
      if (!response.ok) throw new Error(apiErrorMessage(body, 'Create failed'));
      setNotice(key === 'marketing/creators' ? 'Creator added. Share the creator sign-in link below with them.' : `${resource.title.slice(0, -1)} created successfully.`);
      formElement.reset();
      await load();
      if (key === 'marketing/creators') setCreatorRevision((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Create failed');
    } finally {
      setCreating(false);
    }
  }

  if (resource.capability && !hasCapability(resource.capability)) return <div className="rounded-xl border border-red-200 bg-red-50 p-8"><h1 className="text-xl font-semibold text-red-900">Forbidden</h1><p className="mt-2 text-sm text-red-700">Your role does not include {resource.capability}.</p><Link className="mt-4 inline-block text-sm font-semibold text-red-900 underline" href="/admin/dashboard">Return to dashboard</Link></div>;

  if (creatorNeedsMfa) return <section className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
    <h1 className="text-2xl font-bold">Creator Programme</h1>
    <p className="mt-3 text-sm">Your admin account needs authenticator verification before you can invite creators.</p>
    <Link className="mt-4 inline-block rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white" href={session?.mfa?.enabled ? '/staff-login?next=%2Fadmin%2Fmarketing%2Fcreators' : '/admin/settings'}>{session?.mfa?.enabled ? 'Sign in again with an authenticator code' : 'Set up authenticator in Settings'}</Link>
  </section>;

  return <section className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-medium text-blue-600">Pasalho ADMIN</p><h1 className="mt-1 text-3xl font-bold text-gray-950">{resource.title}</h1><p className="mt-2 text-sm text-gray-600">{session?.organization?.name || `${MARKET.countryName} organization`} · {session?.organization?.currencyCode || MARKET.currencyCode} · {session?.organization?.locale || MARKET.locale}</p></div><Link href="/admin/dashboard" className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold hover:bg-gray-50">Dashboard</Link></div>
    {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    {key === 'marketing/creators' && <>
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">
        <h2 className="font-bold">Invite a creator</h2>
        <p className="mt-2">Create their profile below using the exact email on their Google account. Then share the <Link className="font-bold underline" href="/creator" target="_blank" rel="noopener noreferrer">creator sign-in page</Link> with them. They sign in with Google to open their dashboard. No invitation email is sent automatically.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {canWrite && <form onSubmit={createRecord} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-4 md:items-end">
        <label className="text-xs font-semibold text-slate-600">Creator name<input name="display_name" required minLength={2} maxLength={120} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-slate-600">Google account email<input name="contact_email" type="email" required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
        <label className="text-xs font-semibold text-slate-600">Contact phone (optional)<input name="contact_phone" type="tel" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
        <button type="submit" disabled={creating} className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{creating ? 'Adding…' : 'Add creator'}</button>
      </form>}
      <CreatorGoogleAccessPanel key={creatorRevision} />
      <CreatorAnalyticsDashboard />
      <CreatorManualPayouts />
    </>}
    {resource.unavailable && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{resource.unavailable}</div>}
    {key === 'dashboard' && Boolean(dashboard?.metrics) && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(dashboard?.metrics as RecordValue).map(([metric, value]) => <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm" key={metric}><p className="text-sm text-gray-500">{label(metric)}</p><p className="mt-2 text-3xl font-bold text-gray-950">{String(value)}</p></div>)}</div>}
    {resource.endpoint && key !== 'dashboard' && <div className="rounded-xl border border-gray-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4"><input aria-label="Search records" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${resource.title.toLowerCase()}…`} className="w-full max-w-sm rounded-lg border border-gray-300 px-3 py-2 text-sm" /><span className="text-sm text-gray-500">{filtered.length} records</span></div>{canWrite && key !== 'marketing/creators' && <form onSubmit={createRecord} className="grid gap-3 border-b border-gray-200 bg-gray-50 p-4 md:grid-cols-4">{resource.fields?.map((field) => <label className="text-xs font-semibold text-gray-600" key={field}>{label(field)}<input name={field} required={!['description_en', 'email', 'contact_phone'].includes(field) && (field !== 'contact_email' || key === 'marketing/creators')} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal" /></label>)}<button className="self-end rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Create</button></form>}{loading ? <p className="p-8 text-sm text-gray-500">Loading…</p> : error ? <p role="alert" className="p-8 text-sm text-red-700">{error}</p> : filtered.length === 0 ? <p className="p-8 text-sm text-gray-500">No records found.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr><th className="px-4 py-3">Record</th><th className="px-4 py-3">Details</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{filtered.slice(0, 100).map((record, index) => <tr className="border-t border-gray-100" key={String(record.id || record.sku || index)}><td className="px-4 py-3 font-medium text-gray-900">{String(record.display_name || record.creator_code || record.name_en || record.name || record.title_en || record.slug || record.supplier_name || record.username || record.id || `Record ${index + 1}`)}</td><td className="max-w-xl px-4 py-3 text-gray-600"><span>{Object.entries(record).filter(([field]) => !['id', 'name_en', 'name', 'display_name', 'title_en', 'slug', 'supplier_name', 'username', 'referral_url', 'referral_path'].includes(field)).slice(0, 3).map(([field, value]) => `${label(field)}: ${String(value ?? '—')}`).join(' · ')}</span>{typeof record.rank === 'number' && <span className="ml-2 inline-block rounded bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">#{record.rank} · {String(record.creator_level)}</span>}{typeof record.referral_url === 'string' && <div className="mt-2 flex flex-wrap items-center gap-3"><img className="h-24 w-24 rounded-md border border-gray-200 bg-white p-1" src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(record.referral_url)}`} alt={`QR code for ${String(record.display_name || record.creator_code)}`} loading="lazy" /><div className="flex flex-col gap-1"><a className="font-semibold text-blue-700 underline" href={record.referral_url} target="_blank" rel="noreferrer">Open referral link</a><button type="button" className="text-left text-xs font-semibold text-gray-700 underline" onClick={() => void navigator.clipboard.writeText(String(record.referral_url))}>Copy referral link</button></div></div>}</td><td className="px-4 py-3"><span className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-700">{String(record.status || record.approval_status || 'Active')}</span></td></tr>)}</tbody></table></div>}</div>}
  </section>;
}
