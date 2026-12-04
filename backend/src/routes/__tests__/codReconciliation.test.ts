import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { webOrderRoutes } from "../webOrders.js";

jest.mock("../../middleware/authentication.js", () => ({
  authenticateStaff: async (request: any, reply: any) => {
    if (!request.headers["x-test-staff"]) return reply.status(401).send({ error: "Staff login required" });
    request.user = {
      id: "10000000-0000-4000-8000-000000000001", roleKey: "store_manager",
      capabilities: request.headers["x-test-capability"] === "none" ? [] : ["reconciliation.manage"],
      scopeType: "STORE", scopeStoreIds: [storeId],
    };
  },
}));
jest.mock("../../utils/csrf.js", () => ({ csrfMatches: () => true }));
jest.mock("../../utils/auditActor.js", () => ({ bindAuthenticatedAuditActor: () => {} }));

const storeId = randomUUID();
const outsideStoreId = randomUUID();
const orderId = randomUUID();

describe("scoped COD reconciliation routes", () => {
  const app = Fastify();

  beforeAll(async () => {
    await query("INSERT INTO stores (id,name_en,address_en,phone) VALUES ($1,'COD reconciliation test','Test address','9800000099')", [storeId]);
    await query(
      "INSERT INTO web_orders (id,order_number,store_id,subtotal,total_amount,status,payment_method,payment_status) VALUES ($1,$2,$3,120,120,'DELIVERED','COD','PAID')",
      [orderId, `COD-RECON-${orderId}`, storeId],
    );
    app.setErrorHandler(errorHandler);
    await app.register(webOrderRoutes, { prefix: "/api" });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await query("DELETE FROM web_orders WHERE id=$1", [orderId]);
    await query("DELETE FROM stores WHERE id=$1", [storeId]);
  });

  it("requires reconciliation capability and limits the collection queue to the staff store", async () => {
    const base = `/api/web-orders/cod-collections?store_id=${storeId}`;
    expect((await app.inject({ method: "GET", url: base })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: base, headers: { "x-test-staff": "1", "x-test-capability": "none" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: `/api/web-orders/cod-collections?store_id=${outsideStoreId}`, headers: { "x-test-staff": "1" } })).statusCode).toBe(403);
    const allowed = await app.inject({ method: "GET", url: base, headers: { "x-test-staff": "1" } });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json()).toEqual({ items: [], total: 0 });
  });

  it("permits reconciliation staff through the route gate and rejects settlement without collected cash", async () => {
    const url = `/api/web-orders/${orderId}/cod-settlement`;
    const payload = { counted_amount: 120, idempotency_key: `cod-recon-test-${orderId}` };
    expect((await app.inject({ method: "POST", url, headers: { "x-test-staff": "1", "x-test-capability": "none" }, payload })).statusCode).toBe(403);
    const missingCollection = await app.inject({ method: "POST", url, headers: { "x-test-staff": "1" }, payload });
    expect(missingCollection.statusCode).toBe(409);
    expect(missingCollection.json().error).toMatch(/not been collected/);
    const invalidAmount = await app.inject({ method: "POST", url, headers: { "x-test-staff": "1" }, payload: { ...payload, counted_amount: 120.001 } });
    expect(invalidAmount.statusCode).toBe(400);
  });
});
