# Pasalho website launch checklist

Status: **NOT READY** (2026-12-06). The public site is a browse-only preview. Public hotfix #183 closed the Founding signup invitation while its privacy text awaits approval. Website COD checkout stays closed until the [release gate](../implementation/RELEASE_GATE.md) has evidence and named approval. This checklist is for the Nepal/NPR, Google-sign-in, COD customer and cash POS pilot; it does not authorize electronic payments or refunds.

## Ownership and business records

- [ ] Name the store, catalogue, delivery, policy, tax, security, and operations owners. Record a signer and reviewable evidence reference for each of the nine checkout approvals in the admin panel.
- [ ] Verify the exact Birendranagar address, phone, directions, pickup arrangement, and seven-day hours with the operator. The operator reported these details are currently undefined.
- [ ] Approve delivery wards, coverage, fees, and service rules; test an included and excluded address.
- [ ] Approve each published SKU, pack, description, image, NPR price, and batch count against physical stock. Decide how undated and current-day expiry batches are handled.
- [ ] Have the admin approve actual privacy, terms, returns, COD, and delivery text. Obtain a named Nepal tax/IRD review before publishing fiscal claims. A return-review ticket does not approve a refund.
- [ ] Before enabling `NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED`, have the admin approve the Founding 1000 offer, Tally signup data handling, and a published privacy notice that covers that collection. Keep the invitation off while the current privacy page is only a status notice.

## Database and backend

- [ ] Identify the actual StoreSync production database and its runtime and migration roles through the provider's access controls. The connected pasalho-lite Neon projects have a different schema and cannot establish StoreSync migration state.
- [ ] Take a durable, restorable backup and record its location, checksum, and recovery owner. Test a restore in a production-equivalent environment before a production migration.
- [ ] Inspect public.schema_migrations against backend/src/database/migrations.json, including 053_pos_cash_tender, 054_web_checkout_release_approvals, and 055_app_checkout_release_identity. Resolve checksum or schema drift with the database owner; do not mark migrations applied by hand.
- [ ] Run the canonical one-shot migration job with MIGRATION_DATABASE_URL, the matching DATABASE_MIGRATION_ROLE, and an explicit durable DATABASE_BACKUP_DIR. Confirm its nonempty archive can be listed and perform a separate restore drill. Rerun the job to verify idempotency. With the least-privilege runtime role, run npm run verify:migrations and npm run verify:database-role from the built backend.
- [ ] After the one-shot job, remove MIGRATION_DATABASE_URL, DATABASE_BACKUP_URL, and BOOTSTRAP_ADMIN_PASSWORD from the Render web service; verify RUN_DEPLOY_MIGRATIONS_ON_START is not true. The connected service currently lists these variable names, though the connector cannot show their values.
- [ ] Deploy a reviewed immutable backend build. Observe a new instance returning /api/health/ready HTTP 200 and no unresolved database, migration, or Redis warning. The 2026-12-04 Render rollout of 36aaebf failed readiness; the older live instance's 200 does not certify the new code.
- [ ] Verify HTTPS, CORS, secure cookies, proxy trust, CSRF, secret management, rate limits, logs, and error monitoring without putting credentials or customer data in the evidence bundle.

## Customer and store journeys

- [ ] Verify production Google/Firebase domain configuration, real sign-in and sign-out, session refresh, cross-customer denial, and CSRF behavior. SMS/OTP is not the pilot identity path.
- [ ] Review native app ordering separately if it will launch: confirm both production settings, real OTP provider, app identity signoff, all shared business and operations signoffs, and a real app order journey. Key-name inventory alone is not proof of values or approval.
- [ ] Verify the reviewed frontend and backend expose the same catalogue, price, stock, and checkout status. Run desktop/mobile navigation, accessibility, metadata, and product 404 checks against a preview with representative nonproduction catalogue data; the present Vercel previews have no backend catalogue connection.
- [ ] Test one real low-value COD order from Google sign-in and cart through quote, stock reservation, staff fulfillment, counted cash, settlement, inventory issue, customer tracking, and support. Check cancellation and a denied cross-store action.
- [ ] Witness purchase receiving, transfer variance, POS cash tender and shift close, and physical cash and stock reconciliation. Record the operator's signoff.
- [ ] Prove backup/restore, application rollback, alert delivery, and log-retention drills with named owners. Retain the immutable release SHA, CI checks, browser results, and drill evidence.

## Promotion decision

- [ ] Confirm all nine admin checkout approvals have genuine evidence and named signers. Recheck the [release gate](../implementation/RELEASE_GATE.md) and record final business, security, operations, and tax authorization.
- [ ] Open website checkout explicitly only after every gate passes. Verify /api/public/checkout-status becomes enabled: true, run a controlled production order, and monitor errors, stock, cash, and customer support during rollout.
- [ ] Keep electronic payments and deferred refund features disabled until their own provider, policy, and reconciliation certification is complete.

For migration sequence and recovery commands, use [deployment instructions](../implementation/DEPLOYMENT.md) and the [production recovery runbook](PRODUCTION_RECOVERY_RUNBOOK.md). Do not use the historical OTP and migration-050 instructions from older assessments as the current launch procedure.
