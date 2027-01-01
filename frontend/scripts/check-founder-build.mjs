// From frontend, run node scripts/check-founder-build.mjs with Node 22.18+.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const config = {
  NODE_ENV: 'production', NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED: 'true',
  NEXT_PUBLIC_FIREBASE_WEB_API: 'fixture-only',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'example.firebaseapp.com',
  NEXT_PUBLIC_FIREBASE_APP_ID: '1:123456:web:abcdef',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'example',
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '123456',
};
function build(overrides) {
  const result = spawnSync(process.execPath, ['next.config.ts'], {
    env: { ...config, ...overrides }, encoding: 'utf8',
  });
  assert.ifError(result.error);
  return result;
}
assert.equal(build({}).status, 0);
assert.match(build({ NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '12' }).stderr, /matching Firebase/);
assert.match(build({ NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'other.firebaseapp.com' }).stderr, /matching Firebase/);
assert.match(build({ NEXT_PUBLIC_FIREBASE_WEB_API: '' }).stderr, /requires NEXT_PUBLIC_FIREBASE_WEB_API/);
assert.equal(build({ NEXT_PUBLIC_FIREBASE_WEB_API: '', NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED: 'false' }).status, 0);
console.log('PASS founder login configuration and catalogue-only builds');
