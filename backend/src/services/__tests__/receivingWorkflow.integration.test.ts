import { randomUUID } from "node:crypto";
import { query } from "../../database/connection.js";
import { ReceivingService } from "../receivingService.js";
import { PurchaseOrderService } from "../purchaseOrderService.js";

test("purchase receiving posts accepted stock once and tracks partials and damage", async () => {
  const id = randomUUID();
  const organizationId = randomUUID();
  const storeId = randomUUID();
  const supplierId = randomUUID();
  const categoryId = randomUUID();
  const productId = randomUUID();
  const poId = randomUUID();
  const poItemId = randomUUID();
  const actor = randomUUID();
  await query(
    `INSERT INTO organizations (id, organization_name, country_code, default_currency_code,
       default_locale, default_timezone, tax_regime, status)
     VALUES ($1, $2, 'NP', 'NPR', 'en-NP', 'Asia/Kathmandu', 'IRD', 'ACTIVE')`,
    [organizationId, `Receiving ${id}`],
  );
  await query(
    `INSERT INTO stores (id, name_en, address_en, phone, status, organization_id,
       country_code, currency_code, locale, timezone)
     VALUES ($1, $2, 'QA only', '9800000000', 'PUBLISHED', $3,
       'NP', 'NPR', 'en-NP', 'Asia/Kathmandu')`,
    [storeId, `Receiving ${id}`, organizationId],
  );
  await query(
    `INSERT INTO categories (id, name_en, slug, status, published_at)
     VALUES ($1, 'Receiving QA', $2, 'PUBLISHED', NOW())`,
    [categoryId, `receiving-${id}`],
  );
  await query(
    `INSERT INTO products (id, sku, name_en, category_id, status, published_at)
     VALUES ($1, $2, 'Receiving QA rice', $3, 'PUBLISHED', NOW())`,
    [productId, `REC-${id.slice(0, 20)}`, categoryId],
  );
  await query(
    `INSERT INTO suppliers (id, supplier_code, supplier_name, status, approval_status)
     VALUES ($1, $2, 'Receiving QA supplier', 'ACTIVE', 'APPROVED')`,
    [supplierId, `SUP-${id.slice(0, 20)}`],
  );
  await query(
    `INSERT INTO purchase_orders (id, po_number, supplier_id, store_id,
       subtotal, total_amount, approval_status, status)
     VALUES ($1, $2, $3, $4, 400, 400, 'PENDING', 'DRAFT')`,
    [poId, `PO-${id}`, supplierId, storeId],
  );
  await query(
    `INSERT INTO purchase_order_items (id, po_id, product_id, product_name,
       quantity_ordered, unit_price, line_total, line_total_with_tax)
     VALUES ($1, $2, $3, 'Receiving QA rice', 5, 80, 400, 400)`,
    [poItemId, poId, productId],
  );

  const service = new ReceivingService();
  await expect(service.createReceiving({
    po_id: poId, supplier_id: supplierId, store_id: storeId, received_by: actor,
  })).rejects.toThrow("not approved");
  const purchasing = new PurchaseOrderService();
  expect((await purchasing.approvePurchaseOrder(poId, actor)).status).toBe("SENT");
  await expect(purchasing.approvePurchaseOrder(poId, actor)).rejects.toThrow("pending draft");
  const receipt = await service.createReceiving({
    po_id: poId,
    supplier_id: supplierId,
    store_id: storeId,
    received_by: actor,
  });
  const first = await service.addReceivingItem({
    receiving_id: receipt.id,
    po_item_id: poItemId,
    product_id: productId,
    quantity_ordered: 99,
    quantity_received: 3,
    quantity_accepted: 2,
    quantity_rejected: 1,
    batch_id: `REC-BATCH-${id}`,
    expiry_date: new Date("2027-09-01"),
    unit_price: 1,
    discrepancy_type: "DAMAGED",
    discrepancy_quantity: 1,
    discrepancy_notes: "One damaged bag",
  });
  expect(first.quantity_ordered).toBe(5);
  expect(first.unit_price).toBe("80.00");
  await service.performQualityCheck(first.id, {
    quality_check_status: "PASSED",
    quality_checked_by: actor,
  });
  await service.completeReceiving(receipt.id);
  await service.completeReceiving(receipt.id);
  await expect(service.cancelReceiving(receipt.id)).rejects.toThrow(
    "Only an open receipt",
  );
  expect(
    (
      await query(
        "SELECT quantity_received FROM purchase_order_items WHERE id = $1",
        [poItemId],
      )
    ).rows[0].quantity_received,
  ).toBe(2);
  expect(
    (await query("SELECT status FROM purchase_orders WHERE id = $1", [poId]))
      .rows[0].status,
  ).toBe("PARTIAL_RECEIVED");
  expect(
    (
      await query(
        "SELECT quantity FROM batch_inventory WHERE store_id = $1 AND batch_id = $2",
        [storeId, `REC-BATCH-${id}`],
      )
    ).rows[0].quantity,
  ).toBe("2.00");
  const evidence = await query(
    "SELECT COUNT(*)::int AS count, SUM(quantity)::text AS quantity FROM inventory_transactions WHERE reference_id = $1 AND reference_type = 'PURCHASE_RECEIPT'",
    [receipt.id],
  );
  expect(evidence.rows[0]).toMatchObject({ count: 1, quantity: "2.00" });

  const second = await service.createReceiving({
    po_id: poId,
    supplier_id: supplierId,
    store_id: storeId,
    received_by: actor,
  });
  const finalItem = await service.addReceivingItem({
    receiving_id: second.id,
    po_item_id: poItemId,
    product_id: productId,
    quantity_ordered: 5,
    quantity_received: 3,
    quantity_accepted: 3,
    batch_id: `REC-BATCH-${id}`,
    expiry_date: new Date("2027-09-01"),
  });
  await service.performQualityCheck(finalItem.id, {
    quality_check_status: "PASSED",
    quality_checked_by: actor,
  });
  await service.completeReceiving(second.id);
  expect(
    (await query("SELECT status FROM purchase_orders WHERE id = $1", [poId]))
      .rows[0].status,
  ).toBe("RECEIVED");
  expect(
    (
      await query(
        "SELECT quantity FROM batch_inventory WHERE store_id = $1 AND batch_id = $2",
        [storeId, `REC-BATCH-${id}`],
      )
    ).rows[0].quantity,
  ).toBe("5.00");
});
