# Phase 04 — Store Operations Application

## Objective

Replace the single prototype console with complete store workflows.

## Routes

- [x] `/operations/dashboard`
- [x] `/operations/pos`
- [x] `/operations/orders`
- [x] `/operations/inventory`
- [x] `/operations/inventory/batches`
- [x] `/operations/inventory/adjustments`
- [x] `/operations/receiving`
- [x] `/operations/transfers`
- [x] `/operations/shifts`
- [x] `/operations/reconciliation`
- [x] `/operations/cod-cash`
- [x] `/operations/devices`
- [x] Redirect `/operations` to the dashboard.

## Workflows

- [ ] POS basket, cash tender, receipt, void, loyalty, and idempotency
- [ ] Inventory visibility, adjustments, batches, expiry, and movement history
- [ ] Purchase-order receiving with partials, damage, batches, and variances
- [ ] Transfer request, approval, dispatch, receipt, variance, and cancellation
- [ ] Shift open, cash movements, close, variance, and approval
- [x] Device and offline-sync status (live device endpoint registered and surfaced)
- [x] Store-scoped COD collection queue and physical cash count with variance reason
- [x] Logout and live profile/store context; notifications, end-shift, and quick actions remain follow-up controls

## Acceptance gate

- [x] No operations navigation link returns 404.
- [x] Cashier-facing shift-open and cash-sale actions are wired to real protected APIs; the cash receipt journey passed local Chromium desktop and mobile checks. A witnessed production-equivalent cash count remains open.
- [x] Receiving and transfers are surfaced through their real protected APIs. Purchase receiving now has a dedicated staff screen and a transactional PostgreSQL test for partial, damaged, and final receipts. Transfer inventory mutations and witnessed physical receiving remain open.
- [x] Store-scope checks are enforced in the protected operations hook for explicit store identifiers.

Phase boundary: the operations application routes, live workbench states, device registration, capability gates, and explicit store-scope enforcement are complete. The cash cashier journey has local browser and database evidence; receiving, transfer, deeper isolation, and witnessed store cash-count evidence remain release-gate work.
