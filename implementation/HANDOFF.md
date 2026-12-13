# Agent Handoff Log

Add the newest entry at the top.

## 2026-12-06 - Founding signup privacy gate

- Finding: The live homepage opens a third-party Founding 1000 signup after one second, but its published privacy status notice says no approved policy exists and mentions only WhatsApp enquiries.
- Changes made: Keep the invitation code but render it only when `NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED=true`; document the admin's offer and privacy review prerequisite and update browser tests for the default closed state.
- Tests run: Frontend typecheck, changed-file lint, and diff validation passed locally. The public capture establishes the old behavior; preview verification and full CI remain open.
- Remaining blockers: The admin must approve the actual offer, Tally data handling, and published signup privacy text before enabling this separate prelaunch collection flow. Website checkout remains closed for its broader launch gates.

## 2026-12-05 - Native COD release evidence gate

- Finding: Even with separate app flags and bearer sessions, the production app route skipped the business and operations signoffs required for website checkout.
- Changes made: Add app runtime readiness based on shared structural and human gates, real SMS configuration, and an app-specific identity signoff; show it in the admin panel. Migration 055 adds the app approval key without changing the website's nine-gate requirement. Native COD fails closed on readiness errors.
- Tests run: Five focused backend suites passed (26 tests), plus backend/frontend typechecks and changed-file lint. Full CI and production app identity/order drills remain open.
- Remaining blockers: Apply and verify migration 055 after the canonical backup/restore procedure, record genuine signoffs and operator data, verify app OTP and cash journeys, then review app launch separately. Website checkout stays closed.

## 2026-12-05 - Explicit production app order switch

- Finding: Render lists `ENABLE_REAL_APP_ORDERS`, but the app COD route checked only `ENABLE_REAL_CUSTOMER_ORDERS`.
- Changes made: Require both settings for production app COD and align the SMS startup check. Document both as false in the production example. Website order gating is unchanged.
- Tests run: Three focused suites passed (16 tests), plus backend typecheck and changed-file lint. Full CI and Render variable values remain unverified.
- Remaining blockers: The app needs its own launch review; the website remains browse-only pending verified business records, policies, migration and restore proof, and real operations drills.

## 2026-12-05 - App checkout channel boundary

- Finding: A website customer cookie was accepted by the separately flagged app COD route because the shared middleware accepts either cookies or bearer tokens.
- Changes made: Require a bearer session on the app COD route, send the Flutter client's saved session as a bearer token for that request, and document the channel boundary in ADR-010. Website COD still uses the launch gate and CSRF-protected cookie flow.
- Tests run: The focused route test and adjacent COD journey passed (3 tests); backend typecheck and changed-file lint passed. Flutter API client and checkout tests passed (10 tests), and Flutter analysis found no issues. Full CI remains pending.
- Remaining blockers: The app's separate production order flag needs a release review. The website remains browse-only until verified store data, approved policies, production migration/restore, and operational drills are complete.

## 2026-12-05 - Nepal delivery-zone date boundary

- Finding: Delivery quotes compared SQL `DATE` columns to a timestamp, excluding a zone during its stated expiry day. The service-area list and launch-readiness check used the database session date rather than Nepal's day.
- Changes made: Use inclusive `Asia/Kathmandu` calendar dates in all three paths and document the date interpretation in ADR-009.
- Tests run: A PostgreSQL regression exercised mismatched database time zones; the delivery-zone and checkout-readiness suites passed (11 tests), along with backend typecheck and changed-file lint. Full CI remains pending.
- Remaining blockers: Approved wards, delivery fees, store hours, real stock and catalogue, policies, and production database/operations evidence remain absent. Checkout stays closed.

## 2026-12-05 - Admin store creation scope

- Finding: A store-scoped admin could call store creation and insert a store outside their assigned scope; an organization-scoped actor with no organization ID could also create an unassigned store.
- Changes made: Require global scope or organization scope with an authenticated organization ID before accepting store creation. Added a regression for both denied cases and successful organization-owned creation.
- Tests run: The regression failed against the old route, then three adjacent admin suites passed (18 tests). Backend typecheck and changed-file lint passed. Full CI remains pending.
- Remaining blockers: Production store details, catalogue, policies, migration/restore, and role/store browser verification are still required before opening checkout.

## 2026-12-05 - Legacy product 404 accessibility

- Objective: Serve an accessible real 404 for missing legacy product IDs while preserving canonical redirects.
- Finding: A fresh public request for an unknown legacy ID returned 404 with `<html id="__next_error__">` and no `lang` attribute. The earlier desktop/mobile axe failure used this legacy path.
- Changes made: Replaced the legacy page's `notFound()` throw with a route response that redirects authoritative IDs with 308, uses a temporary 307 fallback while the catalogue is unavailable, and serves a branded `en-NP`, noindex HTML document for missing IDs. Added SEO assertions for status, language, and content.
- Tests run: Next.js production build, frontend typecheck, changed-file lint, and diff check passed. The protected Vercel preview at `24bba8e` returned a direct HTTP 404 with `lang="en-NP"`, noindex, heading, and links for an unknown legacy ID; an opening ID reached the canonical route through the fallback redirect.
- Remaining blockers: The canonical `/product/[slug]` 404 shell still needs an upstream or safe application fix; the full release browser gate requires representative approved catalogue data and all production/business evidence.

## 2026-12-05 - Migration ledger and backup preflight

- Objective: Give the operator a read-only post-migration proof and prevent an unconfigured or unreadable local archive from preceding production SQL changes.
- Changes made: Added `npm run verify:migrations`, shared the runner's SQL manifest loader, required an explicit absolute production backup directory, and checked the nonempty dump with `pg_restore --list` before applying migrations.
- Tests run: A disposable migrated PostgreSQL ledger matched all 57 shipped SQL checksums through 054; focused comparison, backup configuration, and legacy baseline tests passed. Backend typecheck, production build, and changed-file lint passed. The compiled loader read both source and staged image layouts with matching latest checksums. Docker image execution and a durable restore drill remain unverified on this host.
- Remaining blockers: Identify the actual StoreSync production database, run and witness the separate migration/backup/restore sequence, verify the runtime role and ledger there, then deploy and observe a new healthy backend instance. Store, catalogue, delivery, policy, and physical operations approvals remain absent.

## 2026-12-05 - Web runtime release credentials

- Objective: Keep the web service from holding migration/backup/bootstrap credentials or running migrations during startup.
- Evidence: The Render connector lists `MIGRATION_DATABASE_URL`, `DATABASE_BACKUP_URL`, and `BOOTSTRAP_ADMIN_PASSWORD` as direct variable names on the connected web service; values are not exposed. The previous Docker command could run `deploy:migrate` on web start when its flag was true.
- Changes made: Start the API directly from the Docker image and reject the legacy migration flag and nonempty release-job credentials in production web configuration. Document the one-shot job and Render cleanup sequence.
- Tests run: Focused environment suite passed 37 tests; backend TypeScript and changed-file ESLint passed. Docker image execution is unavailable on this host.
- Remaining blockers: Identify the actual production database, confirm durable backup/restore, apply and verify migrations through 054 using a separate job, remove release-job variables from Render web runtime, deploy a reviewed image, and prove readiness 200 on the new instance.

## 2026-12-05 - Readiness CI and launch checklist

- Objective: Verify the stacked readiness-diagnostics change and make the operator launch steps match the current Google/COD pilot.
- Evidence: Draft PR #172 at commit 38c87a6 passed quality, Flutter, and both Vercel preview checks. The failed Render rollout's actual dependency failure remains unverified because the production StoreSync migration ledger and database owner have not been identified.
- Changes made: Replaced the stale OTP/migration-050 website checklist with the current 053/054 migration, Google identity, business-record, POS/COD, recovery, and approval sequence. The checklist retains the closed checkout decision.
- Remaining blockers: Operator values and approved text are undefined, production migration/backup/restore and a successful new deploy are unproven, and physical order/cash/stock and browser release drills still need evidence. The dynamic product 404 HTML language defect remains open.

## 2026-12-04 - Public preview unverified store details

- Objective: Avoid publishing store contact and location records the operator has not verified.
- Finding: The public store API returned a broad address and phone even though the preview said the location was to be announced. The contact and FAQ pages described the WhatsApp enquiry number as a callable store phone.
- Changes made: Redact unverified store contact, location, hours, and services in public store list/detail responses while checkout is closed; fetch store data without a stale server cache; remove public call claims and links in the preview. Manual WhatsApp enquiry remains available pending confirmation of that channel's number.
- Tests run: Frontend/backend typechecks and changed-file lint passed. The local public API test stalled during setup and was stopped; clean CI verification remains pending.
- Remaining blockers: Verified store address/phone/hours, catalogue/stock, delivery areas/fees, approved policies, and confirmation of the WhatsApp enquiry number.

## 2026-12-04 - Phase 04/06 COD cash reconciliation

- Objective: Give authorized store staff a separate physical cash count and reconciliation queue for completed COD orders.
- Changes made: Added a store-scoped collection list protected by `reconciliation.manage`, amount precision checks, and an operations cash-count screen with discrepancy reasons. The full order release gate now verifies a matching settlement and queue record.
- Tests run: Migrated PostgreSQL route tests (2/2), backend and frontend typechecks, and desktop/mobile cash-count browser tests. Full CI and live physical cash drill remain pending.
- Remaining blockers: Real cash handoff, discrepancy resolution procedure and signoff, operator-approved business records and policies, and wider release evidence. Checkout stays closed.

## 2026-12-04 - Phase 06 counted COD cash and pickup completion

- Objective: Require staff-entered cash evidence at completion and unblock the store pickup lifecycle.
- Finding: The store console sent `cod_received: true` from one click without counting cash. READY pickup orders could only attempt delivery dispatch, which rejects pickups.
- Changes made: Require a two-decimal counted amount equal to the order total for COD completion; record it in the immutable collection and order event; permit pickup completion from READY while keeping delivery assignment for dispatched orders; add a cash confirmation dialog and correct pickup action in the store console.
- Tests run: Focused lifecycle tests (11/11), full backend suite (410/410 before the final two guard cases), frontend/backend typechecks, changed-file lint, frontend build, and desktop/mobile mocked-browser pickup and delivery cash journeys passed locally. Full CI and production release verification remain pending.
- Remaining blockers: Real COD handoff, cash settlement and inventory reconciliation still require an approved operational drill and operator signoff. Checkout remains closed while store, delivery, catalogue/stock, and policy records are undefined.

## 2026-12-04 - Phase 06 customer support and return review

- Objective: Make the account support page create a real customer-owned request and give scoped staff a response workflow.
- Finding: The old page submitted support text as a privacy access request and promised a response time that the business has not defined. Legacy support APIs were restricted to privileged admins and were not connected to that page; they remain available for compatibility.
- Changes made: Added session-owned customer ticket create/list/detail/reply routes with order ownership checks; scoped staff list/detail/reply/status routes with capability checks; account and order links; admin support queue and conversation; exact checkout-enabled frontend mutation paths. A return ticket requests review and does not approve a refund.
- Tests run: Migrated-PostgreSQL support route tests (2/2); desktop/mobile browser support flows (4/4); frontend and backend typechecks, builds, lint, and diff checks passed locally. Existing unrelated lint warnings remain.
- Remaining blockers: The operator says verified address/phone/hours, delivery wards/fees, approved catalogue/prices/physical stock are not defined. Policy approver role is admin, but approved policy text and named signoff are absent. Production checkout stays closed pending those records, Google sign-in, COD fulfilment and reconciliation, restore/rollback/monitoring evidence, and business/security/tax approvals.

## 2026-12-04 - Phase 03 admin confirmation safeguards

- Objective: Replace native browser prompts on the three consequential admin actions with explicit, accessible confirmation.
- Changes made: Added a shared modal confirmation component; order cancellation now requires a written reason, checkout switching requires a typed open/close phrase, and creator settlement recording requires the creator code after an external payment reference is entered.
- Tests run: Frontend typecheck, changed-file lint, production build, and the full desktop/mobile admin browser suite (36/36) passed locally.
- Remaining blockers: Backend readiness and named business approval still govern production checkout. Unavailable admin backend workflows and broader role/store-scope verification remain release risks.

## 2026-12-04 - Phase 03 scoped record audit history

- Objective: Make the existing audit trail visible from authorized admin record details.
- Changes made: Added an exact `entity_id` filter to the scoped admin audit route; added a capability-gated history drawer with loading, empty, error, and keyboard-close states; restored focus to its trigger on close.
- Tests run: Focused migrated-database route tests (4/4), desktop/mobile admin browser suite (30/30), frontend and backend typechecks/builds, changed-file lint, and diff validation passed locally.
- Remaining blockers: Accessible destructive confirmation dialogs, broader admin workflow browser evidence, the complete route capability audit, and production business/operations release evidence.

## 2026-12-04 - Phase 02 staff browser session revalidation

- Objective: Close the staff browser redirect and forbidden-state verification gap.
- Finding: An open admin tab continued to display protected content after the session endpoint began returning 401. The staff login `next` parameter also accepted a backslash path that could leave the intended staff area.
- Changes made: Revalidate staff sessions on focus, route changes, and a visible-tab interval; discard stale overlapping responses; restrict post-login destinations to safe admin and operations paths.
- Tests run: Desktop and mobile Playwright coverage for missing/expired admin sessions, admin navigation, denied admin and operations capabilities, expired operations sessions, and unsafe login destination. The complete admin browser spec, frontend typecheck, lint, and production build passed locally.
- Remaining blockers: Revoked-session browser proof against a server session and the wider release gate, including verified business records, COD fulfilment, operational drills, and named approvals.

## 2026-12-04 - Phase 05 cart merge checkout gate

- Objective: Carry the newly merged browser-cart endpoint through the production frontend gate once checkout is approved.
- Finding: The backend route deployed and returned HTTP 401 without authentication, while the public frontend returned the intended preview HTTP 503. The frontend allowlist omitted this new route and would have continued blocking it after checkout opened.
- Changes made: Added the exact `POST /api/shopping-cart/merge-browser` route to the checkout-enabled allowlist; unrelated mutation paths stay blocked.
- Tests run: Four checkout/staff gate tests, frontend typecheck, changed-file lint, and production build passed locally.
- Remaining blockers: Production checkout remains closed until verified catalogue, stock, store, delivery, policy, Google sign-in, COD fulfilment, restore/monitoring, and named approval evidence are complete.

## 2026-12-03 - Phase 05 login cart handoff

- Objective: Preserve a browser cart when a shopper signs in and avoid duplicate quantities after timeout or refresh.
- Changes made: Added canonical migration 052 for merge-source receipts; authenticated, CSRF-protected browser merge route; transactional quantity combination with current price and stock validation; sign-in session refresh; persistent customer cart loading and saving; interrupted-save and review/retry UI; checkout waits for saved-cart confirmation and starts a fresh cart after order conversion.
- Tests run: Focused migrated-PostgreSQL merge and route authorization/CSRF tests, backend build/lint, frontend typecheck/lint/build, and desktop/mobile mocked-browser sign-in, reload, and interrupted-merge journeys passed. Repository PR quality, verify, and Flutter checks passed on the initial commit. A local full backend run overlapped a frontend build and exceeded existing short Jest timeouts.
- Decisions: See ADR-008. Checkout remains closed in production.
- Remaining blockers: Operator-verified catalogue and physical inventory, location/hours, delivery fees and wards, approved policies, Google configuration, production COD fulfilment and reconciliation, restore/rollback/monitoring evidence, and named approvals.

## 2026-12-03 - Phase 11 store data readiness

- Objective: Make missing store hours and importer test copy visible checkout blockers, and let authorized staff correct store details.
- Changes made: Added a scoped, audited store update route; a seven-day hours editor in admin; hours and description readiness checks; weekly-hours rendering in the store directory; and a transition from prelaunch store copy when checkout is enabled.
- Tests run: Backend route and migrated-database readiness tests; backend/frontend typechecks, builds, and lint; focused desktop/mobile admin and store-directory browser tests.
- Results: Focused tests and builds pass. Lint has existing unrelated warnings. Public production checkout remains closed.
- Decisions: See ADR-007. The readiness checks do not certify the correctness of entered business data.
- Remaining blockers: Verified store location/hours, product copy/prices/physical stock, delivery fees/areas, policies, Google sign-in, production COD fulfilment, operational drills, and named approvals.
- Recommended next action: Store and catalogue owners enter and verify the business records; complete the remaining release evidence before opening checkout.

## 2026-08-14 - Nepal market configuration

- Active launch market is now Nepal: NPR, `en-NP`, `Asia/Kathmandu`, IRD/VAT, Nepal phone/postal validation, Kathmandu seed data, and Nepal storefront copy.
- Added migration 016 to convert existing India defaults in country, organization, store, and product-price configuration without changing historical migration checksums.
- COD and cash remain the launch payment scope; eSewa, Khalti, and map integrations remain fail-closed until certified.

## 2026-08-14 - Phase 11 production release gate

- Objective: Assess production readiness against functional, security, data, quality, and operations evidence.
- Changes made: Added the formal release gate, evidence matrix, blocker list, required approval evidence, and explicit NOT READY decision for the India/INR COD MVP.
- Tests run: Prior phase evidence retained; no new production approval evidence was invented.
- Remaining blockers: Seeded browser E2E, complete security/store-isolation review, clean/repeated staging migration, backup restore/rollback, live reconciliation, accessibility/performance, alert simulations, and professional GST review.
- Recommended next action: Run the staging release checklist in `implementation/RELEASE_GATE.md`, then obtain named approvals before promotion.

## 2026-08-14 - Release blocker correction

- Finding: Backend startup returned HTTP 500 because `posDeviceRoutes` was registered both through `protectedOperations` and directly in `index.ts`.
- Fix: Removed the duplicate direct registration from `backend/src/index.ts`.
- Verification: Clean backend `/api/health` returned HTTP 200; clean frontend `/` returned HTTP 200. Catalog calls still require PostgreSQL-backed staging data.

## 2026-08-14 - Phase 10 deployment and production operations

- Objective: Make deployment reproducible, migration-safe, observable, and recoverable.
- Changes made: Rebuilt backend Docker context for canonical migrations, added pre-migration `pg_dump` backup runner, removed Docker SQL init mounts, added frontend compose service, readiness health endpoint, JSON production logger, immutable GHCR image workflow, and deployment/restore runbook.
- Tests run: Backend build passes after deployment changes; Docker Compose/image build and an environment-level image/restore drill still need execution on a host with Docker and a durable database backup target (Docker is unavailable in this workspace).
- Remaining blockers: Staging/production infrastructure, backup restoration proof, rolling rollback drill, external alert destinations, and browser E2E smoke.
- Recommended next action: Provision staging secrets and a durable backup volume, then execute the runbook end to end before Phase 11.

## 2026-08-14 - Phase 09 testing and quality foundation

- Objective: Make quality checks reproducible and expose, rather than hide, release-evidence gaps.
- Changes made: Added CI quality workflow, backend CI/coverage scripts, frontend type-check script, dependency audit, critical-journey matrix, and quality debt baseline.
- Tests run: Frontend type-check, lint, and production build pass; backend lint baseline passes with 474 warnings; backend/frontend production dependency audits report 0 high-severity vulnerabilities. Browser smoke reached the local Next server but received HTTP 500, so no browser journey is claimed as passing.
- Remaining blockers: Seeded browser E2E journeys, automated accessibility and secret scanning, and lint warning reduction.
- Recommended next action: Add Playwright/agent-browser journey coverage against seeded backend data before Phase 10 deployment work.

## 2026-08-14 - Phase 08 analytics, audit, and compliance

- Objective: Complete trustworthy analytics boundaries, audit evidence, retention policy, and compliance labeling.
- Changes made: Added migration 015, inventory event validation and refresh hooks, targeted sales refresh function, metric ownership/formula contract, hash-linked audit records, bounded audit search/CSV export, retention guidance, and provisional VAT/tax report status.
- Tests run: Backend `npm run type-check` and `npm run build` pass. Focused Jest execution exceeded the local command timeout without returning a failure report; existing Jest harness timeout remains a verification risk.
- Remaining blockers: Live source-to-dashboard reconciliation, deployment-level immutable audit triggers, retention worker execution, and professional India GST review.
- Recommended next action: Run seeded multi-store reconciliation and obtain tax review evidence before release-gate work.

## 2026-08-14 - Phase 07 integration safety boundary

- Objective: Replace unsafe provider mocks with fail-closed integration boundaries while preserving the COD launch path.
- Changes made: Added production integration validation, COD-only payment policy, strict production webhook signatures with timing-safe comparison, webhook uniqueness migration 014, credential-gated map providers, production OTP logging suppression, notification dead-letter recording, integration health endpoint, and the Phase 07 runbook.
- Tests run: Backend type-check and build pass. The existing suite had 181/183 passing before the test-only webhook compatibility adjustment; a subsequent full Jest rerun exceeded the local command budget without a report.
- Remaining blockers: Certified electronic payment adapter, real email/SMS provider adapters and delivery/consent worker, real map HTTP adapters with timeouts, and browser/E2E smoke evidence.
- Recommended next action: Select one India-compatible payment provider and implement its complete sandbox contract before enabling any non-COD path.

## 2026-08-14 - Phase 06 checkout and order lifecycle

- Objective: Deliver a COD-first customer purchase journey with correct stock and order state.
- Changes made: Added authenticated `/api/checkout/cod`; added transaction-scoped price/stock revalidation, product/store advisory locks, idempotency replay, stock reservation creation, cart conversion, order events, customer-owned order list/detail/timeline/cancellation APIs; added `/checkout`, `/account/orders`, and `/account/orders/[id]`; fixed OTP login payload to include `purpose: LOGIN`; connected the cart secure-checkout action.
- Files changed: `backend/src/services/checkoutService.ts`, `backend/src/routes/checkout.ts`, `backend/src/index.ts`, `frontend/src/app/checkout/page.tsx`, customer order pages, account OTP login, cart page, and Phase 06/status/risk/handoff records.
- Tests run: Backend type-check; 19 suites / 183 tests; frontend lint; frontend production build.
- Results: All checks pass. Frontend lint is warning-only with existing warnings; build generates checkout and customer-order routes.
- Decisions: Checkout requires an authenticated customer session and does not trust client prices. COD is the only payment method exposed in this phase; duplicate idempotency keys return the existing order.
- Remaining blockers: Live DB integration/concurrency tests, browser/E2E checkout verification, promotions/loyalty redemption, returns/support UI, and staff fulfillment screens.
- Recommended next action: Add seeded checkout E2E/concurrency tests, then complete the deferred commerce workflow packages.

## 2026-08-14 - Phase 05 storefront unification

- Objective: Make customer-facing commerce use one authoritative backend catalog and persistent cart boundary.
- Changes made: Added migration 013 with store/organization product pricing; extended public product responses with price, original price, currency, category, and store availability; made cart add/update re-read authoritative price and availability; replaced the static runtime catalog consumers across homepage, shop, categories, product detail, search, recommendations, cart, and stores; added persisted store selection and real store details/directions; replaced placeholder storefront route surfaces.
- Tests run: Backend type-check; 19 suites / 183 tests; frontend lint; frontend production build.
- Results: All checks pass. Frontend lint is warning-only; production build generates all storefront routes.
- Decisions: Product price and stock are no longer trusted from client payloads. Browser cart persistence is retained for anonymous refresh continuity, while backend cart APIs enforce price/availability on writes.
- Remaining blockers: Customer login/cart merge, checkout, wishlist persistence, migration rollout verification, and browser/E2E journeys.
- Recommended next action: Start Phase 06 checkout/orders with customer session merge and cart-to-order revalidation.

## 2026-08-13 - Phase 04 store operations application

- Objective: Replace the single operations prototype with complete protected store workflow surfaces.
- Changes made: Redirected `/operations` to `/operations/dashboard`; added a route-complete operations workbench for dashboard, POS, orders, inventory/batches/adjustments, receiving, transfers, shifts, reconciliation, and devices; added live loading/empty/error/forbidden states and protected shift/POS forms; registered POS-device APIs; added capability-based route authorization and explicit store-scope checks for operations resources.
- Files changed: `frontend/src/app/operations/page.tsx`, `frontend/src/app/operations/[...slug]/page.tsx`, `frontend/src/components/operations/OperationsWorkbench.tsx`, `backend/src/plugins/protectedOperations.ts`, and Phase 04/status/risk/handoff records.
- Tests run: Backend type-check; backend Jest 19 suites / 183 tests; frontend lint; frontend production build.
- Results: All checks pass. Frontend lint remains warning-only with 19 pre-existing warnings; production build generates `/operations` and `/operations/[...slug]`.
- Decisions: Keep unsupported deeper workflow transitions out of fake UI controls; surface live route-backed records and only wire the existing shift/POS create contracts. Use explicit capability plus store-scope checks at the protected operations boundary.
- Remaining blockers: Browser/E2E cashier, reconciliation, receiving, and transfer journeys; full database-level cross-store isolation audit; end-shift/notifications/quick-action controls.
- Recommended next action: Add seeded browser journeys and complete the route-by-route store-filter audit before release-gate work.

## 2026-08-13 - Phase 03 admin application MVP

- Objective: Turn the admin shell into a usable management application.
- Changes made: Added protected `/admin/[[...slug]]` workbench covering all sidebar destinations; added live dashboard metrics; API-backed resource tables, search, loading/empty/error/forbidden states, and CSRF-protected create forms for supported product/store/content resources; added server-side admin capability checks; connected topbar/store/user data to the staff session; marked unsupported CRUD surfaces explicitly unavailable.
- Tests run: Frontend lint/build; backend typecheck/build; 19 suites / 183 tests.
- Results: All builds/tests pass. Frontend lint has warning-only debt; admin route is generated and all visible destinations resolve through the catch-all.
- Decisions: Unsupported admin functionality is labelled unavailable instead of exposed as a fake production control.
- Remaining blockers: Destructive confirmation dialog, audit-history drawer, browser/E2E verification, and complete mutation-by-mutation capability audit.
- Recommended next action: Start Phase 04 operations while carrying R-009, R-010, and R-011 into the release gate.

## 2026-08-13 - Phase 02 staff authentication and authorization

- Objective: Make admin and operations access secure, session-backed, and capability-aware.
- Changes made: Added database-backed staff sessions with rotation, revocation, idle expiry, and lockout; repaired the canonical staff session response; added strong-password idempotent `bootstrap-admin`; added CSRF cookie/header validation; connected protected operations routes and admin/operations layouts to real session data; added capability-filtered navigation and forbidden states.
- Tests run: 18 suites / 181 tests, plus CSRF contract tests; backend typecheck/build/lint; frontend lint/build.
- Results: All tests and builds pass. Lint is warning-only. Browser redirect/forbidden flows are not yet automated.
- Decisions: Organization domain assumptions were removed; organization/store scope comes from canonical database relationships and session fields. Default production bootstrap credentials are rejected.
- Remaining blockers: Browser/E2E verification and complete mutation-by-mutation route capability audit.
- Recommended next action: Start Phase 03 admin MVP after adding the browser verification coverage or carry R-009/R-010 into the release gate.

## 2026-08-13 - Phase 01 platform contracts and configuration

- Objective: Create consistent API, entity, market, and seed contracts.
- Changes made: Added India market constants and validation contracts, pagination helpers, stable API error codes/request IDs, Indian phone normalization, organization-market migration 012, repeatable India local seed tooling, frontend INR/en-IN alignment, and environment/contract documentation.
- Files changed: `backend/src/contracts/platform.ts`, `backend/src/utils/pagination.ts`, `backend/src/utils/phoneNormalization.ts`, `backend/src/middleware/errorHandler.ts`, `backend/src/database/migrations.json`, `backend/src/database/seed.ts`, `database/wp0_organization_config_schema.sql`, `database/development_seed.sql`, frontend market copy/formatting, and Phase 01 docs.
- Tests run: 18 suites / 181 tests, backend typecheck/build, frontend lint/build, clean migration, repeated migration, and seed verification.
- Results: All tests/builds pass; frontend lint has the existing 20 warnings; migration 012 and India seed apply successfully and repeat safely.
- Decisions: India remains the single MVP market; Nepal-specific electronic providers/adapters remain disabled/deferred.
- Remaining blockers: Existing legacy provider adapters and some older non-MVP backend defaults remain isolated for later integration cleanup; route/UI adoption continues in later phases.
- Recommended next action: Start Phase 02 staff authentication and authorization using the canonical session/market contracts.

## 2026-08-13 - Phase 00 baseline and scope

- Objective: Freeze a trustworthy baseline and define the first production release.
- Changes made: Re-ran backend/frontend baselines; verified clean and repeated migrations in an isolated schema; accepted India/INR scope; documented MVP journeys and explicit deferrals; created release-risk register.
- Files changed: `implementation/phases/00-baseline-and-scope.md`, `implementation/DECISIONS.md`, `implementation/PHASE00_BASELINE.md`, `implementation/RELEASE_RISKS.md`, `implementation/STATUS.md`.
- Tests run: Backend Jest, typecheck, build, lint; frontend lint/build; migration runner twice.
- Results: Tests/builds pass; lint is warning-only; isolated migrations pass and repeat is idempotent.
- Decisions: India, INR, `en-IN`, `Asia/Kolkata`, GST, Indian phone format; COD/cash first; Nepal/multi-market and electronic providers deferred.
- Remaining blockers: Legacy DB adoption, Nepal/India contract cleanup, staff session/bootstrap, admin UI, route registration, E2E coverage.
- Recommended next action: Start Phase 01 platform contracts with market configuration and migration adoption plan.

## Template

### YYYY-MM-DD — Work package

- Objective:
- Changes made:
- Files changed:
- Tests run:
- Results:
- Decisions:
- Remaining blockers:
- Recommended next action:

## 2026-08-13 — Planning workspace created

- Objective: Create an implementation workspace for coding agents.
- Changes made: Added phased execution plans, guardrails, status tracking, decision log, and release gates.
- Tests run: None; documentation-only addition.
- Results: Workspace ready for Phase 00.
- Remaining blockers: Initial market and MVP scope require confirmation.
- Recommended next action: Execute Phase 00 and record ADR-001.
