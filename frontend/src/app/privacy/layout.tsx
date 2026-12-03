import { buildMetadata } from '@/lib/seo';
export const metadata = buildMetadata({ title: 'Privacy policy status', description: 'PASALHO is finalizing its privacy policy. Contact the team with questions about information you shared.', path: '/privacy', noIndex: true });
export default function PrivacyLayout({ children }: { children: React.ReactNode }) { return children; }
