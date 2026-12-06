# Implementation Status

## Current engineering slice — 2026-12-06 founding signup privacy gate

A live homepage capture showed an automatic Founding 1000 modal linking to Tally, while the public privacy page says no approved privacy policy exists and mentions only WhatsApp enquiries. The invitation now defaults off and requires an explicit build setting before it appears. The approved offer and signup data notice must be supplied by the admin before enabling it. Frontend typecheck and changed-file lint passed locally; the reviewed change has not been deployed to the public site.

## Current engineering slice — 2026-12-05 native COD release evidence

The two app-order settings alone could permit native COD while the website's store, catalogue, delivery, policy, tax, cash, recovery, and security signoffs were missing. Production app COD now rechecks those shared structural and human gates, a configured real SMS provider, and a separate app OTP/customer-isolation signoff. The admin checkout panel shows native readiness and records or revokes the app-specific signoff. Migration 055 extends the approval key constraint without adding the app gate to the website's nine signoffs. Focused tests, typechecks, and changed-file lint passed locally; actual approvals and production migration evidence are still absent.

## Current engineering slice — 2026-12-05 explicit app order flag

The connected Render service lists `ENABLE_REAL_APP_ORDERS`, but the app COD route did not read it. Production native COD now requires both `ENABLE_REAL_CUSTOMER_ORDERS=true` and `ENABLE_REAL_APP_ORDERS=true`; either missing or false value closes the route. The SMS startup validation uses the same two-switch condition. Focused route and configuration tests, backend typecheck, and changed-file lint passed locally. Render exposes only variable names, so actual values and app launch approval remain unverified. Website checkout continues to use its separate admin gate.

## Current engineering slice — 2026-12-05 app checkout channel authentication

The app COD endpoint used the same cookie-or-bearer customer session middleware as the website but had a separate production order switch. It now requires a bearer session before accepting an app checkout request, so a website cookie cannot use the app path to bypass the closed web switch. The Flutter client sends its securely stored session as a bearer token for this endpoint while keeping cookie and CSRF headers for its other mutations. Backend and Flutter tests cover both sides of the channel boundary. Production app ordering still requires its own external release review.

## Current engineering slice — 2026-12-05 Nepal delivery-zone calendar dates

Delivery quotes formerly compared SQL `DATE` boundaries to `NOW()`, so a zone could expire at the start of its expiry day. Service-area listings and checkout readiness used the database session's `CURRENT_DATE`, which can differ from Nepal's date. All three now use an inclusive `Asia/Kathmandu` calendar date. A PostgreSQL regression puts the session in a different timezone and verifies the expiry day remains active while a future zone stays excluded. Focused tests, typecheck, and lint pass; full CI and real approved delivery coverage remain open.

## Current engineering slice — 2026-12-05 store creation scope

The admin store-creation route accepted a `stores.manage` request from a store-scoped actor and inserted an unassigned store. It now requires global scope or organization scope with an authenticated organization ID. Organization-scoped creation keeps the new store in that organization. The failing regression reproduced both unauthorized cases before the fix; the new scope test and adjacent store/catalog tests pass after it. This is route-level evidence; the full release authorization matrix and production operator records remain open.

## Current engineering slice — 2026-12-05 legacy product 404 document

The live public site's unknown legacy product URL returns HTTP 404 with a framework `<html id="__next_error__">` shell and no language attribute. The legacy `/products/[id]` page now uses a route handler: authoritative IDs retain a permanent 308 redirect to the canonical product slug, opening-product fallback IDs use a temporary 307 redirect only while the catalogue is unavailable, and missing IDs receive a small branded HTTP 404 HTML document with `lang="en-NP"`, noindex, a heading, and browse/home links. The seeded SEO journey now checks the missing legacy document. Next.js production build, frontend typecheck, and changed-file lint passed locally. Direct requests to the protected Vercel preview at commit `24bba8e` confirmed HTTP 404, `lang="en-NP"`, noindex, and the page content for an unknown legacy ID; a known opening ID reached the canonical product route through the fallback redirect. This does not fix the separate canonical `/product/[slug]` `notFound()` shell issue.

## Current engineering slice — 2026-12-05 migration verification and backup preflight

The one-shot production migration job now requires an explicitly configured absolute backup directory, rejects an empty archive, and checks that `pg_restore --list` can read it before applying SQL. A new read-only `npm run verify:migrations` command compares the production ledger's complete ID/checksum set with the exact SQL files shipped in the backend image and fails on missing, changed, or unexpected entries. The runner and verifier share the same manifest loader. A disposable migrated PostgreSQL test verified all 57 current checksums through migration 054; focused safety and comparison tests, typecheck, and lint passed. This does not prove the production database's state, backup durability, or a successful restore. Checkout remains closed.

## Current engineering slice — 2026-12-05 web runtime credential boundary

The connected Render web service lists migration, backup, and bootstrap credential variable names; their values are unavailable through the connector. The backend Docker image previously allowed `RUN_DEPLOY_MIGRATIONS_ON_START=true` to run a backup and migration inside the web container, whose default backup directory may be ephemeral. The image now starts the API directly. Production configuration rejects that switch and nonempty migration, backup, or bootstrap credentials in the web process; a separate one-shot job retains the migration and backup commands. Focused environment tests passed. Before a reviewed backend deploy, the operator must identify the StoreSync database, run and verify the migration job with a durable backup, then remove those variables from the Render web service. No production configuration was changed and checkout remains closed.

## Current engineering slice — 2026-12-05 readiness diagnostics

The failed Render rollout's new instance answered readiness 503 repeatedly, while its old instance remained healthy; the existing request logs expose only the status code. The readiness handler now reports database connection, migration-ledger query, unapplied migration, and Redis failure as distinct check states. It writes a structured warning containing only those check states and the required migration ID, rate-limited to one per state per minute, and resets the warning after recovery. Focused route tests cover each failure and recovery. This change cannot retroactively identify the prior deploy's exact 503 cause; production database access, migration state, and a successful new deploy are still required.

## Current engineering slice — 2026-12-05 protected preview verification

The stacked browser PR's Vercel preview at commit `39e90e9` passed its quality, Flutter, and two preview checks. Direct requests to that protected deployment confirmed the closed `/offers` page is `noindex` and absent from its sitemap, and `/services` and `/editorial-policy` are linked from the rendered homepage and offers page. An unknown legacy ID returns HTTP 404; the actual withdrawn opening ID cannot be certified there because the unavailable backend triggers the intentional fallback redirect. The preview's 404 HTML still starts with `<html id="__next_error__">` and lacks `lang`; the same accessibility defect exists on the public deployment. Next.js tracks this page-thrown `notFound()` server-rendering problem in [vercel/next.js#62228](https://github.com/vercel/next.js/issues/62228).

Both Vercel projects connected to this PR have backend URL variables scoped to production only (`API_URL` on both; `backend_URL` on one). The inspected protected preview sitemap contains no category or product URLs, so the previews cannot certify the published catalogue, product detail, or legacy redirect journeys. A nonproduction API with representative approved data is required before those browser gates can run against a deploy preview. Do not point a mutation-capable preview at production solely to make tests pass.

## Current engineering slice — 2026-12-05 catalogue SEO and browser checks

The current public site was scanned with Playwright and axe on 12 routes at desktop and mobile widths: 22 of 24 checks passed. The two failures visited a withdrawn hard-coded product slug; its 404 document lacked an HTML language attribute. A published product discovered from the live sitemap passed both scans. The existing SEO suite also contained withdrawn category and product fixtures. The stacked browser changes now select published catalogue URLs, assert real 200 responses before accessibility checks, stop legacy product IDs redirecting to withdrawn products while the authoritative catalogue is available, link services and editorial policy in preview navigation, and keep unopened offers out of the browse-only sitemap and search index. The public deployment still needs the reviewed changes and a fresh browser scan. Closed `/account` and `/checkout` routes correctly return 307 to `/launch-info`; the browser test now checks the redirect before checking metadata on directly served private pages. The 404 document language issue remains a release accessibility finding.

## Current engineering slice — 2026-12-05 expired stock safety

The public catalogue, customer cart validation, reservations, checkout readiness, POS catalogue and cash issue, COD delivery allocation, and member pricing cost inputs now exclude batches whose expiry date is before the current day in Kathmandu. An explicit store availability flag cannot make an item with zero sellable stock appear available. Store transfer dispatch also excludes expired stock from its unreserved quantity check. Automated PostgreSQL journeys cover public and cart availability, cash POS issue and rejection, and transfer reservations. This does not replace a physical stock count or a signed store policy for products whose expiry date is missing or falls on the current day.

## Current engineering slice — 2026-12-05 live checkout readiness

The effective website checkout status now rechecks the current store, hours, published product descriptions and NPR prices, at least one sellable item, delivery area, Google configuration, and launch signoffs whenever the admin switch is open. A subsequent loss of hours, all sellable stock, or delivery coverage makes the public status false and rejects new web orders. One sold-out SKU does not close the store; that SKU remains unavailable individually. The closed preview retains the short-circuit path. This is a runtime guard for the pilot; production data, migrations, physical counts, and named approvals are still missing.

## Current engineering slice — 2026-12-05 checkout launch signoffs

The admin checkout panel now requires nine named, evidence-backed launch signoffs in addition to structural store, product, delivery, and Google checks. A global system administrator can record or revoke a signoff; every change is audited. The backend refuses to open checkout while any signoff is missing. Runtime order acceptance also checks active signoffs, and revoking one closes the stored switch so reapproval cannot silently reopen orders. Migration `054_web_checkout_release_approvals` is the new readiness floor for this branch. These records are human attestations, not proof that the underlying business facts are true. No production signoff has been recorded; the public checkout remains closed.

## Current engineering slice — 2026-12-05 loyalty redemption integrity

Staff POS redemption now serializes reuse of a global idempotency key, returns a prior entry only when sale, customer, and points match, and caps cumulative redemptions against the locked sale total. NPR eligibility is checked before debit. A disposable PostgreSQL test verifies a valid retry, conflicting retries, cumulative limit, one ledger debit, and one audit event. The point-to-cash policy and checkout redemption remain outside this slice; the public checkout switch stays closed.

## Current engineering slice — 2026-12-05 mobile product gallery

A read-only Chromium check against the live browse-only site found one mobile product-image zoom click lost immediately after navigation; a repeat passed. The gallery trigger now stays disabled until the client handler mounts, so an early tap waits instead of appearing to do nothing. The release browser gate waits for the enabled control, and desktop/mobile local journeys verify the zoom dialog and keyboard close alongside saved-product behavior. Public checkout remains closed.

## Current engineering slice — 2026-12-05 saved products

The existing `customer_favorite_products` table now has customer-authenticated save, list, and remove routes. The product detail control saves and removes real account-owned products, and the account has a saved-products list that lets customers remove unavailable entries. The frontend mutation gate permits these routes only when website checkout is enabled; the public browse-only preview keeps them closed. A disposable PostgreSQL route test verifies ownership, draft rejection, idempotency, and removal; desktop and mobile Chromium journeys verify saving and removal across product and account pages. Customer sign-in and public checkout remain closed pending the release gate.

## Current engineering slice — 2026-12-04 concurrent checkout stock

The disposable PostgreSQL COD journey now submits two different carts with different idempotency keys against the final two units of one product. One request succeeds and the other is rejected after the product/store lock; the test checks that active reservations equal, and never exceed, physical batch stock. This is local concurrency evidence. Production checkout stays closed pending the migration, real inventory, delivery, policy, and operational release gates.

## Current engineering slice — 2026-12-04 store transfers

The operations transfer screen now supports store-scoped requests from a source batch, separate approval, counted dispatch, counted destination receipt, cancellation before dispatch, and manager review of shortages. Dispatch atomically deducts source batch stock and records `TRANSFER_OUT`; receipt atomically adds actual destination stock and records `TRANSFER_IN`. Repeated calls do not move stock twice. A shortage keeps the transfer in `VARIANCE` with a line reason and quantity until an authorized approver records a resolution. Direct transfer-line edits are rejected. A disposable PostgreSQL test covers status guards, double dispatch/receipt retries, stock and ledger balances, and shortage resolution. Physical handoff and variance signoff remain open.

## Current engineering slice — 2026-12-04 purchase receiving

Approved store purchase orders now have a dedicated receiving screen. Delivered and accepted quantities are checked against purchase-order lines; accepted stock requires a batch, expiry, and passed quality check. Completing a receipt records batch stock, inventory transactions, purchase-order received totals, and status in one database transaction. Repeating completion does not post stock again. Damaged quantities require notes, over-receipt requires an overage discrepancy, and completed receipts cannot be edited or cancelled. The legacy purchase-order quantity/status mutation endpoints now reject direct changes. A disposable PostgreSQL integration test covers partial receipt, damage, retry, and final completion. A witnessed physical receiving drill and variance approval remain open.

## Current engineering slice — 2026-12-04 staff cash POS

The assigned-store cash desk now supports a basket, server-priced draft, counted cash tender, receipt with change, and unpaid-draft void. Completing a sale records the tender, shift, batch issue, and sale status in one transaction. Repeating completion does not post a second tender or stock issue. Shift open and close count cash and record the variance; staff can no longer edit counted opening or closing cash through the generic update route or void a shift with completed sales. Migration `053_pos_cash_tender` is the new readiness floor. Local unit tests, a disposable PostgreSQL transaction test, and Chromium desktop/mobile cashier journeys passed. A witnessed cashier drill, physical stock reconciliation, and operator signoff remain open; public checkout stays closed.

## Current engineering slice — 2026-12-04 unverified store contact

The public store list and detail API withhold exact address, phone, map, coordinates, hours, and service claims while website checkout is closed. The store name remains available for catalogue browsing. The public preview no longer presents the WhatsApp enquiry number as a verified store phone or call option. Confirmation of the WhatsApp enquiry number itself is pending; no store contact, location, or hours have been invented.

## Current engineering slice — 2026-12-04 COD cash reconciliation

The store operations screen now lists collected COD cash for the assigned store and allows authorized reconciliation staff to record the physical count. Matching counts and discrepancies are recorded separately; a discrepancy requires a reason. The route uses `reconciliation.manage` and store scope. The full order release gate now checks collection, settlement, and the matched queue. A real physical handoff drill, discrepancy resolution procedure, and operator signoff are still required. Checkout remains closed.

## Current engineering slice — 2026-12-04 COD fulfilment evidence

Store staff now enter and confirm the actual COD cash amount before a web order can be completed and marked paid. The backend rejects missing or mismatched amounts and records the counted amount with the order event and cash collection. Pickup orders can complete from READY without a delivery assignment; delivery orders still require dispatch and assignment. This is transaction evidence, not a production cash reconciliation signoff. The public checkout switch remains closed.

## Current update — 2026-12-04

Phase 11 production release gate is **IN PROGRESS**. The public preview is live at `www.khaacho.com`, while website COD checkout remains closed. The latest engineering slice replaces the misrouted customer support form with owned tickets and a scoped staff queue. The prior slice added idempotent guest-to-customer cart merge, immediate sign-in session refresh, authenticated cart persistence, and a retry path for interrupted saves. The frontend checkout allowlist admits these customer mutations only when the backend checkout switch is enabled. The historical phase table below records earlier development status, not current production approval.

The customer support page now uses owned support tickets instead of the privacy data-request endpoint. Customers can link a ticket to their own order, request return review, follow status, and exchange messages; scoped staff can view and respond. Return requests do not authorize refunds. The customer page remains behind the checkout gate while the public preview is browse-only.

Staff browser session handling now revalidates on tab focus, admin or operations route changes, and a visible-tab interval. Desktop and mobile tests verify missing and expired session redirects, forbidden states, and safe post-login destinations. Server-side authorization remains the enforcement boundary.

Admin record details now offer a capability-gated audit-history drawer. The backend applies an exact entity ID filter within the actor's existing audit scope; desktop and mobile tests cover the drawer and keyboard return focus.

Admin destructive actions now use a keyboard-accessible confirmation dialog. Order cancellation requires a reason, checkout switching requires the exact action phrase, and creator settlement recording requires the creator code after the external payment reference is entered. These UI safeguards supplement the existing backend gates; they do not approve production checkout.

Remaining release evidence: operator-confirmed address/hours and catalogue/physical stock, delivery zones and fees, approved legal policies, Google sign-in, a real COD order through fulfilment and cash/inventory reconciliation, restore/rollback and monitoring evidence, and named business/security/tax approvals. Do not open checkout until these are recorded.

The operator reported that verified address/phone, seven-day hours, delivery wards/fees, and approved catalogue/prices/physical stock are currently **not defined**. The policy approver role is admin, but approved privacy/terms/returns/tax/COD text and a named signoff have not been supplied.

Last updated: 2026-08-14

Active market: Nepal — NPR, `en-NP`, `Asia/Kathmandu`, IRD/VAT; COD customer checkout and cash POS.

## Baseline

| Check | Status | Evidence |
|---|---|---|
| Backend Jest | PASS | 19 suites / 183 tests |
| Backend typecheck | PASS | `npm run type-check` |
| Backend build | PASS | `npm run build` |
| PostgreSQL migrations | PASS | Clean and idempotent through migration 016; Nepal seed and market conversion migration added |
| Frontend build | PASS | 24 generated routes including framework routes |
| Frontend lint | PASS WITH WARNINGS | 19 warnings |
| Backend lint | PASS WITH WARNINGS | 470 warnings |

## Phase tracker

| Phase | State | Blockers / notes |
|---:|---|---|
| 00 Baseline and scope | COMPLETE WITH RISKS | Nepal/NPR MVP supersedes the original India decision; migration adoption, staff bootstrap, admin UI, and E2E coverage remain release risks |
| 01 Platform contracts | COMPLETE WITH RISKS | Canonical Nepal contracts, phone validation, market migration, and seed tooling added; existing legacy provider adapters and broad route/UI adoption remain for later phases |
| 02 Staff authentication | COMPLETE WITH RISKS | Database-backed staff sessions, lockout/revocation/idle expiry, CSRF, bootstrap-admin, protected layouts, capability navigation, and desktop/mobile redirect/forbidden browser coverage; full route mutation audit and revoked-session browser proof remain |
| 03 Admin MVP | COMPLETE WITH RISKS | Protected live-data admin workbench, dashboard, resource routes, search/create surfaces, capability states, no-404 catch-all, scoped record audit drawer, and destructive confirmation dialogs implemented; broader browser/E2E coverage and unavailable backend workflows remain |
| 04 Operations | COMPLETE WITH RISKS | Route-complete live operations workbench, redirect, device registration, capability gates, and explicit store-scope enforcement; browser/E2E workflow verification and full DB isolation audit remain |
| 05 Storefront | COMPLETE WITH RISKS | Backend-authoritative catalog/pricing/availability, store selection, real product/category/search surfaces, persistent browser and authenticated carts, idempotent login merge, server-side cart revalidation, and account-owned saved products implemented; broader browser/E2E coverage remains |
| 06 Checkout/orders | COMPLETE WITH RISKS | Authenticated COD checkout, idempotency, transactional price/stock validation, reservations, order events, customer order history/detail/cancellation, and support/return-request tickets implemented; promotions, approved refunds, staff fulfillment, and browser/concurrency verification remain |
| 07 Integrations | COMPLETE WITH RISKS | Fail-closed provider validation, webhook safety, notification dead letters, map credential gating, migration 014, and runbook added; certified external providers remain deferred |
| 08 Analytics/audit | COMPLETE WITH RISKS | Inventory event processing, targeted projection refresh, metric contract, tamper-evident audit search/export, retention policy, and provisional compliance labeling added; live reconciliation and professional tax review remain |
| 09 Testing/quality | COMPLETE WITH RISKS | CI quality workflow, frontend type-check, repeatable backend tests/coverage commands, dependency audit, and critical-journey matrix added; browser E2E, accessibility, secret scanning, and lint cleanup remain |
| 10 Deployment | COMPLETE WITH RISKS | Four-service compose architecture, canonical migration/backup entrypoint, readiness health, structured logs, immutable GHCR image workflow, and recovery runbook added; infrastructure restore/rollback drills remain |
| 11 Release gate | COMPLETE — NOT READY | Formal gate assessment and evidence matrix recorded; browser E2E, restore/rollback, alerts, live reconciliation, provider/tax review, and security closure remain blockers |

## Current highest-priority slice

1. Decide the initial market and release scope.
2. Repair staff session contracts.
3. Add secure administrator bootstrap.
4. Enforce protected admin and operations layouts.
5. Implement `/admin/dashboard`.
