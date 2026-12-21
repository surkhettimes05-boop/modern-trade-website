import { describe, expect, it } from "@jest/globals";
import { checkRelease } from "../releaseCheck.js";
import { LATEST_MIGRATION_ID } from "../migrationRunner.js";

describe("StoreSync release preflight", () => {
  it("checks the required marker before looking at cash records", async () => {
    let calls = 0;
    const result = await checkRelease(async (sql, args) => {
      calls++;
      expect(sql).toContain("public.schema_migrations");
      expect(args).toEqual([LATEST_MIGRATION_ID]);
      return { rows: [{ current: false }] };
    });
    expect(calls).toBe(1);
    expect(result).toBe("migration_required");
  });

  it.each([
    [false, true, "cash_schema_incomplete"],
    [true, false, "runtime_grants_missing"],
    [true, true, "current"],
  ] as const)("checks shape %s and access %s", async (complete, permitted, result) => {
    const read = async (sql: string) => ({
      rows: sql.includes("schema_migrations") ? [{ current: true }] : [{ complete, permitted }],
    });
    expect(await checkRelease(read)).toBe(result);
  });

  it("fails closed on a query error", async () => {
    await expect(checkRelease(async () => { throw new Error("offline"); })).rejects.toThrow("offline");
  });
});
