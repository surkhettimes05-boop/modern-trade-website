import { randomUUID } from "node:crypto";
import { query } from "../../database/connection.js";
import { TransferService } from "../transferService.js";

test("store transfer moves stock once and records a reviewed receipt variance", async () => {
  const id = randomUUID();
  const organizationId = randomUUID();
  const fromStore = randomUUID();
  const toStore = randomUUID();
  const categoryId = randomUUID();
  const productId = randomUUID();
  const requester = randomUUID();
  const approver = randomUUID();
  const batchId = `TRANSFER-${id}`;
  await query(
    `INSERT INTO organizations (id, organization_name, country_code, default_currency_code,
       default_locale, default_timezone, tax_regime, status)
     VALUES ($1, $2, 'NP', 'NPR', 'en-NP', 'Asia/Kathmandu', 'IRD', 'ACTIVE')`,
    [organizationId, `Transfer ${id}`],
  );
  for (const storeId of [fromStore, toStore]) {
    await query(
      `INSERT INTO stores (id, name_en, address_en, phone, status, organization_id,
         country_code, currency_code, locale, timezone)
       VALUES ($1, $2, 'QA only', '9800000000', 'PUBLISHED', $3,
         'NP', 'NPR', 'en-NP', 'Asia/Kathmandu')`,
      [storeId, `Transfer ${storeId}`, organizationId],
    );
  }
  await query(
    `INSERT INTO categories (id, name_en, slug, status, published_at)
     VALUES ($1, 'Transfer QA', $2, 'PUBLISHED', NOW())`,
    [categoryId, `transfer-${id}`],
  );
  await query(
    `INSERT INTO products (id, sku, name_en, category_id, status, published_at)
     VALUES ($1, $2, 'Transfer QA rice', $3, 'PUBLISHED', NOW())`,
    [productId, `TRF-${id.slice(0, 20)}`, categoryId],
  );
  await query(
    `INSERT INTO batch_inventory (store_id, product_id, batch_id, expiry_date,
       quantity, cost)
     VALUES ($1, $2, $3, CURRENT_DATE + 180, 5, 80.00)`,
    [fromStore, productId, batchId],
  );

  const transfers = new TransferService();
  await expect(
    transfers.createTransferRequest({
      from_store_id: fromStore,
      to_store_id: fromStore,
      requested_by: requester,
      items: [
        { product_id: productId, batch_id: batchId, quantity_requested: 3 },
      ],
    }),
  ).rejects.toThrow("two different stores");
  const transfer = await transfers.createTransferRequest({
    from_store_id: fromStore,
    to_store_id: toStore,
    requested_by: requester,
    items: [
      { product_id: productId, batch_id: batchId, quantity_requested: 3 },
    ],
  });
  expect(transfer.status).toBe("REQUESTED");
  expect(
    (await transfers.getTransfers({ store_id: toStore })).some(
      (row) => row.id === transfer.id,
    ),
  ).toBe(true);
  expect(await transfers.getTransfers({ store_id: randomUUID() })).toEqual([]);
  expect(
    (await transfers.getSourceBatches(fromStore)).some(
      (row) => row.batch_id === batchId,
    ),
  ).toBe(true);
  const [line] = await transfers.getTransferItems(transfer.id);
  expect(line.quantity_requested).toBe(3);
  await expect(
    transfers.shipTransfer(transfer.id, requester, [
      { item_id: line.id, quantity_shipped: 3 },
    ]),
  ).rejects.toThrow("Only an approved transfer");
  await transfers.approveTransfer(transfer.id, approver);
  await expect(
    transfers.approveTransfer(transfer.id, approver),
  ).rejects.toThrow("Only a requested transfer");
  await query(
    `INSERT INTO batch_inventory (store_id, product_id, batch_id, expiry_date, quantity, cost)
     VALUES ($1, $2, $3, CURRENT_DATE - 1, 100, 80)`,
    [fromStore, productId, `EXPIRED-${id}`],
  );
  const reservationId = `RESERVED-${id}`;
  await query(
    `INSERT INTO stock_reservations (reservation_id, product_id, store_id, quantity, expires_at)
     VALUES ($1, $2, $3, 3, NOW() + INTERVAL '1 hour')`,
    [reservationId, productId, fromStore],
  );
  await expect(transfers.shipTransfer(transfer.id, requester, [
    { item_id: line.id, quantity_shipped: 3 },
  ])).rejects.toThrow("Insufficient unreserved stock for dispatch");
  await query("UPDATE stock_reservations SET status = 'CANCELLED' WHERE reservation_id = $1", [reservationId]);
  await transfers.shipTransfer(transfer.id, requester, [
    { item_id: line.id, quantity_shipped: 3 },
  ]);
  await transfers.shipTransfer(transfer.id, requester, [
    { item_id: line.id, quantity_shipped: 3 },
  ]);
  await expect(transfers.cancelTransfer(transfer.id)).rejects.toThrow(
    "A dispatched transfer cannot be cancelled",
  );
  expect(
    (
      await query(
        "SELECT quantity FROM batch_inventory WHERE store_id = $1 AND batch_id = $2",
        [fromStore, batchId],
      )
    ).rows[0].quantity,
  ).toBe("2.00");
  expect(
    (
      await query(
        "SELECT COUNT(*)::int AS count FROM inventory_transactions WHERE reference_id = $1 AND transaction_type = 'TRANSFER_OUT'",
        [transfer.id],
      )
    ).rows[0].count,
  ).toBe(1);

  await expect(
    transfers.receiveTransfer(transfer.id, requester, [
      { item_id: line.id, quantity_received: 2 },
    ]),
  ).rejects.toThrow("variance reason");
  const received = await transfers.receiveTransfer(transfer.id, requester, [
    {
      item_id: line.id,
      quantity_received: 2,
      variance_reason: "One bag missing on arrival",
    },
  ]);
  expect(received.status).toBe("VARIANCE");
  expect(
    (
      await transfers.receiveTransfer(transfer.id, requester, [
        {
          item_id: line.id,
          quantity_received: 2,
          variance_reason: "One bag missing on arrival",
        },
      ])
    ).status,
  ).toBe("VARIANCE");
  expect(
    (
      await query(
        "SELECT quantity FROM batch_inventory WHERE store_id = $1 AND batch_id = $2",
        [toStore, batchId],
      )
    ).rows[0].quantity,
  ).toBe("2.00");
  const ledger = await query(
    "SELECT transaction_type, COUNT(*)::int AS count, SUM(quantity)::text AS quantity FROM inventory_transactions WHERE reference_id = $1 AND reference_type = 'STORE_TRANSFER' GROUP BY transaction_type ORDER BY transaction_type",
    [transfer.id],
  );
  expect(ledger.rows).toMatchObject([
    { transaction_type: "TRANSFER_IN", count: 1, quantity: "2.00" },
    { transaction_type: "TRANSFER_OUT", count: 1, quantity: "-3.00" },
  ]);
  const variance = await query(
    "SELECT metadata FROM inventory_transfer_items WHERE transfer_id = $1",
    [transfer.id],
  );
  expect(variance.rows[0].metadata).toMatchObject({
    variance_quantity: 1,
    variance_reason: "One bag missing on arrival",
  });
  await transfers.resolveVariance(
    transfer.id,
    approver,
    "Investigated delivery shortage",
  );
  expect((await transfers.getTransfer(transfer.id))?.status).toBe("COMPLETED");
  expect(
    (
      await query("SELECT metadata FROM inventory_transfers WHERE id = $1", [
        transfer.id,
      ])
    ).rows[0].metadata.variance_resolution.reason,
  ).toBe("Investigated delivery shortage");
});
