import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { query } from "../../database/connection.js";
import { BrowserCartMergeError, ShoppingCartService } from "../shoppingCartService.js";

test("browser cart merges once, keeps customer items, and rejects reused sources", async () => {
  await query(await readFile("../database/development_seed.sql", "utf8"));
  const [customer, store, products] = await Promise.all([
    query("SELECT id FROM customers WHERE phone_normalized = '9812345678'"),
    query("SELECT id FROM stores WHERE name_en = 'Pasalho Birendranagar'"),
    query("SELECT id, sku FROM products WHERE sku IN ('RICE-5KG', 'OIL-1L')"),
  ]);
  const customerId = customer.rows[0].id as string;
  const storeId = store.rows[0].id as string;
  const riceId = products.rows.find((row) => row.sku === "RICE-5KG")!.id as string;
  const oilId = products.rows.find((row) => row.sku === "OIL-1L")!.id as string;
  const service = new ShoppingCartService();
  const existing = await service.getOrCreateCart({ customer_id: customerId, store_id: storeId });
  await service.replaceItems(existing.id, customerId, [{ product_id: riceId, quantity: 2 }]);
  const sourceId = randomUUID();
  const input = { customerId, storeId, sourceId, items: [
    { product_id: riceId, quantity: 1 }, { product_id: oilId, quantity: 1 },
  ] };
  const first = await service.mergeBrowserCart(input);
  expect(first).toMatchObject({ cart_id: existing.id, merged: true });
  expect(new Map(first.items.map((item) => [item.product_id, item.quantity]))).toEqual(new Map([[riceId, 3], [oilId, 1]]));
  const replay = await service.mergeBrowserCart({ ...input, items: [...input.items].reverse() });
  expect(replay).toMatchObject({ cart_id: existing.id, merged: false });
  expect(new Map(replay.items.map((item) => [item.product_id, item.quantity]))).toEqual(new Map([[riceId, 3], [oilId, 1]]));
  await expect(service.mergeBrowserCart({ ...input, items: [{ product_id: riceId, quantity: 9 }] }))
    .rejects.toMatchObject({ code: "SOURCE_REUSED" } satisfies Partial<BrowserCartMergeError>);
  await expect(service.mergeBrowserCart({ ...input, customerId: randomUUID() }))
    .rejects.toMatchObject({ code: "SOURCE_REUSED" } satisfies Partial<BrowserCartMergeError>);

  const stock = await query("SELECT quantity FROM batch_inventory WHERE store_id = $1 AND product_id = $2 LIMIT 1", [storeId, oilId]);
  await query("UPDATE batch_inventory SET quantity = 0 WHERE store_id = $1 AND product_id = $2", [storeId, oilId]);
  try {
    await expect(service.mergeBrowserCart({ ...input, sourceId: randomUUID(), items: [{ product_id: oilId, quantity: 1 }] }))
      .rejects.toMatchObject({ code: "CART_REVIEW_REQUIRED" } satisfies Partial<BrowserCartMergeError>);
    const persisted = await service.getCartItems(existing.id);
    expect(new Map(persisted.map((item) => [item.product_id, item.quantity]))).toEqual(new Map([[riceId, 3], [oilId, 1]]));
  } finally {
    await query("UPDATE batch_inventory SET quantity = $1 WHERE store_id = $2 AND product_id = $3", [stock.rows[0].quantity, storeId, oilId]);
  }
}, 20_000);
