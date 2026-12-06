import { execFileSync } from "node:child_process";

// This runs only against the isolated storesync-qa Compose project after seed.
// It does not use deployment credentials or a production database URL.
const compose = [
  "compose", "-f", "docker-compose.qa.yml", "--project-name", "storesync-qa",
  "exec", "-T", "postgres",
];
const sourceDatabase = "storesync_qa";
const restoredDatabase = "storesync_restore_check";
const archive = "/tmp/storesync-qa-restore-check.dump";
const user = "storesync_migrator";

if (process.env.NODE_ENV !== "qa") {
  throw new Error("The restore drill requires NODE_ENV=qa");
}

function postgres(command, args) {
  return execFileSync("docker", [...compose, command, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  }).trim();
}

function databaseState(database) {
  const query = `
    SELECT json_build_object(
      'migrations', (SELECT count(*) FROM public.schema_migrations),
      'migration_checksums', (SELECT md5(coalesce(string_agg(migration_id || ':' || checksum, '|' ORDER BY migration_id), '')) FROM public.schema_migrations),
      'stores', (SELECT count(*) FROM public.stores),
      'products', (SELECT count(*) FROM public.products),
      'staff', (SELECT count(*) FROM public.staff),
      'delivery_zones', (SELECT count(*) FROM public.delivery_zones),
      'web_orders', (SELECT count(*) FROM public.web_orders),
      'order_events', (SELECT count(*) FROM public.order_events)
    )::text;
  `;
  return JSON.parse(
    postgres("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-U", user, "-d", database, "-Atc", query]),
  );
}

let createdRestoreDatabase = false;
try {
  const original = databaseState(sourceDatabase);
  if (original.migrations < 1 || original.stores < 1 || original.products < 1) {
    throw new Error("QA source database has not been migrated and seeded");
  }

  postgres("pg_dump", ["-U", user, "-d", sourceDatabase, "-Fc", "-f", archive]);
  if (!postgres("pg_restore", ["--list", archive]).includes("TABLE DATA")) {
    throw new Error("QA backup archive has no table data");
  }

  postgres("createdb", ["-U", user, restoredDatabase]);
  createdRestoreDatabase = true;
  postgres("pg_restore", [
    "-U", user,
    "-d", restoredDatabase,
    "--exit-on-error",
    "--single-transaction",
    "--no-owner",
    "--no-acl",
    archive,
  ]);

  const restored = databaseState(restoredDatabase);
  if (JSON.stringify(restored) !== JSON.stringify(original)) {
    throw new Error(`QA restore mismatch: source=${JSON.stringify(original)}, restored=${JSON.stringify(restored)}`);
  }
  console.log(`PostgreSQL QA restore: ${original.migrations} migrations and seeded operational records match`);
} finally {
  try {
    if (createdRestoreDatabase) {
      postgres("dropdb", ["-U", user, "--if-exists", restoredDatabase]);
    }
  } finally {
    postgres("rm", ["-f", archive]);
  }
}
