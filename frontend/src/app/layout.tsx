import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { CommerceProvider } from "@/components/CommerceClient";
import JsonLd from "@/components/JsonLd";
import { getCatalog } from "@/lib/serverCatalog";
import { absoluteUrl, SITE } from "@/lib/seo";
import WebVitals from "@/components/WebVitals";
import RouteChrome from "@/components/RouteChrome";
import {
  isBrowseOnly,
  isCreatorPortalEnabled,
  isMembershipPortalEnabled,
} from "@/lib/publicLaunch";
import { getWebCheckoutEnabled } from "@/lib/webCheckoutStatus";

const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  display: "swap",
  variable: "--font-inter",
  weight: "100 900",
});

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    default: "Pasalho | Groceries in Birendranagar, Surkhet",
    template: "%s | Pasalho",
  },
  description: SITE.description,
  metadataBase: new URL(SITE.url),
  alternates: { canonical: absoluteUrl("/") },
  openGraph: {
    title: "Pasalho | Groceries in Birendranagar, Surkhet",
    description: SITE.description,
    url: absoluteUrl("/"),
    siteName: SITE.name,
    locale: SITE.locale,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Pasalho | Groceries in Birendranagar, Surkhet",
    description: SITE.description,
  },
  robots: { index: true, follow: true },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { products, categories, stores, offers, campaigns } = await getCatalog();
  const browseOnly = isBrowseOnly();
  const webCheckoutEnabled = await getWebCheckoutEnabled();
  const membershipPortalEnabled = isMembershipPortalEnabled();
  const creatorPortalEnabled = isCreatorPortalEnabled();
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE.url}/#organization`,
    name: SITE.name,
    legalName: SITE.legalName,
    url: SITE.url,
    areaServed: {
      "@type": "City",
      name: "Birendranagar",
      containedInPlace: {
        "@type": "AdministrativeArea",
        name: "Surkhet, Karnali Province, Nepal",
      },
    },
  };
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE.url}/#website`,
    url: SITE.url,
    name: SITE.name,
    publisher: { "@id": `${SITE.url}/#organization` },
    inLanguage: SITE.language,
  };
  return (
    <html lang="en-NP" className="antialiased">
      <body className={`${inter.variable} min-h-screen flex flex-col`}>
        <JsonLd data={[organization, website]} />
        <WebVitals />
        <CommerceProvider
          browseOnly={browseOnly}
          webCheckoutEnabled={webCheckoutEnabled}
          initialProducts={products}
          initialCategories={categories}
          initialStores={stores}
          initialOffers={offers}
          initialCampaigns={campaigns}
        >
          <RouteChrome
            browseOnly={browseOnly}
            webCheckoutEnabled={webCheckoutEnabled}
            membershipPortalEnabled={membershipPortalEnabled}
            creatorPortalEnabled={creatorPortalEnabled}
          >
            {children}
          </RouteChrome>
        </CommerceProvider>
      </body>
    </html>
  );
}
