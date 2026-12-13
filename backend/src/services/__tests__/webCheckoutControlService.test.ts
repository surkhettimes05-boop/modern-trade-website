import { randomUUID } from "node:crypto";
import { query } from "../../database/connection.js";
import {
  webCheckoutAcceptingOrders,
  webCheckoutOpen,
  webCheckoutReadiness,
} from "../webCheckoutControlService.js";
import {
  changeReleaseApproval,
  releaseApprovalGates,
  releaseApprovalsComplete,
} from "../webCheckoutReleaseApprovalService.js";

const readyCounts = {
  open_stores: 1,
  stores_with_hours: 1,
  published_products: 5,
  priced_products: 5,
  described_products: 5,
  sellable_products: 5,
  delivery_zones: 1,
};
const flagQuery = (enabled: boolean) =>
  (async (sql: string) => ({
    rows: sql.includes("web_checkout_release_approvals")
      ? releaseApprovalGates.map((gate) => ({ gate_key: gate.key }))
      : sql.includes("WITH open_stores")
        ? [readyCounts]
      : enabled
        ? [{ default_value: true }]
        : [],
  })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];
const openFlag = flagQuery(true);
const closedFlag = flagQuery(false);

describe("production website checkout", () => {
  const production = { NODE_ENV: "production" };

  it("stays closed when Google verification is not configured, even if the stored flag is open", async () => {
    expect(await webCheckoutAcceptingOrders(openFlag, production)).toBe(false);
    expect(
      await webCheckoutAcceptingOrders(openFlag, {
        ...production,
        SMS_PROVIDER: "twilio_verify",
      }),
    ).toBe(false);
  });

  it("opens only when Firebase Google and the admin flag are both ready", async () => {
    const configured = {
      ...production,
      FIREBASE_PROJECT_ID: "pasalho-test",
    };
    expect(await webCheckoutAcceptingOrders(openFlag, configured)).toBe(true);
    expect(await webCheckoutAcceptingOrders(closedFlag, configured)).toBe(
      false,
    );
  });

  it("fails closed when the switch is on but any release signoff is absent", async () => {
    const run = (async (sql: string) => ({
      rows: sql.includes("web_checkout_release_approvals")
        ? releaseApprovalGates
            .slice(0, -1)
            .map((gate) => ({ gate_key: gate.key }))
        : sql.includes("WITH open_stores")
          ? [readyCounts]
        : [{ default_value: true }],
    })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];
    expect(
      await webCheckoutAcceptingOrders(run, {
        ...production,
        FIREBASE_PROJECT_ID: "pasalho-test",
      }),
    ).toBe(false);
  });

  it("closes an already-open switch when store hours, prices, or all stock cease to be ready", async () => {
    const configured = { ...production, FIREBASE_PROJECT_ID: "pasalho-test" };
    const withCounts = (counts: typeof readyCounts) => (async (sql: string) => ({
      rows: sql.includes("web_checkout_release_approvals")
        ? releaseApprovalGates.map((gate) => ({ gate_key: gate.key }))
        : sql.includes("WITH open_stores") ? [counts] : [{ default_value: true }],
    })) as unknown as Parameters<typeof webCheckoutAcceptingOrders>[0];
    expect(await webCheckoutAcceptingOrders(withCounts(readyCounts), configured)).toBe(true);
    expect(await webCheckoutAcceptingOrders(withCounts({ ...readyCounts, stores_with_hours: 0 }), configured)).toBe(false);
    expect(await webCheckoutAcceptingOrders(withCounts({ ...readyCounts, sellable_products: 4 }), configured)).toBe(true);
    expect(await webCheckoutAcceptingOrders(withCounts({ ...readyCounts, sellable_products: 0 }), configured)).toBe(false);
    expect(await webCheckoutAcceptingOrders(withCounts({ ...readyCounts, priced_products: 4 }), configured)).toBe(false);
    expect(await webCheckoutAcceptingOrders(withCounts({ ...readyCounts, delivery_zones: 0 }), configured)).toBe(false);
  });
});

describe("website checkout release signoffs", () => {
  const staffId = "23000000-0000-4000-8000-000000000001";
  const actor = {
    id: staffId,
    roleKey: "platform_admin",
    capabilities: ["system.manage"],
  };
  let priorFlag: boolean | null = null;

  beforeAll(async () => {
    const previous = await query(
      "SELECT default_value FROM feature_flags WHERE flag_key='web_checkout_open'",
    );
    priorFlag = previous.rowCount ? previous.rows[0].default_value : null;
    await query(
      `INSERT INTO staff(id,staff_number,first_name,last_name,role,status)
       VALUES ($1,'WEB-CHECKOUT-SIGNOFF-TEST','Release','Tester','MANAGER','ACTIVE')
       ON CONFLICT (id) DO NOTHING`,
      [staffId],
    );
  });

  afterAll(async () => {
    await query("DELETE FROM audit_events WHERE actor_id=$1", [staffId]);
    await query(
      "DELETE FROM web_checkout_release_approvals WHERE approved_by=$1 OR revoked_by=$1",
      [staffId],
    );
    if (priorFlag === null) {
      await query(
        "DELETE FROM feature_flags WHERE flag_key='web_checkout_open'",
      );
    } else {
      await query(
        "UPDATE feature_flags SET default_value=$1 WHERE flag_key='web_checkout_open'",
        [priorFlag],
      );
    }
    await query("DELETE FROM staff WHERE id=$1", [staffId]);
  });

  it("requires all named evidence, audits changes, and closes checkout on revocation", async () => {
    expect(await releaseApprovalsComplete()).toBe(false);
    for (const gate of releaseApprovalGates) {
      await changeReleaseApproval({
        ...actor,
        gateKey: gate.key,
        signerName: `Reviewer ${gate.key}`,
        evidenceReference: `review/launch/${gate.key}`,
        revoke: false,
      });
    }
    expect(await releaseApprovalsComplete()).toBe(true);
    const readiness = await webCheckoutReadiness();
    expect(
      readiness.filter(
        (check) => check.key.startsWith("approval:") && check.ready,
      ),
    ).toHaveLength(releaseApprovalGates.length);

    await query(
      `INSERT INTO feature_flags(flag_key,flag_name,description,flag_type,default_value,is_active,created_by,updated_by)
       VALUES ('web_checkout_open','Website checkout','Test release switch','DEPLOYMENT',TRUE,TRUE,$1,$1)
       ON CONFLICT (flag_key) DO UPDATE SET default_value=TRUE, is_active=TRUE`,
      [staffId],
    );
    expect(await webCheckoutOpen()).toBe(true);
    const runWithReadyStore = (async (sql: string, params?: unknown[]) =>
      sql.includes("WITH open_stores") ? { rows: [readyCounts] } : query(sql, params)) as typeof query;
    expect(
      await webCheckoutAcceptingOrders(runWithReadyStore, {
        NODE_ENV: "production",
        FIREBASE_PROJECT_ID: "pasalho-test",
      }),
    ).toBe(true);

    await changeReleaseApproval({
      ...actor,
      gateKey: "nepal_tax",
      revoke: true,
    });
    expect(await releaseApprovalsComplete()).toBe(false);
    expect(await webCheckoutOpen()).toBe(false);
    expect(
      await webCheckoutAcceptingOrders(runWithReadyStore, {
        NODE_ENV: "production",
        FIREBASE_PROJECT_ID: "pasalho-test",
      }),
    ).toBe(false);
    await changeReleaseApproval({
      ...actor,
      gateKey: "nepal_tax",
      signerName: "Tax reviewer",
      evidenceReference: "review/launch/tax-reapproved",
      revoke: false,
    });
    expect(await releaseApprovalsComplete()).toBe(true);
    expect(await webCheckoutOpen()).toBe(false);
    const audits = await query(
      `SELECT changes FROM audit_events WHERE actor_id=$1 AND entity_type='web_checkout_approval'`,
      [staffId],
    );
    expect(audits.rowCount).toBe(releaseApprovalGates.length + 2);
  });
});

describe("website checkout launch data", () => {
  const counts = {
    open_stores: 1,
    stores_with_hours: 1,
    published_products: 5,
    priced_products: 5,
    described_products: 5,
    sellable_products: 5,
    delivery_zones: 1,
  };
  const readiness = (row: typeof counts) =>
    webCheckoutReadiness((async () => ({
      rows: [row],
    })) as unknown as Parameters<typeof webCheckoutReadiness>[0]);

  it("blocks opening checkout when an open store lacks hours or published products have placeholder copy", async () => {
    const checks = await readiness({
      ...counts,
      stores_with_hours: 0,
      described_products: 1,
    });
    expect(checks.find((check) => check.key === "hours")).toMatchObject({
      ready: false,
      detail: "0 of 1 listed",
    });
    expect(checks.find((check) => check.key === "descriptions")).toMatchObject({
      ready: false,
      detail: "1 of 5 present",
    });
  });

  it("accepts listed hours and non-placeholder copy once all published records are updated", async () => {
    const checks = await readiness(counts);
    expect(checks.find((check) => check.key === "hours")?.ready).toBe(true);
    expect(checks.find((check) => check.key === "descriptions")?.ready).toBe(
      true,
    );
  });

  it("does not treat complete structural fields as launch approval", async () => {
    const checks = await readiness(counts);
    expect(checks.filter((check) => check.key.startsWith("approval:"))).toHaveLength(releaseApprovalGates.length);
    expect(checks.every((check) => check.ready)).toBe(false);
  });

  it("runs the readiness query against the migrated database schema", async () => {
    const checks = await webCheckoutReadiness();
    expect(checks.map((check) => check.key)).toContain("hours");
    expect(checks.map((check) => check.key)).toContain("descriptions");
  });

  it("counts a full weekly schedule and excludes importer test copy in PostgreSQL", async () => {
    const storeId = randomUUID();
    const productId = randomUUID();
    const counts = (
      checks: Awaited<ReturnType<typeof webCheckoutReadiness>>,
      key: string,
    ) => {
      const detail = checks.find((check) => check.key === key)?.detail || "";
      const match = detail.match(/^(\d+) of (\d+)/);
      if (!match) throw new Error(`Missing readiness count for ${key}`);
      return [Number(match[1]), Number(match[2])];
    };
    const stockCount = (checks: Awaited<ReturnType<typeof webCheckoutReadiness>>) => {
      const detail = checks.find((check) => check.key === "products")?.detail || "";
      const match = detail.match(/; (\d+) in stock$/);
      if (!match) throw new Error("Missing sellable stock count");
      return Number(match[1]);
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
      expect(counts(incomplete, "hours")).toEqual([
        counts(before, "hours")[0],
        counts(before, "hours")[1] + 1,
      ]);
      expect(counts(incomplete, "descriptions")).toEqual([
        counts(before, "descriptions")[0],
        counts(before, "descriptions")[1] + 1,
      ]);

      const hours = Object.fromEntries(
        [
          "monday",
          "tuesday",
          "wednesday",
          "thursday",
          "friday",
          "saturday",
          "sunday",
        ].map((day) => [day, day === "sunday" ? "Closed" : "09:00–18:00"]),
      );
      await query("UPDATE stores SET hours_en = $1::jsonb WHERE id = $2", [
        JSON.stringify(hours),
        storeId,
      ]);
      await query(
        "UPDATE products SET description_en = 'Verified product description' WHERE id = $1",
        [productId],
      );
      const complete = await webCheckoutReadiness();
      expect(counts(complete, "hours")).toEqual([
        counts(before, "hours")[0] + 1,
        counts(before, "hours")[1] + 1,
      ]);
      expect(counts(complete, "descriptions")).toEqual([
        counts(before, "descriptions")[0] + 1,
        counts(before, "descriptions")[1] + 1,
      ]);
      expect(counts(complete, "products")).toEqual([
        counts(before, "products")[0],
        counts(before, "products")[1] + 1,
      ]);

      await query(
        `INSERT INTO product_prices (product_id, store_id, price, currency_code, active, valid_from)
         VALUES ($1, $2, 125.50, 'NPR', TRUE, NOW() - INTERVAL '1 day')`,
        [productId, storeId],
      );
      const priced = await webCheckoutReadiness();
      expect(counts(priced, "products")).toEqual([
        counts(before, "products")[0] + 1,
        counts(before, "products")[1] + 1,
      ]);
      expect(stockCount(priced)).toBe(stockCount(before));

      await query(
        `INSERT INTO batch_inventory (store_id, product_id, batch_id, expiry_date, quantity,
                                      unit_cost, total_cost, received_date)
         VALUES ($1, $2, $3, CURRENT_DATE - 1, 5, 80, 400, CURRENT_DATE - 2)`,
        [storeId, productId, `READY-${productId}`],
      );
      expect(stockCount(await webCheckoutReadiness())).toBe(stockCount(before));
      await query(
        "UPDATE batch_inventory SET expiry_date = CURRENT_DATE + 180 WHERE store_id = $1 AND product_id = $2",
        [storeId, productId],
      );
      const inStock = await webCheckoutReadiness();
      expect(stockCount(inStock)).toBe(stockCount(before) + 1);
      await query(
        "UPDATE batch_inventory SET quantity = 0, total_cost = 0 WHERE store_id = $1 AND product_id = $2",
        [storeId, productId],
      );
      expect(stockCount(await webCheckoutReadiness())).toBe(stockCount(before));
    } finally {
      await query("DELETE FROM batch_inventory WHERE product_id = $1", [productId]);
      await query("DELETE FROM product_prices WHERE product_id = $1", [productId]);
      await query("DELETE FROM products WHERE id = $1", [productId]);
      await query("DELETE FROM stores WHERE id = $1", [storeId]);
    }
  });
});
