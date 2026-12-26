import "dotenv/config";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import { promisify } from "node:util";
import pg from "pg";
import { getMigrationDatabaseUrl } from "../config/environment.js";
import { runMigrations } from "./migrationRunner.js";

const execFileAsync = promisify(execFile);
const connectionString = getMigrationDatabaseUrl();
const backupDir = process.env.DATABASE_BACKUP_DIR || "/var/backups/storesync";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = `${backupDir}/storesync-${stamp}-${randomUUID()}.dump`;

// A pooled endpoint and its direct endpoint can have different hostnames.
// Verify both roles actually see the same database before a startup migration.
async function checkStartupTarget() {
  const { DATABASE_URL, DATABASE_MIGRATION_ROLE, DATABASE_RUNTIME_ROLE } =
    process.env;
  if (
    !DATABASE_URL ||
    !DATABASE_MIGRATION_ROLE ||
    !DATABASE_RUNTIME_ROLE ||
    DATABASE_MIGRATION_ROLE === DATABASE_RUNTIME_ROLE
  ) {
    throw new Error("Separate runtime and migration roles are required");
  }
  const options = {
    connectionTimeoutMillis: 15000,
    ssl:
      process.env.DATABASE_SSL === "true"
        ? {
            rejectUnauthorized:
              process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
          }
        : undefined,
  };
  const migration = new pg.Client({ ...options, connectionString });
  const runtime = new pg.Client({ ...options, connectionString: DATABASE_URL });
  const key = randomBytes(8).readBigInt64BE().toString();
  const query =
    "SELECT current_user AS role, pg_try_advisory_xact_lock($1::bigint) AS acquired";
  try {
    await migration.connect();
    await runtime.connect();
    await migration.query("BEGIN");
    const owner = (await migration.query(query, [key])).rows[0];
    const app = (await runtime.query(query, [key])).rows[0];
    if (
      !owner.acquired ||
      app.acquired ||
      owner.role !== DATABASE_MIGRATION_ROLE ||
      app.role !== DATABASE_RUNTIME_ROLE
    ) {
      throw new Error("Database target or role mismatch");
    }
    const history = await migration.query(
      "SELECT migration_id FROM public.schema_migrations ORDER BY applied_at DESC LIMIT 1",
    );
    if (!history.rowCount) throw new Error("Missing migration history");
    console.log(
      JSON.stringify({
        event: "migration_target_verified",
        previous: history.rows[0].migration_id,
      }),
    );
  } catch {
    throw new Error(
      "Could not verify the runtime database, migration ledger and roles. No changes applied.",
    );
  } finally {
    await Promise.allSettled([migration.end(), runtime.end()]);
  }
}

if (process.env.RUN_DEPLOY_MIGRATIONS_ON_START === "true") {
  await checkStartupTarget();
}

process.umask(0o077);
await mkdir(backupDir, { recursive: true, mode: 0o700 });
try {
  // Keep the password out of the command line and child-process error logs.
  const target = new URL(connectionString);
  if (
    target.searchParams.has("password") ||
    target.searchParams.has("sslpassword")
  ) {
    throw new Error("Unsupported password parameter");
  }
  const password = decodeURIComponent(target.password);
  target.password = "";
  await execFileAsync(
    process.env.PG_DUMP_BIN || "pg_dump",
    [
      "--no-password",
      "--format=custom",
      "--file",
      backupPath,
      "--dbname",
      target.href,
    ],
    { env: { ...process.env, PGPASSWORD: password }, maxBuffer: 1024 * 1024 },
  );
  const dump = await stat(backupPath);
  if (!dump.isFile() || !dump.size) throw new Error("Empty dump");
  console.log(
    JSON.stringify({ event: "database_backup_complete", bytes: dump.size }),
  );
} catch (error) {
  const stderr = (error as { stderr?: string }).stderr ?? "";
  const reason = stderr.match(
    /server version mismatch|permission denied|password authentication failed|connection refused|could not translate host name|no pg_hba.conf entry|row-level security|SSL error/i,
  );
  throw new Error(
    `Database backup failed (${reason?.[0] ?? "check pg_dump and database access"}). No migrations started.`,
  );
}
try {
  const applied = await runMigrations(connectionString);
  console.log(
    JSON.stringify({
      event: "database_migration_complete",
      backupPath,
      applied,
    }),
  );
} catch (error) {
  const message = error instanceof Error ? error.message : "";
  const failure = message.match(
    /Checksum mismatch for applied migration \w+|Migration \w+ failed|Migration database identity does not match DATABASE_MIGRATION_ROLE/,
  );
  const code = (error as { cause?: { code?: string } }).cause?.code;
  throw new Error(
    `${failure?.[0] ?? "Database migration failed"}${code && /^[A-Z0-9]{5}$/.test(code) ? " SQLSTATE " + code : ""}`,
  );
}
