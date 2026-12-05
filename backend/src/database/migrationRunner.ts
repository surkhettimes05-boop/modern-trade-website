import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

export type CanonicalMigration = {
  id: string;
  sql: string;
  checksum: string;
};

export async function loadCanonicalMigrations(): Promise<CanonicalMigration[]> {
  const sourceManifest = resolve(process.cwd(), "src/database/migrations.json");
  const builtManifest = resolve(process.cwd(), "dist/database/migrations.json");
  let manifestPath = sourceManifest;
  let manifestText: string;
  try {
    manifestText = await readFile(sourceManifest, "utf8");
  } catch {
    manifestPath = builtManifest;
    manifestText = await readFile(builtManifest, "utf8");
  }
  const entries = JSON.parse(manifestText) as Array<[string, string]>;
  if (!Array.isArray(entries) || entries.some((entry) =>
    !Array.isArray(entry) || entry.length !== 2 ||
    typeof entry[0] !== "string" || typeof entry[1] !== "string"
  )) {
    throw new Error("Migration manifest is invalid");
  }
  const migrations: CanonicalMigration[] = [];
  for (const [id, relativePath] of entries) {
    const sqlPath = relativePath.startsWith("../database/")
      ? resolve(process.cwd(), "..", "database", relativePath.slice("../database/".length))
      : relativePath.startsWith("src/database/") && manifestPath === builtManifest
        ? resolve(process.cwd(), "dist/database", relativePath.slice("src/database/".length))
        : resolve(process.cwd(), relativePath);
    const sql = await readFile(sqlPath, "utf8");
    migrations.push({
      id,
      sql,
      checksum: crypto.createHash("sha256").update(sql).digest("hex"),
    });
  }
  if (new Set(migrations.map(({ id }) => id)).size !== migrations.length) {
    throw new Error("Migration manifest contains duplicate IDs");
  }
  return migrations;
}

export const LATEST_MIGRATION_ID =
  "054_web_checkout_release_approvals";

// Databases created before schema_migrations was introduced already contain
// this fixed baseline. Never derive the baseline from the current manifest:
// doing so would mark future migrations as applied without running them.
const LEGACY_BASELINE_MIGRATION_IDS = new Set([
  "001_public_content",
  "002_customer_loyalty",
  "003_ecommerce",
  "004_analytics",
  "005_payment_expansion",
  "006_commerce_expansion",
  "007_offline_devices",
  "008_operations",
  "009_pos_offline",
  "010_compliance",
  "011_capability_scope",
  "012_organization_market_configuration",
]);

export function legacyBaselineMigrations(
  migrations: Array<[string, string]>,
): Array<[string, string]> {
  return migrations.filter(([id]) => LEGACY_BASELINE_MIGRATION_IDS.has(id));
}

export async function runMigrations(
  connectionString: string,
): Promise<string[]> {
  const canonicalMigrations = await loadCanonicalMigrations();
  const client = new pg.Client({
    connectionString,
    ssl:
      process.env.DATABASE_SSL === "true"
        ? {
            rejectUnauthorized:
              process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
          }
        : false,
  });
  const applied: string[] = [];
  try {
    await client.connect();
    const expectedMigrationRole = process.env.DATABASE_MIGRATION_ROLE;
    if (process.env.NODE_ENV === "production" || expectedMigrationRole) {
      if (!expectedMigrationRole) {
        throw new Error("DATABASE_MIGRATION_ROLE is required in production");
      }
      const identity = await client.query("SELECT current_user AS role_name");
      if (identity.rows[0]?.role_name !== expectedMigrationRole) {
        throw new Error(
          "Migration database identity does not match DATABASE_MIGRATION_ROLE",
        );
      }
    }
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_id text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);

    const migrationState = await client.query(
      `SELECT COUNT(*)::int AS count,
              to_regtype('public.publication_status') IS NOT NULL AS has_legacy_schema
       FROM schema_migrations`,
    );
    if (
      migrationState.rows[0].count === 0 &&
      migrationState.rows[0].has_legacy_schema
    ) {
      // This project was initialized before schema_migrations existed. The
      // schema marker proves the numbered baseline is already present, so
      // record checksums and continue with any future migrations.
      for (const { id, checksum } of canonicalMigrations.filter((migration) =>
        LEGACY_BASELINE_MIGRATION_IDS.has(migration.id)
      )) {
        await client.query(
          "INSERT INTO schema_migrations (migration_id, checksum) VALUES ($1, $2)",
          [id, checksum],
        );
        applied.push(id);
      }
    }
    for (const { id, sql, checksum } of canonicalMigrations) {
      const prior = await client.query(
        "SELECT checksum FROM schema_migrations WHERE migration_id = $1",
        [id],
      );
      if (prior.rowCount) {
        if (prior.rows[0].checksum !== checksum)
          throw new Error(`Checksum mismatch for applied migration ${id}`);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (migration_id, checksum) VALUES ($1, $2)",
          [id, checksum],
        );
        await client.query("COMMIT");
        applied.push(id);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(
          `Migration ${id} failed: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }
    }
    return applied;
  } finally {
    await client.end();
  }
}
