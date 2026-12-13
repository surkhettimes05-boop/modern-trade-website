import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { errorHandler } from "../../middleware/errorHandler.js";
import { SessionService } from "../../services/sessionService.js";
import { checkoutRoutes } from "../checkout.js";

describe("app checkout channel", () => {
  const app = Fastify();
  let validateSession: jest.SpyInstance;

  beforeAll(async () => {
    const now = new Date();
    validateSession = jest.spyOn(SessionService.prototype, "validateSession").mockResolvedValue({
      id: randomUUID(),
      customer_id: randomUUID(),
      session_token: "test-session",
      created_at: now,
      expires_at: new Date(now.getTime() + 60_000),
      last_activity_at: now,
    });
    app.setErrorHandler(errorHandler);
    await app.register(cookie);
    await app.register(checkoutRoutes, { prefix: "/api" });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    validateSession?.mockRestore();
  });

  it("rejects a browser cookie on the app order endpoint", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/app/checkout/cod",
      headers: {
        cookie: "customer_session=test-session; customer_csrf=known-csrf",
        "x-csrf-token": "known-csrf",
      },
      payload: {},
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe("APP_BEARER_REQUIRED");
  });

  it("accepts an app bearer session through channel authorization", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/app/checkout/cod",
      headers: { authorization: "Bearer test-session" },
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("BAD_REQUEST");
    expect(response.json().validation).toBeDefined();
  });

  it("keeps production app orders closed without the app release switch", async () => {
    const previous = {
      NODE_ENV: process.env.NODE_ENV,
      ENABLE_REAL_CUSTOMER_ORDERS: process.env.ENABLE_REAL_CUSTOMER_ORDERS,
      ENABLE_REAL_APP_ORDERS: process.env.ENABLE_REAL_APP_ORDERS,
    };
    try {
      process.env.NODE_ENV = "production";
      process.env.ENABLE_REAL_CUSTOMER_ORDERS = "true";
      delete process.env.ENABLE_REAL_APP_ORDERS;
      const response = await app.inject({
        method: "POST",
        url: "/api/app/checkout/cod",
        headers: { authorization: "Bearer test-session" },
        payload: {},
      });
      expect(response.statusCode).toBe(503);
      expect(response.json().code).toBe("CUSTOMER_ORDERS_DISABLED");
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
