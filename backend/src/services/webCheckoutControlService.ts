import { getPool, query } from "../database/connection.js";
import { webCheckoutGoogleReady } from "../config/integrations.js";
import { releaseApprovalChecks } from "./webCheckoutReleaseApprovalService.js";

const FLAG_KEY = "web_checkout_open";

export type CheckoutReadinessCheck = {
  key: string;
  label: string;
  ready: boolean;
  detail: string;
};

type QueryFunction = typeof query;

export async function webCheckoutOpen(run: QueryFunction = query): Promise<boolean> {
  const result = await run(
    `SELECT default_value
       FROM feature_flags
      WHERE flag_key = $1 AND is_active = TRUE`,
    [FLAG_KEY],
  );
  return result.rows[0]?.default_value === true;
}

export async function webCheckoutAcceptingOrders(
  run: QueryFunction = query,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (!webCheckoutGoogleReady(env) || !await webCheckoutOpen(run)) return false;
  const checks = await webCheckoutReadiness(run, env);
  return checks.length > 0 && checks.every((check) => check.ready);
}

export async function webCheckoutReadiness(
  run: QueryFunction = query,
  env: NodeJS.ProcessEnv = process.env,
): Promise<CheckoutReadinessCheck[]> {
  const result = await run(`
    WITH open_stores AS (
      SELECT id FROM stores
       WHERE status = 'PUBLISHED'
         AND is_temporarily_closed = FALSE
         AND NULLIF(BTRIM(address_en), '') IS NOT NULL
    ), priced AS (
      SELECT p.id
        FROM products p
       WHERE p.status = 'PUBLISHED'
         AND EXISTS (
           SELECT 1 FROM open_stores s
            JOIN product_prices pp ON pp.product_id = p.id
             AND (pp.store_id = s.id OR pp.store_id IS NULL)
             AND pp.active = TRUE AND pp.price > 0
             AND pp.currency_code = 'NPR'
             AND pp.valid_from <= NOW()
             AND (pp.valid_to IS NULL OR pp.valid_to > NOW())
         )
    ), sellable AS (
      SELECT p.id
        FROM products p
       WHERE p.status = 'PUBLISHED'
         AND EXISTS (
           SELECT 1 FROM open_stores s
            WHERE EXISTS (
              SELECT 1 FROM product_prices pp
               WHERE pp.product_id = p.id
                 AND (pp.store_id = s.id OR pp.store_id IS NULL)
                 AND pp.active = TRUE AND pp.price > 0
                 AND pp.currency_code = 'NPR'
                 AND pp.valid_from <= NOW()
                 AND (pp.valid_to IS NULL OR pp.valid_to > NOW())
            )
              AND COALESCE((SELECT SUM(b.quantity) FROM batch_inventory b
                             WHERE b.store_id = s.id AND b.product_id = p.id
                               AND (b.expiry_date IS NULL OR b.expiry_date >= (NOW() AT TIME ZONE 'Asia/Kathmandu')::date)), 0)
                  > COALESCE((SELECT SUM(r.quantity) FROM stock_reservations r
                               WHERE r.store_id = s.id AND r.product_id = p.id
                                 AND r.status = 'ACTIVE'
                                 AND (r.order_id IS NOT NULL OR r.expires_at > NOW())), 0)
         )
    )
    SELECT (SELECT COUNT(*)::int FROM open_stores) AS open_stores,
           (SELECT COUNT(*)::int FROM stores s
             JOIN open_stores os ON os.id = s.id
            WHERE (SELECT COUNT(*) FROM jsonb_each(
                     CASE WHEN jsonb_typeof(s.hours_en) = 'object'
                       THEN s.hours_en ELSE '{}'::jsonb END
                   ) AS schedule(day, hours)
                    WHERE schedule.day = ANY(ARRAY['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'])
                      AND jsonb_typeof(schedule.hours) = 'string'
                      AND NULLIF(BTRIM(schedule.hours #>> '{}'), '') IS NOT NULL) = 7) AS stores_with_hours,
           (SELECT COUNT(*)::int FROM products WHERE status = 'PUBLISHED') AS published_products,
           (SELECT COUNT(*)::int FROM priced) AS priced_products,
           (SELECT COUNT(*)::int FROM products p
             WHERE p.status = 'PUBLISHED'
               AND NULLIF(BTRIM(p.description_en), '') IS NOT NULL
               AND BTRIM(p.description_en) !~* '^(test catalog[[:space:]]*/[[:space:]]*stock import|test catalog|stock import)$') AS described_products,
           (SELECT COUNT(*)::int FROM sellable) AS sellable_products,
           (SELECT COUNT(*)::int FROM delivery_zones dz
             JOIN open_stores s ON s.id = dz.store_id
            WHERE dz.is_active = TRUE
              AND (dz.effective_date IS NULL OR dz.effective_date <= (NOW() AT TIME ZONE 'Asia/Kathmandu')::date)
              AND (dz.expiry_date IS NULL OR dz.expiry_date >= (NOW() AT TIME ZONE 'Asia/Kathmandu')::date)
              AND (COALESCE(CARDINALITY(dz.included_municipalities), 0) > 0
                   OR COALESCE(CARDINALITY(dz.included_wards), 0) > 0)) AS delivery_zones
  `);
  const counts = result.rows[0] || {};
  const stores = Number(counts.open_stores || 0);
  const storesWithHours = Number(counts.stores_with_hours || 0);
  const published = Number(counts.published_products || 0);
  const priced = Number(counts.priced_products || 0);
  const described = Number(counts.described_products || 0);
  const sellable = Number(counts.sellable_products || 0);
  const zones = Number(counts.delivery_zones || 0);
  const googleReady = webCheckoutGoogleReady(env);
  const structuralChecks: CheckoutReadinessCheck[] = [
    { key: "store", label: "Published store with an address", ready: stores > 0, detail: `${stores} open store${stores === 1 ? "" : "s"}` },
    { key: "hours", label: "Weekly hours for every open store", ready: stores > 0 && storesWithHours === stores, detail: `${storesWithHours} of ${stores} listed` },
    { key: "products", label: "Current NPR prices and sellable stock", ready: published > 0 && priced === published && sellable > 0, detail: `${priced} of ${published} priced; ${sellable} in stock` },
    { key: "descriptions", label: "Non-placeholder descriptions for published products", ready: published > 0 && described === published, detail: `${described} of ${published} present` },
    { key: "delivery", label: "Active delivery area", ready: zones > 0, detail: `${zones} active area${zones === 1 ? "" : "s"}` },
    { key: "google", label: "Customer Google verification configured", ready: googleReady, detail: googleReady ? "Firebase project configured; test Google sign-in before launch" : "Set FIREBASE_PROJECT_ID before opening checkout" },
  ];
  return [...structuralChecks, ...await releaseApprovalChecks(run)];
}

export async function setWebCheckoutOpen(input: {
  enabled: boolean;
  actorId: string;
  actorRole?: string;
  actorCapabilities?: string[];
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
}): Promise<{ enabled: boolean; acceptingOrders: boolean; readiness: CheckoutReadinessCheck[] }> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [FLAG_KEY]);
    const run = ((sql: string, params?: unknown[]) => client.query(sql, params)) as QueryFunction;
    const before = await webCheckoutOpen(run);
    const readiness = await webCheckoutReadiness(run);
    if (input.enabled && readiness.some((check) => !check.ready)) {
      await client.query("ROLLBACK");
      return { enabled: before, acceptingOrders: false, readiness };
    }
    if (before !== input.enabled) {
      const changed = await client.query(
        `INSERT INTO feature_flags
           (flag_key, flag_name, description, flag_type, default_value, is_active, created_by, updated_by)
         VALUES ($1, 'Website checkout', 'Admin-controlled website COD launch', 'DEPLOYMENT', $2, TRUE, $3, $3)
         ON CONFLICT (flag_key) DO UPDATE SET
           default_value = EXCLUDED.default_value, is_active = TRUE,
           updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING id`,
        [FLAG_KEY, input.enabled, input.actorId],
      );
      await client.query(
        `INSERT INTO audit_events
           (event_type, entity_type, entity_id, actor_id, actor_role,
            actor_capabilities, actor_scope_type, changes, ip_address, user_agent, correlation_id)
         VALUES ('UPDATE', 'web_checkout', $1, $2, $3, $4::jsonb,
                 'GLOBAL', $5::jsonb, $6, $7, $8)`,
        [changed.rows[0].id, input.actorId, input.actorRole || null,
         JSON.stringify(input.actorCapabilities || []), JSON.stringify({ before: { enabled: before }, after: { enabled: input.enabled } }),
         input.ipAddress || null, input.userAgent || null, input.correlationId || null],
      );
    }
    await client.query("COMMIT");
    return { enabled: input.enabled, acceptingOrders: input.enabled && readiness.every((check) => check.ready), readiness };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
