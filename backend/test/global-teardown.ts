import { execFileSync } from "node:child_process";
import { readFile, realpath, rm, unlink } from "node:fs/promises";
import { basename, isAbsolute, relative } from "node:path";
import { tmpdir } from "node:os";
import { postgresBinary } from "./database-config";

export default async function globalTeardown() {
  if (process.env.TEST_DATABASE_URL) return;
  try {
    const dataPath = (await readFile(`${process.cwd()}/.test-postgres-data-path`, "utf8")).trim();
    const root = await realpath(process.env.STORESYNC_TEST_TEMP_DIR || tmpdir());
    const target = await realpath(dataPath);
    const withinRoot = relative(root, target);
    if (!withinRoot || withinRoot.startsWith("..") || isAbsolute(withinRoot) ||
        !/^storesync-jest-postgres-[A-Za-z0-9]+$/.test(basename(target))) {
      throw new Error("Refusing to clean an unexpected PostgreSQL test directory");
    }
    execFileSync(postgresBinary("pg_ctl"), ["-D", dataPath, "-m", "fast", "stop"], { timeout: 30_000 });
    await rm(target, { recursive: true, force: true });
    await unlink(`${process.cwd()}/.test-postgres-data-path`);
  } catch {
    // The cluster may already be stopped; the marker is intentionally retained for diagnosis.
  }
}
