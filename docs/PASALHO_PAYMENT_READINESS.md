# PASALHO payment readiness — 8 December 2026

## Verified repository audit

The website repository contains the Fastify backend and Next.js storefront.
The active Flutter app is maintained in the separate `modern-trade-app` repository
and its payment work is in draft PR #14. Both clients use the canonical backend checkout service. It calculates
prices and delivery fees on the server, records a separate `PENDING` payment
status, and uses a checkout idempotency key. COD collection and reconciliation
evidence already exist in migrations 040 and 050. The Founding 1000 flow was
not changed.

The older phase 4 payment engine contains eSewa and Khalti adapters, intent,
refund, webhook, and reconciliation code, plus append-only payment evidence.
The canonical migration manifest never included `phase4_payment_schema.sql`.
The live migration path instead creates older payment tables in
`expansion_phase2_schema.sql`; their required columns differ from the service's
queries. Migration 054 bridges that discrepancy without replacing historical
tables or discarding their data.
It is behind `ENABLE_ELECTRONIC_PAYMENTS`, which is rejected in production by
`validatePilotFeatureEnvironment`. The adapters are **not certified**: the
generic provider classes still contain placeholders; the new checkout flows use
`PaymentService` and official sandbox lookup contracts. Khalti's unsigned GET
return is never treated as proof of payment.
Provider refund and report APIs have not been validated for this merchant.

## Changes in this work

- Production website orders now require both `ENABLE_REAL_CUSTOMER_ORDERS=true`
  and the existing admin checkout switch and Google readiness. App orders
  already required the server flag. The flag must remain false until founder
  approval and launch certification.
- eSewa ePay v2 form and status checks use separate documented sandbox hosts;
  Khalti KPG-2 uses the documented `dev.khalti.com` sandbox host. A non-sandbox
  host is rejected by the payment service.
- NPR amounts are converted to integer paisa with decimal parsing. Unknown,
  ambiguous, partial-refund, and pending provider states cannot become paid.
- Electronic intents require an existing eligible order with matching store,
  customer, method, currency, pending payment status, and server total. Current
  COD orders cannot be used as electronic payment orders. Reusing an
  idempotency key with different intent details is rejected.
- eSewa signed callback payloads now require the documented field list, and an eSewa
  status lookup before completion. The status result must match amount, merchant
  code, transaction UUID, and reference. Khalti lookup requires matching pidx,
  amount in paisa, and a transaction ID for completion. Settled or refunded
  intents cannot be downgraded by later lookups. Invalid callbacks no longer
  reserve replay keys, and a failed verified callback may be retried. Khalti's
  returned hosted URL must point to its matching sandbox pidx.
- A daily electronic reconciliation without a certified provider report is
  labelled `PENDING_PROVIDER`, with no invented zero settlement or discrepancy.
- Migration 054 adds the missing payment service columns, webhook log table,
  and a unique active order/provider attempt guard. The service writes the
  older required fields as well. For electronic initiation, it reserves and
  commits a `PROCESSING` attempt under a per-order lock before any provider
  call. An uncertain network result keeps that attempt reserved for manual
  review; a retry cannot issue a second provider initiation.

These changes are code-level protections. **No live provider sandbox payment
was performed** because PASALHO merchant sandbox access is pending. No real
customer ordering or payments were enabled.

Backend type checking and all 70 backend test suites (434 tests) passed with
migration 054. The earlier production build, static security checks, and the
production dependency audit passed on the isolated branch. Lint completed with one pre-existing warning in
`creatorManagement.ts`. An end-to-end provider claim requires the live sandbox
matrix below; mocks are not proof of provider interoperability.

## December 8 checkout implementation

- The website and active Flutter app now offer COD by default and display only
  server-advertised electronic methods. Electronic checkout creates the same
  canonical priced order with `PENDING_PAYMENT` status, followed by a separately
  reserved provider intent. All methods share signed quote, address, stock,
  idempotency, and order ownership checks.
- Website and app payment screens support hosted eSewa form and Khalti link,
  provider status lookup, bounded retry, pending states, order history, and
  recovery after returning or reopening the app. Neither browser returns nor
  app callbacks can mark an order paid.
- Verified provider status, evidence, order payment status, and intent state
  update under database locks. Provider reference reuse cannot pay a different
  order. A paid order with expired stock remains in `PENDING_PAYMENT` for staff
  fulfillment review; retries are blocked after reservation expiry. Electronic
  reservations last 75 minutes to cover Khalti's documented one-hour link.
- Full refund *requests* are recorded idempotently with `REQUESTED` status,
  require staff refund capability and step-up MFA, and never call an uncertified
  provider endpoint. A subsequent provider-confirmed `FULL_REFUND` / `Refunded`
  lookup updates the intent and order to `REFUNDED`. Partial refund execution
  remains unavailable pending merchant contract and settlement rules.
- The staff sandbox preview has transaction search, status/provider filters,
  COD collections, reconciliation history, discrepancy counts, and refund
  request queue. Provider settlement reports remain `PENDING_PROVIDER` until
  an approved import contract is available.

Production `ENABLE_REAL_CUSTOMER_ORDERS` and `ENABLE_ELECTRONIC_PAYMENTS` remain
off; the latter is rejected outright in production. The Founding 1000 popup
was not modified. These branches remain draft PRs and have not been merged.

## Open implementation and certification work

1. Resolve `PROCESSING` attempts after uncertain provider initiation with
   merchant sandbox status lookup and support procedure. The code conservatively
   keeps the attempt reserved; it does not start a second charge.
2. Complete authorized refund execution after obtaining the merchant-specific
   refund method, wallet/bank refund fields, retry semantics, and settlement
   report format. Khalti publishes a refund API, but its response alone is not
   enough to claim an end-to-end refund workflow here. eSewa's public ePay v2
   page documents status `FULL_REFUND` and `PARTIAL_REFUND` but no merchant
   refund initiation endpoint.
3. Obtain provider settlement export format and build the audited import and
   matching procedure; until then reconciliation remains pending provider data.
4. Run end-to-end sandbox cases for success, mismatch, cancel, expiry,
   duplicate returns, concurrent attempts, outage, restart, refund, and COD
   collection across both clients. Obtain provider sign-off and founder launch
   approval before any production activation.

## Founder merchant checklist

- [ ] Register PASALHO with [eSewa merchant onboarding](https://merchant.esewa.com.np/)
  and [Khalti merchant signup](https://docs.khalti.com/getting-started/).
- [ ] Prepare the business registration certificate, PAN/VAT certificate,
  proprietor/director citizenship or authorized signatory documents, latest tax
  clearance where applicable, and a settlement bank account in the business
  name. eSewa's [entity-specific document list](https://blog.esewa.com.np/documents-required-esewa-merchant-api-integration)
  should be checked against PASALHO's legal form; ask Khalti for its current
  KYC list and transaction limits.
- [ ] Obtain eSewa merchant product code, merchant secret, UAT access,
  approved HTTPS success/failure origins, status lookup and refund/report
  contract, expiry rules, and settlement schedule. Keep secrets in backend
  hosting secrets only.
- [ ] Obtain Khalti sandbox and live merchant keys separately, approved
  return/website URLs, pidx lifetime, refund permissions and bank-versus-wallet
  requirements, report export format, settlement account details, fees,
  dispute process, and production transaction limits.
- [ ] Confirm which staff may request and approve refunds and who signs off
  daily reconciliation. Request representative test transactions and provider
  support contacts. Never use a live credential for development.

## Deployment and rollback

This work has not been deployed. Keep `ENABLE_REAL_CUSTOMER_ORDERS=false` and
`ENABLE_ELECTRONIC_PAYMENTS=false` on Render, and keep the admin website
checkout switch closed. On a test environment, deploy the backend and website
from a reviewed commit, leave production flags off, set sandbox credentials as
backend secrets, apply migration 054 with a database backup, and run the
payment test matrix. Before applying migration 054 to an existing environment,
check for duplicate active `(order_reference, provider)` rows; the unique
index intentionally rejects those until resolved.

For rollback, first set both server flags false and close the admin checkout
switch. Confirm `/api/public/checkout-status` returns `enabled: false`; then
redeploy the prior backend and website revisions. Do not delete payment audit
or order records during rollback. Reconcile any in-flight sandbox attempts
before retrying a test payment.

## Official provider references

- [eSewa ePay v2 signing, redirect and status](https://developer.esewa.com.np/pages/Epay)
- [Khalti KPG-2 initiation, callback, lookup and status](https://docs.khalti.com/khalti-epayment/)
- [Khalti refund API](https://docs.khalti.com/api/refund/)
