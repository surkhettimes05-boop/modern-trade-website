// Cloudflare Workers Builds runs both commands in a disposable frontend checkout.
// A release always uses its checked-out revision. Never fetch a different commit.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const worker = 'modern-trade-website';
const origin = 'https://modern-trade-website.surkhettimes05.workers.dev';
const api = 'https://storesync-backend-dg8z.onrender.com';
const env = { ...process.env, NEXT_PUBLIC_PRELAUNCH_LOCK: 'true', PASALHO_BROWSE_ONLY: 'true',
  NEXT_PUBLIC_SITE_URL: origin, NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED: 'false',
  NEXT_PUBLIC_ENABLE_CREATOR_PORTAL: 'false', NEXT_TELEMETRY_DISABLED: '1' };
function run(bin, args) {
  const result = spawnSync(bin, args, { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
function signature() {
  return createHash('sha256').update(readFileSync('.next/BUILD_ID')).update(env.WORKERS_CI_COMMIT_SHA || '').digest('hex');
}
const stamp = '.next/pasalho-prelaunch-verified';
switch (process.argv[2]) {
  case 'build':
    if (env.WORKERS_CI && !/^[a-f0-9]{40}$/.test(env.WORKERS_CI_COMMIT_SHA || '')) throw new Error('Cloudflare revision missing');
    if (/^[a-f0-9]{40}$/.test(env.WORKERS_CI_COMMIT_SHA || '')) {
      writeFileSync('public/pasalho-release.json', JSON.stringify({channel: 'prelaunch', revision: env.WORKERS_CI_COMMIT_SHA}) + '\n');
    }
    run('node', ['scripts/test-verify-live.mjs']);
    run('node', ['--experimental-strip-types', 'scripts/test-catalogue-recovery.mjs']);
    run('npx', ['--no-install','playwright','test','storefront-discovery.spec.ts','--project=chromium-desktop','--grep','search respects|variant links|native names','--reporter=list']);
    run('npm', ['run','build']);
    writeFileSync(stamp, signature());
    break;
  case 'deploy':
    if (readFileSync(stamp,'utf8') !== signature()) throw new Error('Prelaunch build verification missing');
    if (env.WORKERS_CI_BRANCH && env.WORKERS_CI_BRANCH !== 'cloudflare/pasalho-prelaunch-v2') throw new Error('Unexpected release branch');
    // The automatic OpenNext adapter uses the package name for its Worker self-binding.
    run('npm', ['pkg','set','name=' + worker]);
    run('npx', ['--yes','wrangler@4.177.0','deploy','--name',worker,'--var','API_URL:'+api,'--var','PASALHO_BROWSE_ONLY:true','--var','NEXT_PUBLIC_PRELAUNCH_LOCK:true','--var','NEXT_PUBLIC_SITE_URL:'+origin]);
    // Wrangler has already published. A failed check flags the release for
    // investigation without rolling back an unrelated later revision.
    if (env.WORKERS_CI_COMMIT_SHA) run('node', ['scripts/verify-live.mjs', env.WORKERS_CI_COMMIT_SHA]);
    break;
  default: throw new Error('Expected build or deploy');
}
