import "dotenv/config";
import { getPool, closePool } from "./connection.js";
import { compareMigrationState, type AppliedMigration } from "./migrationState.js";
import { LATEST_MIGRATION_ID, loadCanonicalMigrations } from "./migrationRunner.js";

try {
  const canonical = await loadCanonicalMigrations();
  if (canonical.at(-1)?.id !== LATEST_MIGRATION_ID) {
    throw new Error("Migration manifest does not end at the application readiness floor");
  }
  const ledger = await getPool().query<AppliedMigration>(
    "SELECT migration_id, checksum FROM public.schema_migrations",
  );
  const issues = compareMigrationState(canonical, ledger.rows);
  if (issues.length) {
    console.error(JSON.stringify({
      event: "migration_state_failed",
      expectedLatest: LATEST_MIGRATION_ID,
      issues,
    }));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({
      event: "migration_state_verified",
      latest: LATEST_MIGRATION_ID,
      migrationCount: canonical.length,
    }));
  }
} catch (error) {
  console.error(JSON.stringify({
    event: "migration_state_failed",
    reason: error instanceof Error &&
      error.message === "Migration manifest does not end at the application readiness floor"
      ? "MANIFEST_FLOOR_MISMATCH"
      : "LEDGER_OR_MANIFEST_UNAVAILABLE",
  }));
  process.exitCode = 1;
} finally {
  await closePool();
}
