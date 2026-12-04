import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { preHandler } from "../../middleware/authentication.js";
import { adminRoutes } from "../admin.js";

const storeId = randomUUID();
const otherStoreId = randomUUID();
const staffId = randomUUID();
const weeklyHours = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    .map((day) => [day, day === "sunday" ? "Closed" : "09:00–18:00"]),
);

describe("admin store details", () => {
  const app = Fastify();
  let assignedStoreIds = [storeId];
  let authenticate: jest.SpyInstance;

  beforeAll(async () => {
    await query(
      `INSERT INTO stores (id, name_en, address_en, phone, status)
       VALUES ($1, 'Test Store', 'Initial address', '9800000011', 'PUBLISHED')`,
      [storeId],
    );
    await query(
      `INSERT INTO staff (id, staff_number, first_name, last_name, role, status)
       VALUES ($1, $2, 'Store', 'Editor', 'MANAGER', 'ACTIVE')`,
      [staffId, `EDIT-${staffId.slice(0, 8)}`],
    );
    authenticate = jest.spyOn(preHandler, "authenticate").mockImplementation(async (request) => {
      (request as typeof request & { user: unknown }).user = {
        id: staffId,
        roleKey: "store_manager",
        capabilities: ["stores.manage", "audit.read"],
        scopeType: "STORE",
        scopeStoreIds: assignedStoreIds,
      };
    });
    app.setErrorHandler(errorHandler);
    await app.register(adminRoutes, { prefix: "/api/admin" });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    authenticate?.mockRestore();
    await query("DELETE FROM audit_events WHERE entity_type = 'store' AND entity_id = $1", [storeId]);
    await query("DELETE FROM staff WHERE id = $1", [staffId]);
    await query("DELETE FROM stores WHERE id = $1", [storeId]);
  });

  it("rejects edits outside the actor's store scope", async () => {
    assignedStoreIds = [otherStoreId];
    const response = await app.inject({
      method: "PUT", url: `/api/admin/stores/${storeId}`,
      payload: { address_en: "Unauthorized address" },
    });
    expect(response.statusCode).toBe(403);
    const stored = await query("SELECT address_en FROM stores WHERE id = $1", [storeId]);
    expect(stored.rows[0].address_en).toBe("Initial address");
    assignedStoreIds = [storeId];
  });

  it("rejects an incomplete weekly schedule", async () => {
    const response = await app.inject({
      method: "PUT", url: `/api/admin/stores/${storeId}`,
      payload: { hours_en: { monday: "09:00–18:00" } },
    });
    expect(response.statusCode).toBe(400);
  });

  it("updates public details and records the edited fields", async () => {
    const response = await app.inject({
      method: "PUT", url: `/api/admin/stores/${storeId}`,
      payload: { address_en: "Verified street address", hours_en: weeklyHours },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ address_en: "Verified street address", hours_en: weeklyHours });
    const stored = await query("SELECT address_en, hours_en FROM stores WHERE id = $1", [storeId]);
    expect(stored.rows[0]).toMatchObject({ address_en: "Verified street address", hours_en: weeklyHours });
    const audit = await query(
      "SELECT changes FROM audit_events WHERE entity_type = 'store' AND entity_id = $1 ORDER BY created_at DESC LIMIT 1",
      [storeId],
    );
    expect(audit.rows[0].changes.fields).toEqual(["address_en", "hours_en"]);
  });

  it("filters audit history by an exact record id", async () => {
    const response = await app.inject({
      method: "GET", url: `/api/admin/audit?entity_id=${storeId}`,
    });
    expect(response.statusCode).toBe(200);
    const events = response.json().items as Array<{ entity_id: string }>;
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((event) => event.entity_id === storeId)).toBe(true);
    const invalid = await app.inject({
      method: "GET", url: "/api/admin/audit?entity_id=not-a-uuid",
    });
    expect(invalid.statusCode).toBe(400);
  });
});
