# Architecture and Product Decisions

Record decisions that materially affect implementation. Do not rewrite past entries; supersede them with a new entry.

## ADR-013 - Founding signup stays closed until privacy approval

- Date: 2026-12-06
- Status: Accepted for the Nepal preview
- Context: The live homepage opens a Founding 1000 invitation linked to a third-party Tally signup, while the published privacy page says no approved privacy policy exists and describes only WhatsApp enquiries. The modal appears on each homepage visit and can solicit personal information before the visitor reads any signup privacy notice.
- Decision: Default the invitation off and require an explicit `NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED=true` build setting to render it. Before enabling, the admin must approve the offer, Tally data handling, and a published privacy notice that accurately covers signup. The existing invitation remains available for a later reviewed launch.
- Consequences: A deployment without that setting has no Founding 1000 modal or signup link. This is a separate decision from website COD checkout; an enabled flag alone is not evidence that policy review occurred.

## ADR-012 - Native COD requires shared release evidence and app identity review

- Date: 2026-12-05
- Status: Accepted for the Nepal COD pilot
- Context: The app COD path could accept orders whenever its two production settings were true, without checking the store, catalogue, delivery, policy, tax, cash, recovery, or security signoffs used by the website.
- Decision: Recheck the shared structural and human release gates on each production app COD request. Substitute a configured real SMS provider and a separately signed app OTP/customer-isolation gate for the website's Google-specific checks. Keep app identity signoff outside the website's nine-gate decision; migration 055 permits this additional key.
- Consequences: Missing or revoked shared evidence, app identity signoff, real OTP configuration, or either app setting rejects native orders with HTTP 503. Revoking app identity does not close the website switch; revoking shared evidence still closes website checkout and the app runtime gate. The evidence records require actual operator review, not fabricated values.

## ADR-011 - Production app orders require the app release flag

- Date: 2026-12-05
- Status: Accepted for the Nepal COD pilot
- Context: The connected Render service lists both `ENABLE_REAL_CUSTOMER_ORDERS` and `ENABLE_REAL_APP_ORDERS`, but the app COD route used only the former. An operator could reasonably expect the app-specific setting to keep native orders closed.
- Decision: Production app COD requires both settings to be exactly `true`. The production SMS configuration check follows the same pair. Nonproduction test behavior remains unchanged.
- Consequences: Either false or missing setting closes app COD with `CUSTOMER_ORDERS_DISABLED`. The connector exposes key names, not values, so this change does not establish the current production setting or approve native orders. App launch still needs its own identity, business, and operations review.

## ADR-010 - App checkout requires bearer authentication

- Date: 2026-12-05
- Status: Accepted for the Nepal COD pilot
- Context: The web and app COD endpoints share customer session validation, but the app endpoint uses a separate production order switch. A website's cookie session could call the app path while the web checkout switch was closed.
- Decision: The app COD endpoint requires a bearer customer session, and the Flutter client sends its securely stored session token as a bearer token for that endpoint. Other native requests retain their existing cookie and CSRF flow. The website endpoint retains cookie and CSRF authentication plus its launch switch.
- Consequences: Browser cookies cannot cross into the app order channel. The separate app production flag still needs its own launch review; this change does not attest that app orders are ready.

## ADR-009 - Delivery zone dates use the Nepal calendar day

- Date: 2026-12-05
- Status: Accepted for the Nepal COD pilot
- Context: Delivery zone effective and expiry fields are SQL `DATE` values, but the quote service compared them to `NOW()`. A zone expired at the start of its listed expiry date; service-area and checkout-readiness queries used the database session's `CURRENT_DATE`, which can differ from Nepal's day.
- Decision: Treat both date endpoints as inclusive calendar days in `Asia/Kathmandu` for quotes, service-area listings, and checkout readiness.
- Consequences: A zone remains serviceable through its stated expiry day in Nepal. Database server timezone no longer changes this boundary. Business owners must still approve the actual wards, fees, and date ranges.

## ADR-008 - Idempotent browser cart handoff after customer sign-in

- Date: 2026-12-03
- Status: Accepted for the Nepal COD pilot
- Context: The guest cart lived only in browser storage, while checkout used a customer-owned server cart. The existing merge route required both carts to be owned by the same customer, so it could not hand off the anonymous cart. Client navigation after Google sign-in also left the root provider's session state stale.
- Decision: A signed-in customer submits a browser cart source UUID and immutable pending snapshot to a CSRF-protected route. The backend transaction validates the canonical store price and stock, combines quantities with the active customer cart, and records the source and payload hash before committing. Retries with the same payload return the existing cart; changed or cross-customer retries fail. The browser keeps pending edits until the server confirms them, then saves subsequent customer cart snapshots by customer and store. COD submission waits until this cart is saved, and order conversion clears the old cart pointer.
- Consequences: A cart with unavailable stock requires review before merge; no unverified item is silently discarded. The website checkout switch remains closed until production data and operational release evidence pass. Legacy anonymous local storage entries receive a new source UUID on hydration.

## ADR-007 - Weekly store hours and catalogue copy are checkout prerequisites

- Date: 2026-12-03
- Status: Accepted for the Nepal COD pilot
- Context: The public store listing has no operating hours and four of five published product records still contain importer test copy. The admin had no route to correct an existing store, while its checkout switch could pass readiness without these fields.
- Decision: Store editors enter an English value for each weekday, using `Closed` for days without service. The checkout switch requires all seven entries for every open published store and non-placeholder English descriptions for all published products. A scoped, audited store update route and editor make the hours and location maintainable. The public store page renders the JSON schedule as text.
- Consequences: These are data presence checks, not evidence that the business details are accurate. The store and catalogue owners must confirm the real values, and legal, inventory, fulfilment, and operational release gates remain separate.

## ADR-001 - Initial operating market

- Date: 2026-08-13
- Status: Superseded by ADR-004; retained as historical context only
- Context: The product-facing storefront, organization configuration, and current customer experience target Pune/India. The repository also contains older Nepal/NPR defaults, Nepal-specific phone normalization, payment providers, tax, maps, seed data, and copy.
- Decision: The initial production market is India, with INR, `en-IN`, `Asia/Kolkata`, GST context, Indian addresses/postal codes, and Indian mobile-number formatting. Nepal is not an MVP launch market.
- Consequences: Phase 01 must remove or isolate Nepal/NPR fallbacks from shared contracts and ensure catalog, checkout, POS, loyalty, tax, address, map, and content flows derive market settings from organization/store configuration. Nepal-specific IRD, fiscal-signature, eSewa, Khalti, Baato/Galli, and Nepal locale behavior remains disabled for this release.
- Alternatives considered: Nepal/NPR, or multi-market support in the first release. Nepal conflicts with the current storefront and organization target; multi-market is deferred until the single-market contract is stable.

## ADR-002 - Initial payment scope

- Date: 2026-08-13
- Status: Accepted; provider market wording superseded by ADR-004
- Context: Electronic providers are incomplete and fail closed in production.
- Decision: Ship COD for customer checkout and cash for POS first. Electronic payment providers are deferred until a Nepal-compatible provider is completed end to end and certified.
- Consequences: Checkout can launch safely before electronic payment integration is certified.
- Alternatives considered: Enabling existing sandbox-like provider behavior in production; rejected as unsafe.

## ADR-003 - MVP scope

- Date: 2026-08-13
- Status: Superseded by ADR-005; retained as historical context only
- Context: Phase 00 requires a narrowly defined first production release.
- Decision: MVP includes public catalog, customer OTP, persistent cart, COD checkout, basic loyalty, staff authentication, POS cash sales, receiving, transfers, shifts, core admin CRUD, and audit logs. Advanced electronic providers, maps, recommendations, segmentation, hardware, Nepal launch, and multi-market support are deferred.
- Consequences: Later phases must implement and verify the included journeys before release; deferred capabilities must remain visibly disabled or labelled as unavailable.
- Alternatives considered: Broad multi-country and multi-provider launch; rejected due to current implementation inconsistency and integration risk.

## ADR-004 - Nepal launch market supersedes ADR-001

- Date: 2026-08-14
- Status: Accepted
- Context: The business is based in Nepal and the launch configuration must match Nepalese customers, stores, tax, address, and payment conventions.
- Decision: Nepal is the active launch market: NPR, `en-NP`, `Asia/Kathmandu`, IRD/VAT context, Nepal mobile numbers and five-digit postal codes. Customer checkout remains COD and POS remains cash-first; eSewa, Khalti, Baato, and Galli stay disabled until each integration is certified.
- Consequences: Migration 016 supersedes legacy India defaults in live organization, store, price, and country configuration data. Historical migrations retain their checksums; fresh and existing environments converge through the new migration.

## ADR-005 - Production pilot scope supersedes ADR-003

- Date: 2026-08-19
- Status: Accepted
- Context: Loyalty, returns, advanced analytics, external tax/fiscal integrations, offline/device modules, electronic providers and related navigation are not certified.
- Decision: The Nepal pilot is limited to the public website, catalog/store selection, customer account/cart/COD checkout/pickup-delivery/order history, staff login, basic cash POS/shifts, inventory, procurement, staff, content/catalog, audit and required operations. All other modules are retained but fail closed behind production feature controls.
- Consequences: Deferred flags cannot be enabled in production without code/certification change. India remains a future registry entry and cannot become the active pilot market.

## ADR-006 - Bounded catalog price expiry restores the prior eligible price

- Date: 2026-11-21
- Status: Accepted
- Context: `product_prices` stores `valid_from`/`valid_to`, while storefront and checkout resolution select the most specific eligible effective price. The product owner confirmed on 2026-11-21 that a bounded price ending should restore the prior eligible price.
- Decision: When a bounded price expires, the resolver selects the prior eligible price for the same store scope; if no store-specific row is eligible, the existing global fallback rules apply. Immediate open-ended edits retain the current replacement behavior. Scheduled and bounded edits leave prior eligible rows available.
- Consequences: Add a regression test proving that an expired bounded row does not hide the prior eligible price. Published products still require a currently effective price. Production continues to reject `ENABLE_MEMBER_PRICING=true`, and the promotion engine remains behind its existing production startup guard.
