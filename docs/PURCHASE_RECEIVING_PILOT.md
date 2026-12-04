# Purchase receiving pilot

The staff route `/operations/receiving` works only for an assigned store and staff with `procurement.read`; mutations require `procurement.manage`. It uses approved purchase orders in `SENT`, `ACKNOWLEDGED`, or `PARTIAL_RECEIVED` state. A receipt records delivered, accepted, and rejected quantities per purchase-order line. Accepted stock requires a batch ID, expiry date, and passed quality check. Rejected stock requires a discrepancy note. Over-receipt requires an `OVERAGE` discrepancy.

Completing a receipt locks its parent purchase order, checks its line items, and atomically posts batch stock, `PURCHASE_RECEIPT` inventory transactions, purchase-order received totals, and receipt status. A completed receipt is idempotent on retry. Only an open receipt can be cancelled or edited. Direct edits to purchase-order received totals and status are rejected by the old endpoints.

Before a store uses this flow, a manager should witness a receipt against physical stock, confirm batch and expiry labels, count damaged stock separately, and compare the inventory transaction to the supplier delivery document. The website checkout switch remains closed until the separate public launch evidence is approved.
