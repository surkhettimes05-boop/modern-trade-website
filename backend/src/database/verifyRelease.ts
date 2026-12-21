import { query, closePool } from "./connection.js";
import { LATEST_MIGRATION_ID } from "./migrationRunner.js";
import { checkRelease } from "./releaseCheck.js";

try {
  if (process.env.MIGRATION_DATABASE_URL || process.env.RUN_DEPLOY_MIGRATIONS_ON_START === "true") {
    console.error("Separate the migration job from the web service before starting StoreSync.");
    process.exitCode = 1;
  } else {
    const result = await checkRelease(query);
    console.log(JSON.stringify({ event: "storesync_release_check", required: LATEST_MIGRATION_ID, result }));
    if (result !== "current") process.exitCode = 1;
  }
} catch {
  console.error("StoreSync database preflight failed. Check runtime connectivity and schema_migrations read access.");
  process.exitCode = 1;
} finally {
  await closePool();
}
