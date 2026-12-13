import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { query } from "../../database/connection.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { preHandler } from "../../middleware/authentication.js";
import { adminRoutes } from "../admin.js";

const organizationId = randomUUID();
const storeName = `Scoped create ${randomUUID()}`;
const payload = { name_en: storeName, address_en: "Test address", phone: "9800000088" };

describe("admin store creation scope", () => {
  const app = Fastify();
  let scopeType = "STORE";
  let scopeOrganizationId: string | undefined;
  let authenticate: jest.SpyInstance;

  beforeAll(async () => {
    await query(
      `INSERT INTO organizations
         (id, organization_name, country_code, default_currency_code,
          default_locale, default_timezone, tax_regime)
       VALUES ($1, 'Store creation scope test', 'NP', 'NPR', 'en-NP', 'Asia/Kathmandu', 'IRD')`,
      [organizationId],
    );
    authenticate = jest.spyOn(preHandler, "authenticate").mockImplementation(async (request) => {
      (request as typeof request & { user: unknown }).user = {
        id: randomUUID(),
        roleKey: "head_office_admin",
        capabilities: ["stores.manage"],
        scopeType,
        scopeOrganizationId,
        scopeStoreIds: [],
      };
    });
    app.setErrorHandler(errorHandler);
    await app.register(adminRoutes, { prefix: "/api/admin" });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    authenticate?.mockRestore();
    await query("DELETE FROM stores WHERE name_en = $1", [storeName]);
    await query("DELETE FROM organizations WHERE id = $1", [organizationId]);
  });

  beforeEach(() => {
    scopeType = "STORE";
    scopeOrganizationId = undefined;
  });

  it("rejects creation by a store-scoped admin", async () => {
    const response = await app.inject({ method: "POST", url: "/api/admin/stores", payload });
    expect(response.statusCode).toBe(403);
    const stored = await query("SELECT id FROM stores WHERE name_en = $1", [storeName]);
    expect(stored.rowCount).toBe(0);
  });

  it("rejects organization scope without an organization ID", async () => {
    scopeType = "ORGANIZATION";
    const response = await app.inject({ method: "POST", url: "/api/admin/stores", payload });
    expect(response.statusCode).toBe(403);
  });

  it("creates a store in the actor's organization", async () => {
    scopeType = "ORGANIZATION";
    scopeOrganizationId = organizationId;
    const response = await app.inject({ method: "POST", url: "/api/admin/stores", payload });
    expect(response.statusCode).toBe(200);
    expect(response.json().organization_id).toBe(organizationId);
  });
});
