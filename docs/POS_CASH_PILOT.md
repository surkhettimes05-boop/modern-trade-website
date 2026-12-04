# Cash POS pilot implementation and release gate

The staff cash desk at `/operations/pos` is scoped to the signed-in staff member's assigned store and the `pos.execute` capability. `/operations/shifts` requires `shifts.manage`. The mobile staff header links to both permitted workflows.

The cashier searches published, currently priced products with visible unreserved stock, creates a draft with an idempotency key, then counts cash against the server-calculated draft total. An interrupted draft can be reopened in the same browser tab. Completion requires an open store shift and sufficient unreserved stock. Cashiers may read the open shift, while opening and closing it require `shifts.manage`. The backend commits the cash tender, change, batch issues, shift totals, and sale status in one database transaction. Repeating a completed request reads the tender and does not post a second issue. A draft can be voided with a reason; completed sales cannot be voided in this pilot because returns and refunds are deferred. The printable cash receipt displays sale items, collected cash, and change.

Migration `053_pos_cash_tender` adds the sale-to-shift link and tender evidence fields. Backend readiness requires it. The web checkout gate remains closed. Staff POS access does not imply that public checkout, physical store service, or payment processing is launched.

## Verification before cashier use

1. Run the migration with the migrator role and verify `/api/health/ready` and runtime role posture.
2. Assign one store and the appropriate capabilities to a named staff account. Open one shift with counted opening cash.
3. Reconcile the physical product count and current NPR price in the admin catalogue. Create a low-value draft, try insufficient cash and insufficient stock, then complete with counted cash. Check tender, change, stock issue, shift sales, and receipt against the same sale ID. Retry completion and confirm no duplicate movements.
4. Close the shift with counted cash and record the expected amount and variance. Review the tender reconciliation report.
5. Attach the named operator's approval and the run evidence. Do not enable public checkout until the separately documented launch record, delivery, catalogue, stock, policy, and COD gates are approved.

Local verification on 2026-12-04 passed the POS and shift unit tests, the disposable PostgreSQL migration and cash transaction test, and the mocked cashier journey on Chromium desktop and mobile. The database test confirms sale, tender, change, stock issue, retry, and closing variance against the same sale ID. These local checks do not replace a witnessed transaction with reconciled physical cash and stock in the intended store.
