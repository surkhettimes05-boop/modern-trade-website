import { randomUUID } from "node:crypto";
import { query } from "../../database/connection.js";
import { webCheckoutAcceptingOrders, webCheckoutReadiness } from "../webCheckoutControlService.js";

const openFlag = (async () => ({ rows: [{ default_value: true }] })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];
const closedFlag = (async () => ({ rows: [] })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];

describe("production website checkout", () => {
  const production = { NODE_ENV: "production" };

  it("stays closed when Google verification is not configured, even if the stored flag is open", async () => {
    expect(await webCheckoutAcceptingOrders(openFlag, production)).toBe(false);
    expect(await webCheckoutAcceptingOrders(openFlag, { ...production, SMS_PROVIDER: "twilio_verify" })).toBe(false);
  });

  it("opens only when the founder order flag, Google verification and admin flag are ready", async () => {
    const configured = {
      ...production,
      FIREBASE_PROJECT_ID: "pasalho-test",
      ENABLE_REAL_CUSTOMER_ORDERS: "true",
    };
    expect(await webCheckoutAcceptingOrders(openFlag, { ...configured, ENABLE_REAL_CUSTOMER_ORDERS: "false" })).toBe(false);
    expect(await webCheckoutAcceptingOrders(openFlag, configured)).toBe(true);
    expect(await webCheckoutAcceptingOrders(closedFlag, configured)).toBe(false);
  });
});

describe("website checkout launch data", () => {
  const counts = {
    open_stores: 1,
    stores_with_hours: 1,
    published_products: 5,
    described_products: 5,
    sellable_products: 5,
    delivery_zones: 1,
  };
  const readiness = (row: typeof counts) => webCheckoutReadiness(
    (async () => ({ rows: [row] })) as unknown as Parameters<typeof webCheckoutReadiness>[0],
  );

  it("blocks opening checkout when an open store lacks hours or published products have placeholder copy", async () => {
    const checks = await readiness({ ...counts, stores_with_hours: 0, described_products: 1 });
    expect(checks.find((check) => check.key === "hours")).toMatchObject({ ready: false, detail: "0 of 1 listed" });
    expect(checks.find((check) => check.key === "descriptions")).toMatchObject({ ready: false, detail: "1 of 5 present" });
  });

  it("accepts listed hours and non-placeholder copy once all published records are updated", async () => {
    const checks = await readiness(counts);
    expect(checks.find((check) => check.key === "hours")?.ready).toBe(true);
    expect(checks.find((check) => check.key === "descriptions")?.ready).toBe(true);
  });

  it("runs the readiness query against the migrated database schema", async () => {
    const checks = await webCheckoutReadiness();
    expect(checks.map((check) => check.key)).toContain("hours");
    expect(checks.map((check) => check.key)).toContain("descriptions");
  });

  it("counts a full weekly schedule and excludes importer test copy in PostgreSQL", async () => {
    const storeId = randomUUID();
    const productId = randomUUID();
    const counts = (checks: Awaited<ReturnType<typeof webCheckoutReadiness>>, key: string) => {
      const detail = checks.find((check) => check.key === key)?.detail || "";
      const match = detail.match(/^(\d+) of (\d+)/);
      if (!match) throw new Error(`Missing readiness count for ${key}`);
      return [Number(match[1]), Number(match[2])];
    };
    const before = await webCheckoutReadiness();
    try {
      await query(
        "INSERT INTO stores (id, name_en, address_en, phone, status) VALUES ($1, 'Readiness Store', 'Test address', '9800000022', 'PUBLISHED')",
        [storeId],
      );
      await query(
        "INSERT INTO products (id, sku, name_en, description_en, status) VALUES ($1, $2, 'Readiness Product', 'Test catalog / stock import', 'PUBLISHED')",
        [productId, `READY-${productId.slice(0, 8)}`],
      );
      const incomplete = await webCheckoutReadiness();
      expect(counts(incomplete, "hours")).toEqual([counts(before, "hours")[0], counts(before, "hours")[1] + 1]);
      expect(counts(incomplete, "descriptions")).toEqual([counts(before, "descriptions")[0], counts(before, "descriptions")[1] + 1]);

      const hours = Object.fromEntries(
        ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
          .map((day) => [day, day === "sunday" ? "Closed" : "09:00–18:00"]),
      );
      await query("UPDATE stores SET hours_en = $1::jsonb WHERE id = $2", [JSON.stringify(hours), storeId]);
      await query("UPDATE products SET description_en = 'Verified product description' WHERE id = $1", [productId]);
      const complete = await webCheckoutReadiness();
      expect(counts(complete, "hours")).toEqual([counts(before, "hours")[0] + 1, counts(before, "hours")[1] + 1]);
      expect(counts(complete, "descriptions")).toEqual([counts(before, "descriptions")[0] + 1, counts(before, "descriptions")[1] + 1]);
    } finally {
      await query("DELETE FROM products WHERE id = $1", [productId]);
      await query("DELETE FROM stores WHERE id = $1", [storeId]);
    }
  });
});
