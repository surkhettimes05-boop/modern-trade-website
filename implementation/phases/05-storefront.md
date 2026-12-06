# Phase 05 — Storefront Unification

## Objective

Make all customer-facing commerce use one authoritative backend catalog and persistent cart.

## Work packages

- [x] Remove the hard-coded runtime catalog as an authority.
- [x] Connect homepage, shop, search, categories, details, offers, and recommendations to backend data.
- [x] Implement store selection and persisted location state.
- [x] Show store hours, services, stock, pickup, and delivery eligibility where backend data exists.
- [x] Connect search, filters, and sorting to the loaded backend catalog.
- [x] Implement persistent anonymous browser cart storage and backend cart pricing boundary.
- [x] Merge the anonymous browser cart into the customer cart after login with an idempotent source ID; load and save the authenticated cart by customer and store.
- [x] Revalidate price and stock on cart mutations server-side.
- [x] Connect save-for-later controls to customer-owned favorite product APIs, with a saved-products account page and unavailable-item removal.
- [x] Replace placeholder store listing/map controls with backend store details and directions links.

## Acceptance gate

- [x] Product identity, price, image, and availability are sourced from the backend storefront catalog.
- [x] Cart survives refresh; sign-in merge preserves existing customer items, and a repeated merge cannot add the guest items twice.
- [x] Search, category filters, and sorting operate on backend-loaded data.
- [x] Store selection, directions, and account-owned saved products are wired; checkout remains bounded by the release gate.

Phase boundary: storefront catalog, store selection, product availability/pricing, backend-price-validated cart mutations, customer-facing route data, login cart merge, and saved-product persistence are unified. Broader browser/E2E validation remains release-gate follow-up work.
