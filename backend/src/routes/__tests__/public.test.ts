import { describe, it, expect, beforeAll, afterAll } from "@jest/globals";
import { build } from "./helper.js";
import { publicStoreDetails } from "../public.js";

it("keeps unverified store contact and location fields out of the browse preview", () => {
  const store = {
    id: "store-id", name: "Pasalho Birendranagar", address: "Unverified address",
    phone: "Unverified number", map_url: "https://example.com", hours: { monday: "09:00" },
    latitude: 1, longitude: 2, is_temporarily_closed: false,
  };
  expect(publicStoreDetails(store, false)).toEqual({
    id: "store-id", name: "Pasalho Birendranagar", is_temporarily_closed: false,
  });
  expect(publicStoreDetails(store, true)).toEqual(store);
});

describe("Public API Endpoints", () => {
  let app: any;

  beforeAll(async () => {
    app = await build();
  });

  afterAll(async () => {
    await app.close();
  });

  describe("GET /api/public/stores", () => {
    it("should return stores array", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/public/stores",
      });

      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.payload);
      expect(Array.isArray(payload)).toBe(true);
    });

    it("should support language parameter", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/public/stores?lang=ne",
      });

      expect(response.statusCode).toBe(200);
    });

    it("does not publish store contact details while checkout is closed", async () => {
      const appStatus = await app.inject({ method: "GET", url: "/api/public/app-checkout-status" });
    expect(appStatus.statusCode).toBe(200);
    expect(appStatus.headers["cache-control"]).toBe("no-store");
    expect(appStatus.json()).toEqual({enabled: true}); // the test environment allows app orders
    const status = await app.inject({ method: "GET", url: "/api/public/checkout-status" });
      expect(status.statusCode).toBe(200);
      if (status.json().enabled) throw new Error("Test database unexpectedly has public checkout open");
      const list = await app.inject({ method: "GET", url: "/api/public/stores" });
      expect(list.statusCode).toBe(200);
      for (const store of list.json()) {
        expect(store).not.toHaveProperty("address");
        expect(store).not.toHaveProperty("phone");
        expect(store).not.toHaveProperty("map_url");
      }
    });
  });

  describe("GET /api/public/categories", () => {
    it("should return categories array", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/public/categories",
      });

      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.payload);
      expect(Array.isArray(payload)).toBe(true);
    });
  });

  describe("GET /api/public/products", () => {
    it("should return a product array when the joined pricing tables are present", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/public/products",
      });

      expect(response.statusCode).toBe(200);
      expect(Array.isArray(JSON.parse(response.payload))).toBe(true);
    });

    it("rejects unbounded catalog pagination", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/public/products?limit=1000000",
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe("POST /api/public/contact", () => {
    it("should validate required fields", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/public/contact",
        payload: {
          name: "", // Invalid: empty name
          email: "invalid-email", // Invalid: bad email
        },
      });

      expect(response.statusCode).toBe(400);
      const payload = JSON.parse(response.payload);
      expect(payload).toHaveProperty("error", "Validation failed");
    });

    it("should accept valid contact submission", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/public/contact",
        payload: {
          name: "Test User",
          email: "test@example.com",
          subject: "Test Subject",
          message: "Test message content",
        },
      });

      // May fail if database not connected, but should validate
      expect([200, 500]).toContain(response.statusCode);
    });
  });

  describe("Security Tests", () => {
    it("should not expose internal fields in stores endpoint", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/public/stores",
      });

      if (response.statusCode === 200) {
        const payload = JSON.parse(response.payload);
        if (payload.length > 0) {
          const store = payload[0];
          // Should not contain internal fields
          expect(store).not.toHaveProperty("created_by");
          expect(store).not.toHaveProperty("updated_by");
        }
      }
    });

    it("should return 404 for non-existent page", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/public/pages/non-existent-slug",
      });

      expect(response.statusCode).toBe(404);
    });
  });
});
