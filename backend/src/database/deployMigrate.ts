import "dotenv/config";
import { execFile } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { getMigrationDatabaseUrl } from "../config/environment.js";
import { runMigrations } from "./migrationRunner.js";

const execFileAsync = promisify(execFile);
if (process.env.NODE_ENV === "production" &&
    (process.env.DATABASE_URL || process.env.DATABASE_MIGRATION_ROLE !== "storesync_migrator")) {
  throw new Error("Use a dedicated migration job with only the migration connection.");
}
const connectionString = getMigrationDatabaseUrl();
const backupDir = process.env.DATABASE_BACKUP_DIR || "/var/backups/storesync";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = `${backupDir}/storesync-${stamp}-${randomUUID()}.dump`;

process.umask(0o077);
await mkdir(backupDir, { recursive: true, mode: 0o700 });
try {
  // pg_dump's errors include its argv. Keep passwords out of it and out of logs.
  const target = new URL(connectionString);
  if (target.searchParams.has("password") || target.searchParams.has("sslpassword")) {
    throw new Error("Use a standard URI with credentials in the authority.");
  }
  const password = decodeURIComponent(target.password);
  target.password = "";
  await execFileAsync(
    process.env.PG_DUMP_BIN || "pg_dump",
    ["--no-password", "--format=custom", "--file", backupPath, "--dbname", target.href],
    { env: { ...process.env, PGPASSWORD: password }, maxBuffer: 1024 * 1024 },
  );
  const dump = await stat(backupPath);
  if (!dump.isFile() || dump.size === 0) throw new Error("Empty dump");
} catch {
  throw new Error("Database backup failed. No migrations started.");
}
const applied = await runMigrations(connectionString);
console.log(
  JSON.stringify({ event: "database_migration_complete", backupPath, applied }),
);
