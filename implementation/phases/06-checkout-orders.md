# Phase 06 — Checkout and Order Lifecycle

## Objective

Deliver a complete COD-first customer purchase journey with correct stock and order state.

## Work packages

- [x] Customer identity and address selection foundation (OTP session + checkout address form)
- [x] Store and fulfillment validation
- [x] Delivery/pickup selection
- [x] Cart price and stock revalidation
- [ ] Promotions and loyalty redemption; deferred to loyalty/promotion contract hardening
- [x] COD eligibility boundary; COD-first checkout rejects unavailable stock and requires authenticated customer
- [x] Order review and confirmation
- [x] Stock reservation with expiry and release primitives
- [x] Database-backed concurrent checkout proof: distinct carts competing for the final stock create one order and never reserve beyond physical stock
- [x] Idempotent order submission
- [x] Enforced order state machine remains available for staff lifecycle transitions
- [x] Staff-entered counted COD cash at delivery or pickup completion, with amount checked against the order total
- [x] Separate store-scoped COD cash settlement recording with discrepancy reason and queue
- [x] Customer order list, detail, timeline, and cancellation
- [x] Customer support and return-request tickets, customer replies, and scoped staff review/reply/status UI
- [ ] Approved return/refund policy and financial settlement workflow
- [x] Store staff order queue, processing, dispatch, pickup, and delivery completion screen

## Acceptance gate

- [x] Authenticated customer can submit a COD order through `/checkout`.
- [x] Duplicate submissions with the same idempotency key return the existing order.
- [x] Checkout locks product/store keys transactionally and checks available stock before reservation.
- [x] Illegal lifecycle transitions are rejected and written transition events are available.
- [x] Customer order detail reads the same order/event records used by staff APIs.

Phase boundary: COD checkout, customer ownership, transactional price/stock validation, idempotency, reservations, order events, lifecycle-safe customer order views, cancellation, support-ticket requests and replies, basic staff fulfillment, and counted COD cash settlement are implemented. A return request is a staff review request only; it does not issue a refund. The disposable PostgreSQL journey now checks same-key retries and different-key competition for final stock. Promotions/loyalty redemption, approved return/refund settlement, a real cash handoff drill, and business-approved launch records remain release-gate follow-up work.

Delivery-zone effective and expiry dates are inclusive Nepal calendar days in serviceability quotes, service-area listings, and checkout readiness. A database timezone regression covers the boundary; operator-approved delivery coverage and fees are still required.

The app COD route requires an app bearer session; a website cookie cannot use the app path while the website checkout switch is closed. The app's separate production order flag still requires channel-specific launch review.
