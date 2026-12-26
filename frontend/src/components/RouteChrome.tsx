"use client";

import { usePathname } from "next/navigation";
import { SuggestionProvider } from "./SuggestionDraft";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import SkipLink from "@/components/SkipLink";
import { CommerceProvider, MobileNav, useShop } from "@/components/CommerceClient";
import WhatsAppOrderShortcut from "@/components/WhatsAppOrderShortcut";

import { isStaffManagementRoute } from "@/lib/publicLaunch";

export default function RouteChrome({
  creatorPortalEnabled, children, ...shop
}: React.ComponentProps<typeof CommerceProvider> & { creatorPortalEnabled?: boolean }) {
  const pathname = usePathname();
  if (isStaffManagementRoute(pathname)) return <>{children}</>;
  return <CommerceProvider {...shop}>
    <CustomerChrome browseOnly={shop.browseOnly} creatorPortalEnabled={creatorPortalEnabled}>
      {children}
    </CustomerChrome>
  </CommerceProvider>;
}

function CustomerChrome({
  children,
  browseOnly = false,
  creatorPortalEnabled = false,
}: {
  children: React.ReactNode;
  browseOnly?: boolean;
  webCheckoutEnabled?: boolean;
  creatorPortalEnabled?: boolean;
}) {
  const pathname = usePathname();
  const { webCheckoutEnabled } = useShop();

  return (
    <SuggestionProvider>
      <SkipLink />
      <Header
        browseOnly={browseOnly}
        webCheckoutEnabled={webCheckoutEnabled}
        creatorPortalEnabled={creatorPortalEnabled}
      />
      {browseOnly && pathname !== "/" && <div role="status" className="preview-banner">
        {webCheckoutEnabled
          ? 'PASALHO catalogue preview — website COD checkout is open. Listed prices and stock are confirmed during checkout; the store will review each order.'
          : 'PASALHO catalogue preview — browse products or send a manual request through WhatsApp. Store location and opening details are to be announced. PASALHO must confirm stock, price, delivery, and acceptance.'}
      </div>}
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <Footer
        browseOnly={browseOnly}
        webCheckoutEnabled={webCheckoutEnabled}
        creatorPortalEnabled={creatorPortalEnabled}
      />
      <WhatsAppOrderShortcut />
      <MobileNav />
    </SuggestionProvider>
  );
}
