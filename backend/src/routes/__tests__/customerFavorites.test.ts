import { createHash, randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { customerFavoriteRoutes } from "../customerFavorites.js";

jest.mock("../../middleware/customerAuthentication.js", () => ({
  authenticateCustomer: async (request: any, reply: any) => {
    const id = request.headers["x-test-customer-id"];
    if (!id) return reply.status(401).send({ error: "Customer login required" });
    request.customerId = id;
  },
  customerId: (request: any) => request.customerId,
}));

const customerA = randomUUID();
const customerB = randomUUID();
const publishedProduct = randomUUID();
const draftProduct = randomUUID();

describe("customer favorites", () => {
  const app = Fastify();

  beforeAll(async () => {
    for (const id of [customerA, customerB]) {
      const phone = `98${String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0")}`;
      await query(
        "INSERT INTO customers (id, phone_normalized, phone_hash) VALUES ($1, $2, $3)",
        [id, phone, createHash("sha256").update(phone).digest("hex")],
      );
    }
    await query(
      `INSERT INTO products (id, sku, name_en, status)
       VALUES ($1, $2, 'Favorite Test Product', 'PUBLISHED'),
              ($3, $4, 'Draft Favorite Test Product', 'DRAFT')`,
      [publishedProduct, `FAV-${publishedProduct}`, draftProduct, `FAV-${draftProduct}`],
    );
    app.setErrorHandler(errorHandler);
    await app.register(customerFavoriteRoutes);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await query("DELETE FROM customer_favorite_products WHERE customer_id IN ($1, $2)", [customerA, customerB]);
    await query("DELETE FROM products WHERE id IN ($1, $2)", [publishedProduct, draftProduct]);
    await query("DELETE FROM customers WHERE id IN ($1, $2)", [customerA, customerB]);
  });

  it("saves only published products for the authenticated owner and removes idempotently", async () => {
    const url = "/customer/favorites";
    const headersA = { "x-test-customer-id": customerA };
    const headersB = { "x-test-customer-id": customerB };
    expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url, payload: { product_id: publishedProduct } })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url, headers: headersA, payload: { product_id: draftProduct } })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url, headers: headersA, payload: { product_id: randomUUID() } })).statusCode).toBe(404);
    for (let attempt = 0; attempt < 2; attempt++) {
      const saved = await app.inject({ method: "POST", url, headers: headersA, payload: { product_id: publishedProduct } });
      expect(saved.statusCode).toBe(200);
      expect(saved.json()).toMatchObject({ product_id: publishedProduct, saved: true });
    }
    const own = await app.inject({ method: "GET", url, headers: headersA });
    const other = await app.inject({ method: "GET", url, headers: headersB });
    expect(own.json()).toEqual([expect.objectContaining({ product_id: publishedProduct, name: "Favorite Test Product" })]);
    expect(other.json()).toEqual([]);
    await query("UPDATE products SET status = 'DRAFT' WHERE id = $1", [publishedProduct]);
    expect((await app.inject({ method: "GET", url, headers: headersA })).json()).toEqual([
      expect.objectContaining({ product_id: publishedProduct, name: null }),
    ]);
    const removeUrl = `${url}/${publishedProduct}`;
    expect((await app.inject({ method: "DELETE", url: removeUrl, headers: headersB })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url, headers: headersA })).json()).toHaveLength(1);
    for (let attempt = 0; attempt < 2; attempt++) {
      expect((await app.inject({ method: "DELETE", url: removeUrl, headers: headersA })).statusCode).toBe(200);
    }
    expect((await app.inject({ method: "GET", url, headers: headersA })).json()).toEqual([]);
  });
});
