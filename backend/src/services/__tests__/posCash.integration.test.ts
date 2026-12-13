import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { posRoutes } from "../../routes/pos.js";
import { publicRoutes } from "../../routes/public.js";
import { loadCanonicalCartItems } from "../cartValidationService.js";
import { POSService } from "../posService.js";
import { ShiftService } from "../shiftService.js";

test("cash POS commits one tender and one stock issue, then reconciles the shift", async () => {
  const id = randomUUID();
  const organizationId = randomUUID();
  const storeId = randomUUID();
  const categoryId = randomUUID();
  const productId = randomUUID();
  const staffId = randomUUID();
  const sku = `POS-${id.slice(0, 20)}`;

  await query(
    `INSERT INTO organizations (id, organization_name, country_code, default_currency_code,
                                default_locale, default_timezone, tax_regime, status)
     VALUES ($1, $2, 'NP', 'NPR', 'en-NP', 'Asia/Kathmandu', 'IRD', 'ACTIVE')`,
    [organizationId, `Cash pilot ${id}`],
  );
  await query(
    `INSERT INTO stores (id, name_en, address_en, phone, status, organization_id,
                         country_code, currency_code, locale, timezone)
     VALUES ($1, $2, 'QA only', '9800000000', 'PUBLISHED', $3,
             'NP', 'NPR', 'en-NP', 'Asia/Kathmandu')`,
    [storeId, `Cash test ${id}`, organizationId],
  );
  await query(
    `INSERT INTO categories (id, name_en, slug, status, published_at)
     VALUES ($1, 'Cash test category', $2, 'PUBLISHED', NOW())`,
    [categoryId, `cash-test-${id}`],
  );
  await query(
    `INSERT INTO products (id, sku, name_en, category_id, status, published_at)
     VALUES ($1, $2, 'Cash test rice', $3, 'PUBLISHED', NOW())`,
    [productId, sku, categoryId],
  );
  await query(
    `INSERT INTO product_prices (product_id, store_id, price, currency_code, active, valid_from)
     VALUES ($1, $2, 125.50, 'NPR', TRUE, NOW() - INTERVAL '1 day')`,
    [productId, storeId],
  );
  await query(
    `INSERT INTO batch_inventory (store_id, product_id, batch_id, expiry_date, quantity, unit_cost,
                                  total_cost, received_date)
     VALUES ($1, $2, $3, CURRENT_DATE + 180, 5, 80.00, 400.00, CURRENT_DATE)`,
    [storeId, productId, `BATCH-${id}`],
  );
  await query(
    `INSERT INTO batch_inventory (store_id, product_id, batch_id, expiry_date, quantity, unit_cost,
                                  total_cost, received_date)
     VALUES ($1, $2, $3, CURRENT_DATE - 1, 7, 80.00, 560.00, CURRENT_DATE - 2)`,
    [storeId, productId, `EXPIRED-${id}`],
  );
  const app = Fastify();
  await app.register(posRoutes, { prefix: "/api/pos" });
  await app.register(publicRoutes, { prefix: "/api/public" });
  try {
    const catalog = await app.inject({ method: "GET", url: `/api/pos/catalog?store_id=${storeId}` });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json()).toMatchObject([
      { id: productId, name: "Cash test rice", unit_price: "125.50", available_quantity: 5 },
    ]);
    const publicCatalog = await app.inject({ method: "GET", url: "/api/public/products" });
    expect(publicCatalog.statusCode).toBe(200);
    expect(publicCatalog.json().find((product: { id: string }) => product.id === productId))
      .toMatchObject({ available_quantity: 5, availability_status: "AVAILABLE" });
    const cart = await loadCanonicalCartItems({ query }, storeId, [{ product_id: productId, quantity: 6 }]);
    expect(cart[0]).toMatchObject({ available_quantity: 5, status: "CHANGES_REQUIRED", validated_quantity: 5 });
  } finally {
    await app.close();
  }

  const shifts = new ShiftService();
  const pos = new POSService();
  const shift = await shifts.openShift({ store_id: storeId, opened_by: staffId, opening_cash: 100 });
  await expect(shifts.openShift({ store_id: storeId, opened_by: staffId, opening_cash: 0 }))
    .rejects.toThrow("already exists");
  const sale = await pos.createSale({
    sale_number: `SALE-${id}`, store_id: storeId, total_amount: 1,
    currency: "NPR", payment_method: "CASH", created_by: staffId,
    idempotency_key: `pos-${id}`,
    items: [{ product_id: productId, quantity: 2, unit_price: 1, line_total: 2 }],
  });
  expect(sale.sale_status).toBe("DRAFT");
  expect((await pos.getSale(sale.sale_id)).total_amount).toBe("251.00");
  await expect(pos.updateSaleStatus(sale.sale_id, "COMPLETED", staffId, 200))
    .rejects.toThrow("less than the sale total");
  expect((await query("SELECT COUNT(*)::int AS count FROM tenders WHERE sale_id = $1", [sale.sale_id])).rows[0].count).toBe(0);

  await pos.updateSaleStatus(sale.sale_id, "COMPLETED", staffId, 300);
  await pos.updateSaleStatus(sale.sale_id, "COMPLETED", staffId, 300);
  const completed = await pos.getSale(sale.sale_id);
  expect(completed).toMatchObject({ sale_status: "COMPLETED", shift_id: shift.id, total_amount: "251.00" });
  expect((await pos.getSaleByNumber(`SALE-${id}`)).tenders).toHaveLength(1);
  expect(completed.tenders).toMatchObject([
    { tender_type: "CASH", amount: "251.00", cash_received: "300.00", change_amount: "49.00" },
  ]);
  const stock = await query("SELECT quantity FROM batch_inventory WHERE store_id = $1 AND product_id = $2", [storeId, productId]);
  expect(stock.rows.map((row) => Number(row.quantity)).sort((a, b) => a - b)).toEqual([3, 7]);
  expect((await query("SELECT quantity FROM batch_inventory WHERE store_id = $1 AND product_id = $2 AND batch_id = $3", [storeId, productId, `EXPIRED-${id}`])).rows[0].quantity).toBe("7.00");
  const issues = await query(
    "SELECT COUNT(*)::int AS count, SUM(quantity)::text AS quantity FROM inventory_transactions WHERE reference_id = $1 AND reference_type = 'CASH_POS'",
    [sale.sale_id],
  );
  expect(issues.rows[0]).toMatchObject({ count: 1, quantity: "-2.00" });
  const overStockSale = await pos.createSale({
    sale_number: `EXPIRED-STOCK-${id}`, store_id: storeId, total_amount: 1,
    currency: "NPR", payment_method: "CASH", created_by: staffId,
    idempotency_key: `expired-stock-${id}`,
    items: [{ product_id: productId, quantity: 4, unit_price: 1, line_total: 4 }],
  });
  await expect(pos.updateSaleStatus(overStockSale.sale_id, "COMPLETED", staffId, 600))
    .rejects.toThrow("Insufficient unreserved stock");
  expect((await query("SELECT COUNT(*)::int AS count FROM tenders WHERE sale_id = $1", [overStockSale.sale_id])).rows[0].count).toBe(0);
  await query(
    "INSERT INTO store_product_availability (store_id, product_id, availability_status) VALUES ($1, $2, 'AVAILABLE')",
    [storeId, productId],
  );
  await query("UPDATE batch_inventory SET quantity = 0 WHERE store_id = $1 AND product_id = $2 AND batch_id = $3", [
    storeId, productId, `BATCH-${id}`,
  ]);
  const soldOutApp = Fastify();
  await soldOutApp.register(publicRoutes, { prefix: "/api/public" });
  try {
    const soldOut = await soldOutApp.inject({ method: "GET", url: "/api/public/products" });
    expect(soldOut.json().find((product: { id: string }) => product.id === productId))
      .toMatchObject({ available_quantity: 0, availability_status: "OUT_OF_STOCK" });
  } finally {
    await soldOutApp.close();
  }
  await expect(pos.voidSale(sale.sale_id, staffId, "After payment"))
    .rejects.toThrow("Only unpaid draft sales");

  const closed = await shifts.closeShift(shift.id, { closed_by: staffId, closing_cash: 400 });
  expect(closed).toMatchObject({ status: "CLOSED", expected_cash: "351.00", cash_variance: "49.00" });
  await expect(shifts.voidShift(shift.id)).rejects.toThrow("Only an open shift");
});
