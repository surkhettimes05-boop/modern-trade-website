import Fastify from "fastify";
import { preHandler } from "../../middleware/authentication.js";
import { errorHandler } from "../../middleware/errorHandler.js";
import { adminRoutes } from "../admin.js";

test("only global system administrators can read and save monthly website profit", async () => {
  const app = Fastify();
  app.setErrorHandler(errorHandler);
  const actor = { roleKey: "platform_admin", scopeType: "STORE" };
  const auth = jest.spyOn(preHandler, "authenticate").mockImplementation(async request => {
    Object.assign(request, { user: actor });
  });
  const url = "/api/admin/storefront-insights";
  const payload = { month: "2025-06", profit_npr: "-135.90", visitors: 90 };
  try {
    await app.register(adminRoutes, { prefix: "/api/admin" });
    expect((await app.inject({ method: "GET", url })).statusCode).toBe(403);
    expect((await app.inject({ method: "PUT", url, payload })).statusCode).toBe(403);
    actor.scopeType = "GLOBAL";
    const invalid = await app.inject({ method: "PUT", url, payload: { ...payload, visitors: 0 } });
    expect(invalid.statusCode).toBe(400);
    const saved = await app.inject({ method: "PUT", url, payload });
    expect(saved.statusCode).toBe(200);
    const updated = { ...payload, visitors: 100 };
    expect((await app.inject({ method: "PUT", url, payload: updated })).json()).toEqual(updated);
    const results = await app.inject({ method: "GET", url });
    expect(results.json().months).toContainEqual(updated);
    expect(results.headers["cache-control"]).toContain("no-store");
  } finally {
    auth.mockRestore();
    await app.close();
  }
});
