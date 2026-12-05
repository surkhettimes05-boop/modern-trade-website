import "dotenv/config";
import { execFile } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { getMigrationDatabaseUrl } from "../config/environment.js";
import { backupDirectory } from "./backupSafety.js";
import { runMigrations } from "./migrationRunner.js";

const execFileAsync = promisify(execFile);
const connectionString = getMigrationDatabaseUrl();
const backupDir = backupDirectory();
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupPath = join(backupDir, `storesync-${stamp}.dump`);

await mkdir(backupDir, { recursive: true });
await execFileAsync(
  process.env.PG_DUMP_BIN || "pg_dump",
  ["--format=custom", "--file", backupPath, connectionString],
  { maxBuffer: 1024 * 1024 },
);
if ((await stat(backupPath)).size === 0) {
  throw new Error("Migration backup archive is empty");
}
await execFileAsync(
  process.env.PG_RESTORE_BIN || "pg_restore",
  ["--list", backupPath],
  { maxBuffer: 16 * 1024 * 1024 },
);
const applied = await runMigrations(connectionString);
console.log(
  JSON.stringify({ event: "database_migration_complete", backupPath, applied }),
);
