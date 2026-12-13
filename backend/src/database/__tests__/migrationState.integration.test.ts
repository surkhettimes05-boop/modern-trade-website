import { closePool, getPool } from "../connection.js";
import { LATEST_MIGRATION_ID, loadCanonicalMigrations } from "../migrationRunner.js";
import { compareMigrationState, type AppliedMigration } from "../migrationState.js";

afterAll(async () => {
  await closePool();
});

it("matches the migrated test database ledger to the shipped SQL files", async () => {
  const canonical = await loadCanonicalMigrations();
  expect(canonical.at(-1)?.id).toBe(LATEST_MIGRATION_ID);
  const ledger = await getPool().query<AppliedMigration>(
    "SELECT migration_id, checksum FROM public.schema_migrations",
  );
  expect(compareMigrationState(canonical, ledger.rows)).toEqual([]);
});
