// Upgrade only for databases that issued passes before migration 056.
// Read a previously issued pass from protected stdin. Never print the pass or key.

import { closePool, getPool } from "../dist/database/connection.js";
import { founderPass, keyMarker } from "../dist/services/founderPass.js";
const key = process.env.FOUNDER_PASS_SECRET;
if (!key || key.length < 32 || process.stdin.isTTY) throw Error("Use protected stdin and the original server key");
let input = "";
for await (const chunk of process.stdin) {
  input += chunk;
  if (input.length > 256) throw Error("Expected one pass");
}
const proof = input.trim();
const slot = /^F1\.([1-9]\d{0,3})\./.exec(proof)?.[1];
if (!slot) throw Error("Expected a prior founder pass");
try {
  const db = getPool();
  const {rows} = await db.query(
    "SELECT founder_number,joined_at,mobile_digest,referral_code FROM founding_members WHERE campaign_key='FOUNDING_1000' AND founder_number=$1", [Number(slot)]);
  if (!rows[0] || founderPass(rows[0]) !== proof) throw Error("Original pass does not match this database and key");
  const result = await db.query(
    "UPDATE founding_campaign_state SET registration_key_marker=$1 WHERE campaign_key='FOUNDING_1000' AND registration_key_marker IS NULL", [keyMarker(key)]);
  if (result.rowCount !== 1) throw Error("No change. Check the existing campaign key marker");
  console.log("Original campaign key confirmed");
} finally {
  await closePool();
}
