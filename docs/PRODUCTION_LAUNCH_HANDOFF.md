# Production launch handoff

## Public preview update — 2026-12-03

The browse-only website is live at [www.khaacho.com](https://www.khaacho.com). This is **not** an approval to accept website orders. The public `/api/public/checkout-status` response is `enabled: false`; shoppers can browse and prepare a manual WhatsApp request, which still requires store confirmation. Electronic payments remain closed.

The cart handoff engineering now preserves browser items through Google sign-in and combines them with the customer's saved cart. A transaction records each browser source ID, validates current stock and price, and makes retries idempotent. This behavior is for the eventual authenticated checkout; the public preview continues to use the manual request flow while the checkout switch is closed.

The frontend checkout gate includes the exact cart merge API only when the backend checkout status is enabled. A production probe on 2026-12-04 confirmed the closed preview rejects the mutation with HTTP 503 and the live backend rejects an unauthenticated request with HTTP 401. These checks do not exercise a signed-in purchase.

The [storefront and backend change](https://github.com/surkhettimes05-boop/modern-trade-website/pull/145) and [mobile release-check correction](https://github.com/surkhettimes05-boop/modern-trade-website/pull/146) passed their repository quality, Flutter, Vercel preview, and full-stack browser checks. After deployment, the public products and checkout-status APIs returned HTTP 200, `/shop` rendered without the catalogue-unavailable state, and an unknown product URL returned HTTP 404. Live desktop and focused mobile browse/cart/WhatsApp checks passed. These checks do not prove a real COD order or staff fulfilment in production.

The [missing-brand display fix](https://github.com/surkhettimes05-boop/modern-trade-website/pull/147) and [public API importer-note fix](https://github.com/surkhettimes05-boop/modern-trade-website/pull/148) also passed repository checks. Live `/shop` showed five cards and no missing-brand labels; the public product list and detail endpoint returned no raw importer notes.

| Live public evidence, checked 2026-12-03 | Finding | Required action |
| --- | --- | --- |
| `/api/public/products?limit=2500` | Five published products. Four descriptions previously exposed the importer note `Test catalog / stock import`; public list and detail responses now replace it with `Detailed product information is being verified by PASALHO.` This response change does not verify source data or physical stock. | Catalogue owner must replace the underlying test copy, verify each SKU, pack, price and photo, then reconcile opening stock in the admin catalogue and inventory tools. |
| `/api/public/stores` | One published listing named Pasalho Birendranagar. Its address is only `Birendranagar, Surkhet, Karnali Province, Nepal`; hours are empty. | Store operator must supply the exact location, opening date, hours, contact details, and pickup arrangement. |
| `/api/public/checkout-status` | Website COD checkout is closed. | Keep it closed until the checks below and a production end-to-end order are complete. |
| `/privacy` and `/terms` | These pages explicitly state that approved policies have not been published and are excluded from indexing. | Business and legal owners must approve and publish privacy, purchase, cancellation, refund, and delivery terms. |

The admin **Website checkout** panel exposes backend readiness for a published addressed store with a seven-day English hours schedule, every published product having non-placeholder English copy and a current NPR price and stock, an active delivery area, and customer Google verification. The store detail page now provides an audited editor for the public address, phone, directions, and weekly hours. The automated checks establish only that fields are present and formatted; they do **not** establish the truth of the address, hours, product descriptions, prices or physical stock. Legal approval, inventory reconciliation, backup/restore evidence, and a successful production COD order remain separate release requirements even if the panel becomes green.

The stacked launch-signoff change adds nine required approval records to that panel: verified store contact and hours; catalogue, prices, and counted stock; delivery wards and fees; privacy, terms, returns, and COD policy; Nepal tax review; real Google identity testing; COD cash and inventory operations; recovery and monitoring; and final quality/security approval. Each needs a named signer and a reviewable evidence reference. A global administrator records or revokes it, with an audit event. Revocation closes the checkout switch; reapproval requires a separate explicit reopen. Migration `054_web_checkout_release_approvals` must be applied before that change is deployed. The records are attestations and do not independently verify physical facts or policy accuracy.

The native app adds one separate OTP/customer-isolation signoff in migration `055_app_checkout_release_identity`. It also requires the eight shared business and operations signoffs, valid store and catalogue data, a real SMS provider, and both app-order settings. The website's nine approvals remain unchanged. Apply and verify migration 055 before deploying the app gate; the app is not approved for production orders merely because the settings exist.

Before opening checkout, record the operator-approved delivery wards and fees, configure and test customer Google sign-in, run a real low-value COD order through customer checkout and staff fulfilment, verify cash settlement and inventory movement, and attach the release evidence and named approvals. Share account access through the provider's access controls; do not put secrets in this repository or a chat message.

## Earlier platform hardening assessment — 2026-08-24

Reviewed: 2026-08-24

## Decision

**Application hardening is implemented; production promotion remains blocked on
deployment-environment evidence and business/operator approvals.** Do not label
the service live or production-approved until every external gate below has an
owner, evidence reference, and approval.

The approved launch scope is the Nepal/NPR COD and staff-cash pilot. Electronic
payments, external CMS/uploads, advanced analytics, returns, promotions,
segments, offline sync, hardware, and fiscal integrations remain fail-closed.

## Implemented engineering controls

- Fail-fast production configuration, independent cryptographic secrets,
  bounded request/rate/database/Redis timeouts, private-or-TLS Redis policy, and
  verified least-privilege database role expectations.
- Hashed sessions/OTPs, signed staff JWTs with issuer/audience checks, MFA and
  capability/store-scope authorization, CSRF protection, secure cookies,
  distributed Redis rate limits, parameterized SQL, and PII-safe logging.
- Non-root/read-only containers, bounded resources, 35-second Compose drain,
  separate one-shot migration job, health/readiness checks, and graceful
  dependency shutdown.
- Next.js static/SSG rendering where supported, Suspense/loading fallbacks,
  optimized images, locally bundled variable font, streaming bounded API proxy,
  resilient browser requests, accessible recovery/dialog behavior, SEO files,
  and Core Web Vitals RUM plus a Chromium launch budget.
- Optional OpenTelemetry traces and metrics with a Collector baseline that
  removes sensitive attributes before export. Structured logs apply independent
  application and Fastify redaction.
- CI type/build/test/lint/security gates, tracked-secret scan, dependency audits,
  SHA-pinned workflow actions, SHA-tagged images, SBOM/provenance publication,
  and Dependabot coverage for npm, Docker, and GitHub Actions.

## External gates that block promotion

1. Provision paid/HA application, private PostgreSQL, and private Redis capacity;
   configure autoscaling, regional placement, quotas, and spend alerts.
2. Populate unique production secrets in the provider secret manager. Runtime
   receives only `DATABASE_URL`; the release job alone receives
   `MIGRATION_DATABASE_URL`. Rotate/remove bootstrap credentials after use.
3. Enable managed PITR and encrypted immutable off-site backups; record a
   checksum-verified restore and rollback drill with approved RPO/RTO.
4. Configure the production domain, DNS, HTTPS/TLS policy, HSTS validation,
   CDN/WAF/body limits, exact CORS origin, trusted proxy depth, and distributed
   abuse controls.
5. Deploy the OpenTelemetry Collector, configure the external exporter and
   retention policy, create dashboards/SLOs, and prove primary/backup alert
   delivery with synthetic incidents.
6. Configure and certify the approved Nepal SMS provider. Exercise valid,
   invalid, expired, reused, rate-limited, locked, and provider-failure OTP paths.
7. Apply production roles/migrations, run `npm run verify:database-role`, and
   retain the immutable release digest, migration manifest, SBOM, and provenance.
8. Run the full staging browser gate, authorization/store-isolation negatives,
   concurrency/load/soak test, dependency-failure test, graceful-shutdown test,
   post-deploy smoke, and rollback rehearsal.
9. Obtain named engineering, operations, security, product, privacy, and Nepal
   VAT/IRD approvals. Fiscal outputs remain provisional until professional signoff.

## Promotion sequence

1. Freeze an immutable release SHA/digest after required CI checks pass.
2. Back up the database and run the one-shot migration job with the migrator role.
3. Verify schema checksums and runtime least privilege.
4. Deploy the verified backend artifact and wait for `/api/health/ready` HTTP 200.
5. Configure Vercel `API_URL`, optional approved `IMAGE_CDN_URL`, and production
   environment variables; deploy the verified frontend commit/build.
6. Run browser, API, authorization, checkout, telemetry, alert, and rollback smoke
   tests against the production domain before shifting traffic.
7. Monitor error rate, latency, saturation, database/Redis health, OTP delivery,
   checkout failures, and Core Web Vitals during a staged rollout.

No secret value, customer identifier, phone, email, address, session token, OTP,
or payment payload may be attached to the evidence bundle.

## Cash POS pilot verification

The staff cash desk, shift count workflow, and atomic cash tender implementation are described in [POS_CASH_PILOT.md](POS_CASH_PILOT.md). Migration `053_pos_cash_tender`, local PostgreSQL transaction checks, and Chromium desktop/mobile cashier journeys passed. A witnessed cashier transaction and reconciled physical cash/stock are still required before staff use. This does not open customer checkout. The store's exact contact details, hours, delivery fees, approved catalogue, prices, physical stock, and signed policy text are still undefined; the policy approver role is admin, but a named approver and approved copy are still needed.
