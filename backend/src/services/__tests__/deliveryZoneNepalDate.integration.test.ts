import { randomUUID } from "node:crypto";
import { getPool, query } from "../../database/connection.js";
import { DeliveryZoneService } from "../deliveryZoneService.js";
import { webCheckoutReadiness } from "../webCheckoutControlService.js";

const areaCount = (checks: Awaited<ReturnType<typeof webCheckoutReadiness>>) => {
  const detail = checks.find((check) => check.key === "delivery")?.detail || "";
  const match = detail.match(/^(\d+) active area/);
  if (!match) throw new Error("Missing active delivery area count");
  return Number(match[1]);
};

describe("Nepal delivery zone dates", () => {
  it("keeps the expiry day active and excludes tomorrow across database time zones", async () => {
    const client = await getPool().connect();
    const run = ((sql: string, params?: unknown[]) => client.query(sql, params)) as typeof query;
    const storeId = randomUUID();
    const todayZoneId = randomUUID();
    const futureZoneId = randomUUID();

    try {
      await client.query("BEGIN");
      const dates = await client.query(`
        SELECT (NOW() AT TIME ZONE 'Asia/Kathmandu')::date::text AS nepal,
               (NOW() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS kiritimati
      `);
      const differentZone = dates.rows[0].kiritimati !== dates.rows[0].nepal
        ? "Pacific/Kiritimati"
        : "Pacific/Honolulu";
      await client.query(`SET LOCAL TIME ZONE '${differentZone}'`);
      const baseline = areaCount(await webCheckoutReadiness(run));

      await client.query(
        `INSERT INTO stores (id, name_en, address_en, phone, status)
         VALUES ($1, 'Delivery date test', 'Test address', '9800000089', 'PUBLISHED')`,
        [storeId],
      );
      await client.query(
        `INSERT INTO delivery_zones
           (id, store_id, zone_name, included_wards, effective_date, expiry_date)
         VALUES ($1, $2, 'Today in Nepal', ARRAY[1],
                 (NOW() AT TIME ZONE 'Asia/Kathmandu')::date,
                 (NOW() AT TIME ZONE 'Asia/Kathmandu')::date)`,
        [todayZoneId, storeId],
      );
      expect(areaCount(await webCheckoutReadiness(run))).toBe(baseline + 1);

      await client.query(
        `INSERT INTO delivery_zones
           (id, store_id, zone_name, included_wards, effective_date, expiry_date)
         VALUES ($1, $2, 'Tomorrow in Nepal', ARRAY[1],
                 (NOW() AT TIME ZONE 'Asia/Kathmandu')::date + 1,
                 (NOW() AT TIME ZONE 'Asia/Kathmandu')::date + 1)`,
        [futureZoneId, storeId],
      );
      await client.query("SET LOCAL TIME ZONE 'Pacific/Kiritimati'");
      const zones = await new DeliveryZoneService().getStoreDeliveryZones(storeId, true, run);
      expect(zones.map((zone) => zone.id)).toEqual([todayZoneId]);
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });
});
