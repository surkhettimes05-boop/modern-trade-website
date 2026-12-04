# Implementation Status

## Current update — 2026-12-04

Phase 11 production release gate is **IN PROGRESS**. The public preview is live at `www.khaacho.com`, while website COD checkout remains closed. The latest engineering slice adds idempotent guest-to-customer cart merge, immediate sign-in session refresh, authenticated cart persistence, and a retry path for interrupted saves. A production probe found and corrected the frontend checkout allowlist so the merge endpoint can pass through when the backend checkout switch is enabled; the closed preview still blocks the mutation. The prior store readiness slice added a scoped, audited store editor and seven-day hours and non-placeholder copy checks. The historical phase table below records earlier development status, not current production approval.

Staff browser session handling now revalidates on tab focus, admin or operations route changes, and a visible-tab interval. Desktop and mobile tests verify missing and expired session redirects, forbidden states, and safe post-login destinations. Server-side authorization remains the enforcement boundary.

Admin record details now offer a capability-gated audit-history drawer. The backend applies an exact entity ID filter within the actor's existing audit scope; desktop and mobile tests cover the drawer and keyboard return focus.

Admin destructive actions now use a keyboard-accessible confirmation dialog. Order cancellation requires a reason, checkout switching requires the exact action phrase, and creator settlement recording requires the creator code after the external payment reference is entered. These UI safeguards supplement the existing backend gates; they do not approve production checkout.

Remaining release evidence: operator-confirmed address/hours and catalogue/physical stock, delivery zones and fees, approved legal policies, Google sign-in, a real COD order through fulfilment and cash/inventory reconciliation, restore/rollback and monitoring evidence, and named business/security/tax approvals. Do not open checkout until these are recorded.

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
| 05 Storefront | COMPLETE WITH RISKS | Backend-authoritative catalog/pricing/availability, store selection, real product/category/search surfaces, persistent browser and authenticated carts, idempotent login merge, and server-side cart revalidation implemented; wishlist APIs and broader browser/E2E coverage remain |
| 06 Checkout/orders | COMPLETE WITH RISKS | Authenticated COD checkout, idempotency, transactional price/stock validation, reservations, order events, customer order history/detail/cancellation, and lifecycle boundary implemented; promotions, returns/support, staff fulfillment, and browser/concurrency verification remain |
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
