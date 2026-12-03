import { buildMetadata } from '@/lib/seo';
export const metadata = buildMetadata({ title: 'Terms status', description: 'PASALHO purchase and website terms are being finalized. Contact the team for current conditions.', path: '/terms', noIndex: true });
export default function TermsLayout({ children }: { children: React.ReactNode }) { return children; }
