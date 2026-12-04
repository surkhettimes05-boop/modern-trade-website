# Store transfer pilot

The staff route `/operations/transfers` loads its store selector from `/api/transfers/stores`, which derives authorized stores from the authenticated staff scope. Request and dispatch actions require `transfers.request`; approval, rejection, and shortage resolution require `transfers.approve`. The backend also checks store scope, staff authentication, and CSRF.

A request identifies a source and destination store, product, source batch, and whole-unit quantity. The source batch supplies expiry and unit cost. Approval must precede dispatch. Dispatch checks unreserved source stock and atomically records the batch deduction, `TRANSFER_OUT` inventory transaction, line quantities, and transfer status. Arrival records the actual count and atomically adds destination batch stock and `TRANSFER_IN` evidence. A short count needs a reason and leaves the transfer in `VARIANCE` until an approver records a resolution. Repeated dispatch or receipt does not move stock again. Only undispatched transfers may be cancelled.

Before store use, witness a physical dispatch and arrival count across two authorized stores, check batch/expiry labels and stock reservations, and sign the shortage investigation procedure. The separate public checkout gate remains closed.
