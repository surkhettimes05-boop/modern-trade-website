import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const qaEnv = {
  ...process.env,
  QA_MIGRATION_DB_PASSWORD:
    process.env.QA_MIGRATION_DB_PASSWORD || crypto.randomBytes(24).toString("hex"),
  QA_APP_DB_PASSWORD:
    process.env.QA_APP_DB_PASSWORD || crypto.randomBytes(24).toString("hex"),
  QA_BOOTSTRAP_ADMIN_PASSWORD:
    process.env.QA_BOOTSTRAP_ADMIN_PASSWORD ||
    `Qa!${crypto.randomBytes(24).toString("base64url")}9`,
  QA_DEMO_OTP_PHONE: process.env.QA_DEMO_OTP_PHONE || "9800000001",
  QA_DEMO_OTP_CODE: process.env.QA_DEMO_OTP_CODE || "654321",
  QA_DEMO_OTP_EXPIRES_AT:
    process.env.QA_DEMO_OTP_EXPIRES_AT ||
    new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  PLAYWRIGHT_BASE_URL:
    process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:53000",
};

function run(command, args, env = qaEnv) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env,
    // Only npm.cmd needs the Windows command shell. Invoking node.exe through
    // cmd.exe breaks when Node is installed beneath "C:\\Program Files".
    shell: process.platform === "win32" && command === npm,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

async function waitFor(url, label, attempts = 30) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (response.ok) return;
      lastError = new Error(`${label} returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`${label} did not become ready`, { cause: lastError });
}

try {
  run(process.execPath, ["scripts/qa-compose.mjs", "down", "--volumes", "--remove-orphans"]);
  run(process.execPath, ["scripts/qa-compose.mjs", "up", "-d", "--build"]);
  run(process.execPath, ["scripts/qa-verify.mjs"]);
  run(process.execPath, ["scripts/qa-restore-drill.mjs"], { ...qaEnv, NODE_ENV: "qa" });
  run(npm, ["run", "test:e2e:chromium", "--prefix", "frontend"]);

  const browseOnlyEnv = { ...qaEnv, PASALHO_BROWSE_ONLY: "true" };
  run(
    process.execPath,
    ["scripts/qa-compose.mjs", "up", "-d", "--force-recreate", "frontend"],
    browseOnlyEnv,
  );
  await waitFor("http://127.0.0.1:53000/", "Browse-only frontend");
  run(
    npm,
    [
      "run",
      "test:e2e",
      "--prefix",
      "frontend",
      "--",
      "tests/catalog-preview.spec.ts",
      "--project=chromium-desktop",
      "--project=chromium-mobile",
      "--workers=1",
      "--reporter=line",
    ],
    browseOnlyEnv,
  );
} catch (error) {
  spawnSync(
    process.execPath,
    [
      "scripts/qa-compose.mjs",
      "logs",
      "--no-color",
      "qa-migrate",
      "qa-seed",
      "qa-bootstrap",
      "backend",
      "frontend",
    ],
    { stdio: "inherit", env: qaEnv },
  );
  throw error;
} finally {
  const cleanup = spawnSync(
    process.execPath,
    ["scripts/qa-compose.mjs", "down", "--remove-orphans"],
    { stdio: "inherit", env: qaEnv },
  );
  if (cleanup.status !== 0) {
    console.error("QA cleanup failed; inspect running containers manually");
  }
}
