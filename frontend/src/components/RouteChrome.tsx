"use client";

import { usePathname } from "next/navigation";
import { SuggestionProvider } from "./SuggestionDraft";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import SkipLink from "@/components/SkipLink";
import { MobileNav, useShop } from "@/components/CommerceClient";
import WhatsAppOrderShortcut from "@/components/WhatsAppOrderShortcut";

export default function RouteChrome({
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
  const isStaffWorkspace =
    pathname.startsWith("/admin") || pathname.startsWith("/operations");

  if (isStaffWorkspace) return children;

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
