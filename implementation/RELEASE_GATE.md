# Nepal pilot production release gate

Decision: **NOT READY**

Reviewed: 2026-12-06

## Current release assessment — 2026-12-06

The public site at `www.khaacho.com` remains a browse-only preview. The backend checkout switch is closed. Do not turn it on until every gate below has evidence and named approval. Engineering tests and preview deployments prove code behavior in their tested environments; they do not prove physical store readiness or production operations.

Public frontend hotfix #183 now defaults the Founding 1000 Tally invitation off behind `NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED`. Its Vercel production deployment is ready, and desktop/mobile Chromium checks against `www.khaacho.com` found no invitation after the timer or accessible membership routes. The privacy page still has no approved policy. Do not enable the invitation until the admin approves the offer, third-party data handling, and accurate published signup privacy text. This signup is separate from the COD checkout gate.

The hotfix merge included Render's `[skip render]` marker. A 2026-12-06 Render inventory check found no new backend deployment; the failed `36aaebf` rollout and older live `6079c67` revision remain the backend state. The frontend fix does not certify backend readiness or authorize checkout.

Native app COD has a separate production route. The stacked app change requires a bearer customer session and both `ENABLE_REAL_CUSTOMER_ORDERS=true` and `ENABLE_REAL_APP_ORDERS=true`. The connected Render service exposes both key names but not their values. This code boundary does not establish that native orders are closed on the current deployment or approved for launch; verify the actual settings and complete an app-specific identity and operations review before enabling them.

The next stacked change requires the shared store, catalogue, delivery, policy, tax, cash, recovery, and security signoffs for native COD, plus a separate app OTP/customer-isolation signoff and real SMS configuration. Migration 055 adds the app signoff key. The runtime refuses native orders if any shared or app-specific check fails. No operator evidence or app identity signoff has been supplied; this is a code gate, not a launch approval.

| Gate | Current evidence | Required closure |
|---|---|---|
| Backend and schema | Render built main commit `36aaebf` on 2026-12-04, but deploy `dep-dc9ej1ec6qcc73fdlb20` failed readiness. Render logs show repeated 503 responses from the new instance while the old instance returned 200; Render timed out the rollout and kept commit `6079c67` live. A 2026-12-05 Render inventory check still lists that failed deploy and older live revision, and lists no Postgres instance in the connected workspace. The live older revision's readiness 200 does not certify the newer code. The newer code requires migration `053_pos_cash_tender`; production migration state has not been verified directly. The connected web service lists release-job and bootstrap secret names; their values are not visible through the connector. | Identify the actual StoreSync production database and migrator role, take a durable backup, apply the canonical migrations through 055 using a separate release job, prove repeatability and runtime-role grants, then remove migration/backup/bootstrap secrets from the web runtime. Redeploy and retain a readiness 200 response for the new commit. The connected `pasalho-lite` Neon projects contain a different Prisma schema and are not evidence for this database. |
| Customer identity | The website uses Google sign-in for the launch flow; migration 051 records the Google-only boundary. | Verify production Google/Firebase configuration, authorized domain, real sign-in and sign-out, session and CSRF behavior, and denied access for another customer. The older SMS/Twilio plan below is historical. |
| Store and catalogue | The operator said the verified address and phone, seven-day hours, delivery wards and fees, approved catalogue and prices, and physical stock are **not defined**. The preview withholds unverified store contact claims. A stacked expired-stock change excludes past-date batches from customer and POS availability and fulfillment counts. | Record and approve each real value, publish only approved products and prices, count stock by batch, reconcile it with the store, and approve the handling of undated and current-day batches. |
| Policies and tax | The approver role is admin, but approved privacy, terms, return, tax, and COD text and a named signoff were not supplied. | Obtain the approved text and named admin, business, security, and Nepal tax signoffs; verify the published pages and checkout notices match. Return requests remain review tickets and do not authorize a refund. |
| Checkout authorization | The current production switch checks structural fields; draft migration `054_web_checkout_release_approvals` and the stacked admin change add nine named evidence records and audited updates. A further stacked change rechecks structural data and signoffs while the switch is open, so later loss of hours, all sellable stock, valid prices, or delivery coverage closes effective checkout. One sold-out SKU does not close the store. No actual signoff is recorded. | Apply migrations 054 and 055 after 053, deploy the reviewed gates, attach genuine evidence and named signers in admin, then explicitly open checkout only after every other release gate is proven. A signoff reference is an attestation, not independent verification of the facts. |
| Order and store operations | Local COD, cash, purchase receiving, transfer, saved-product, gallery, and POS loyalty redemption tests exist. Purchase receiving, transfer, checkout concurrency, saved-product, gallery, and redemption guards are in stacked draft PRs. | Merge reviewed changes after the backend migration path is ready; conduct a real COD order through fulfillment, counted cash, settlement, inventory issue, and support; witness purchase receipt, transfer variance, POS shift, and physical cash/stock reconciliation. |
| Recovery and monitoring | Readiness checks and recovery runbooks exist; production backup/restore, rollback, alert delivery, and log-retention evidence is missing. | Run and record a backup/restore and rollback drill against a production-equivalent environment, alert simulations, ownership, and operating runbook approval. |
| Final quality and authorization | Focused automated tests and preview builds pass for completed slices. The stacked browser PR at `39e90e9` passed quality, Flutter, and two Vercel checks. Direct protected-preview requests confirmed closed offers are `noindex` and outside its sitemap, homepage links to services and editorial policy. The protected preview has no catalogue API and intentionally sends opening IDs through a temporary fallback redirect; the public production backend now returns a direct 404 for the withdrawn opening ID. A 2026-12-05 public-site axe scan passed 22 of 24 desktop/mobile route checks; its two legacy-URL failures were corrected by frontend hotfix #184. A 2026-12-06 rerun passed all 24 desktop/mobile route checks, and separate axe checks passed the withdrawn-product 404 at both sizes. Public frontend hotfix #184 now serves a direct `en-NP`, noindex HTTP 404 for unknown and withdrawn legacy IDs. A 2026-12-06 production Playwright check passed the published-ID redirect, withdrawn-ID 404, and accessible unknown-ID document. The canonical `/product/[slug]` `notFound()` shell defect remains, tracked upstream as [vercel/next.js#62228](https://github.com/vercel/next.js/issues/62228). A current public product passed both scans. Closed `/account` and `/checkout` routes correctly redirect to `/launch-info`. Both Vercel projects have backend URL variables scoped to production only, and the inspected preview has no catalogue URLs; the previews therefore do not certify product journeys. | Provide a nonproduction API with representative approved catalogue data for preview browser gates; retain green full CI and browser/accessibility results for the final merged commit; verify the deployed metadata and 404 language, navigation, inert controls, authorization and store isolation, dependency audit, and named release approval. |

A stacked admin catalog change now requires global scope for shared products, imports, and categories; it keeps store-specific price edits within the assigned store and limits product-detail stock to authorized stores. Its focused two-store regression is local evidence only until the final CI and deployment checks pass.

Public frontend hotfix #185 removed unopened offers from the sitemap, marked `/offers` noindex while checkout is closed, and linked services and editorial policy from the preview homepage footer. The 2026-12-06 production desktop SEO suite passed all 15 checks, including sitemap reachability within three clicks. The public checkout-status API still returns `enabled: false`, and Render shows no new backend deploy. This frontend result does not verify production catalogue truth, the newer backend, or the missing business signoffs.

The detailed October assessment below is retained for audit. Its migration 032, OTP/Twilio, and pre-Google instructions are superseded by this current assessment and must not be used as the launch procedure.

The stacked readiness-diagnostics change logs a bounded, non-secret reason for a future 503. Its draft PR #172 at commit 38c87a6 passed quality, Flutter, and both Vercel preview checks on 2026-12-05. Those checks do not establish whether the failed 2026-12-04 rollout lacked migration 053, lost Redis, or could not query the database; that must be verified through the actual production database and a new deployment.

Further Render evidence narrows the investigation: the failed new instance logged a successful Redis connection, no query-error or Redis-health-failure warning in the sampled rollout, and used at most about 113 MB of its 537 MB memory limit. The older instance continued answering readiness 200 while the new instance answered 503. An unapplied migration 053 is the leading inference, not a verified diagnosis; inspect the actual `schema_migrations` ledger before applying or retrying anything.

## Historical assessment — 2026-10-06

Historical evidence and deployment instructions: [PRODUCTION_READINESS.md](../PRODUCTION_READINESS.md).
The evidence below does not certify the current revision.
Electronic-provider certification is outside the COD-only gate and is not required
while electronic payments remain disabled. Loyalty MVP is allowed, but still requires
its own lifecycle and reconciliation evidence.

## Current verification update — 2026-10-09

The decision remains **NOT READY**. The current PR worktree passed the full
backend Node 22 suite (51 suites / 334 tests), backend type-check/lint/build,
frontend type-check/lint/build, and static security checks. Returns and refunds
are now disabled at all pilot route entry points, with focused regression tests.

The following launch evidence is still absent: a clean and upgraded production
database run with migration 032 and least-privilege roles; real Twilio Verify
delivery to Nepal numbers; a reachable Render backend returning readiness 200;
Vercel server-only `PROXY_AUTH_SECRET` configuration; an authenticated COD order
through fulfillment and inventory deduction; and backup/restore/rollback and
operator reconciliation drills. Docker is unavailable on the certification host.

Frontend production dependency auditing also remains blocked by the unresolved
high-severity `braces` advisory in the Next.js lint toolchain. It is not being
silenced or “fixed” with an unsafe framework downgrade. No merge or deployment
is approved on this evidence.

Scope: Nepal (`NP`) / NPR / `en-NP` / `Asia/Kathmandu`; customer COD and staff cash POS only.

## Verified evidence

| Area | Result | Evidence |
|---|---|---|
| Market configuration | Pass | Nepal is the only launch market. Production startup rejects India, conflicting locale/currency/timezone/tax settings, and enabled deferred features. India remains a future registry entry only. |
| Launch scope | Pass | COD/cash core paths remain registered. Electronic payments, loyalty, advanced analytics, returns, promotions, segments, offline sync, hardware, CMS/CDN, and fiscal integration are disabled by default and fail closed in production. |
| Native dependencies | Pass | Local PostgreSQL accepted all 20 migrations, the Nepal seed, application queries, and readiness checks. The Redis-compatible local service returned `PONG`; backend readiness included database, migration, and Redis checks. |
| Backend quality | Pass | Full Jest suite, TypeScript, lint, and production build complete without forced Jest exit. Focused auth, payment, market, health, error-envelope, and redaction tests pass. |
| Frontend quality | Pass | TypeScript, lint, and production build pass. All 16 release journeys passed across Chromium desktop, Chromium mobile, Firefox, and WebKit; all 9 Chromium axe scans reported no serious or critical violations. |
| Staff authentication | Pass for tested scope | Seeded platform admin login, session lookup, scoped operations entry, and CSRF-protected logout passed in every browser engine. The role migration restores required shift/reconciliation/device capabilities. |
| Payment safety | Pass for COD/cash scope | Electronic initiation, callback, reconciliation, and refund paths reject unavailable or uncertified provider contracts. No mock success URL or refund ID is returned. |
| Recovery/operations | Implemented, drill open | Backup/migrate/restore/rollback and dependency-failure procedures are documented; readiness fails when a required dependency fails. Docker drill evidence is unavailable on this host. |

## Release blockers

1. Docker and Docker Compose are not installed on the certification host. The Docker QA topology, dependency stop/start drill, backup, restore, rollback, and immutable-image deployment therefore remain unverified.
2. No real SMS provider is configured. Customer OTP delivery and the complete authenticated COD order/tracking browser journey cannot be certified. The backend now fails delivery closed and invalidates an undelivered OTP.
3. No Nepal-approved electronic payment provider credentials or certified callback/refund contract are available. Electronic payment features must remain disabled; see `docs/PAYMENT_EXTERNAL_REQUIREMENTS.md`.
4. Staff POS sale, purchase receiving, stock adjustment/transfer, cash reconciliation, and admin publication still need end-to-end browser evidence against a production-equivalent deployment.
5. Nepal VAT/IRD interpretation and receipt/invoice content require professional review before any claim of fiscal compliance.
6. Restore/rollback, alert delivery, centralized log retention, TLS/domain, secrets manager, and production backup retention require deployment-environment evidence.

## Required approval evidence

1. Run `npm run qa:certify` on a host with Docker Compose; retain the already passing Chromium, Firefox, WebKit, and axe results in the deployment evidence bundle.
2. Execute and retain a successful database backup/restore and application rollback drill using immutable image tags.
3. Configure an approved Nepal SMS provider and pass valid, invalid, expired, reused, rate-limited, and delivery-failure OTP journeys without logging PII or codes.
4. Complete seeded customer, staff, and admin journeys, including denied cross-role and cross-store attempts.
5. Record alert simulations, centralized log/redaction review, TLS/domain verification, and professional Nepal VAT/IRD sign-off.

## Approval record

- Approver: Unassigned
- Decision: **NOT READY**
- Accepted residual risks: None
