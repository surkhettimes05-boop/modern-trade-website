import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { preHandler } from "../../middleware/authentication.js";
import { adminRoutes } from "../admin.js";

const ownStoreId = randomUUID();
const otherStoreId = randomUUID();
const productId = randomUUID();
const existingProductId = randomUUID();

describe("admin catalog scope", () => {
  const app = Fastify();
  let scopeType = "STORE";
  let capabilities = ["catalog.read", "catalog.write"];
  let authenticate: jest.SpyInstance;

  beforeAll(async () => {
    await query(
      `INSERT INTO stores (id, name_en, address_en, phone)
       VALUES ($1, 'Catalog scope A', 'A', '9800000011'),
              ($2, 'Catalog scope B', 'B', '9800000012')`,
      [ownStoreId, otherStoreId],
    );
    await query(
      "INSERT INTO products (id, sku, name_en) VALUES ($1, $2, 'Scoped stock test')",
      [existingProductId, `SCOPE-${existingProductId.slice(0, 8)}`],
    );
    await query(
      `INSERT INTO batch_inventory (store_id, product_id, batch_id, quantity)
       VALUES ($1, $3, 'OWN', 3), ($2, $3, 'OTHER', 7)`,
      [ownStoreId, otherStoreId, existingProductId],
    );
    authenticate = jest.spyOn(preHandler, "authenticate").mockImplementation(async (request) => {
      (request as typeof request & { user: unknown }).user = {
        id: randomUUID(),
        roleKey: "head_office_admin",
        capabilities,
        scopeType,
        scopeStoreIds: [ownStoreId],
      };
    });
    app.setErrorHandler(errorHandler);
    await app.register(adminRoutes, { prefix: "/api/admin" });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    authenticate?.mockRestore();
    await query("DELETE FROM batch_inventory WHERE product_id = $1", [existingProductId]);
    await query("DELETE FROM products WHERE id = $1", [existingProductId]);
    await query("DELETE FROM stores WHERE id = ANY($1::uuid[])", [[ownStoreId, otherStoreId]]);
  });

  beforeEach(() => {
    scopeType = "STORE";
    capabilities = ["catalog.read", "catalog.write"];
  });

  it("denies a scoped admin creating a shared product", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/admin/products",
      payload: { sku: "SCOPED-CREATE", name_en: "Scoped test product" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("denies scoped category creation and editing", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/api/admin/categories",
      payload: { name_en: "Shared category", slug: "shared-category" },
    });
    const edit = await app.inject({
      method: "PUT",
      url: `/api/admin/categories/${randomUUID()}`,
      payload: { name_en: "Changed category" },
    });
    expect(create.statusCode).toBe(403);
    expect(edit.statusCode).toBe(403);
  });

  it.each(["preview", "commit"])("denies a scoped admin importing shared products via %s", async (action) => {
    const response = await app.inject({
      method: "POST",
      url: `/api/admin/products/import/${action}`,
      payload: { rows: [{ sku: "SCOPED-IMPORT", name_en: "Scoped test product" }], store_id: ownStoreId },
    });
    expect(response.statusCode).toBe(403);
  });

  it("denies a scoped admin changing shared product fields even with an authorized store ID", async () => {
    const response = await app.inject({
      method: "PUT",
      url: `/api/admin/products/${productId}`,
      payload: { name_en: "Changed everywhere", store_id: ownStoreId },
    });
    expect(response.statusCode).toBe(403);
  });

  it("denies a scoped admin writing a global price by omitting store ID", async () => {
    const response = await app.inject({
      method: "PUT",
      url: `/api/admin/products/${productId}`,
      payload: { price: 99 },
    });
    expect(response.statusCode).toBe(403);
  });

  it("denies an out-of-scope store price", async () => {
    const response = await app.inject({
      method: "PUT",
      url: `/api/admin/products/${productId}`,
      payload: { price: 99, store_id: otherStoreId },
    });
    expect(response.statusCode).toBe(403);
  });

  it("does not treat system.manage as a grant to another store", async () => {
    capabilities = ["system.manage", "catalog.write"];
    const response = await app.inject({
      method: "PUT",
      url: `/api/admin/products/${productId}`,
      payload: { price: 99, store_id: otherStoreId },
    });
    expect(response.statusCode).toBe(403);
  });

  it("shows only the scoped store's stock on product detail without a store filter", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/admin/products/${existingProductId}`,
    });
    expect(response.statusCode).toBe(200);
    expect(Number(response.json().stock)).toBe(3);

    scopeType = "GLOBAL";
    const globalResponse = await app.inject({
      method: "GET",
      url: `/api/admin/products/${existingProductId}`,
    });
    expect(globalResponse.statusCode).toBe(200);
    expect(Number(globalResponse.json().stock)).toBe(10);
  });

  it("allows an authorized store price through the scope guard", async () => {
    const response = await app.inject({
      method: "PUT",
      url: `/api/admin/products/${productId}`,
      payload: { price: 99, store_id: ownStoreId },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "Product not found" });
  });

  it("allows global admins through the shared-catalog guard", async () => {
    scopeType = "GLOBAL";
    const response = await app.inject({
      method: "PUT",
      url: `/api/admin/products/${productId}`,
      payload: { name_en: "Changed everywhere" },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "Product not found" });
  });
});
