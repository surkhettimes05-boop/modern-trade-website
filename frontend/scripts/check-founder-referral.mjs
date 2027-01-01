// Run with Node 22.18+ from frontend. No external services required.
import assert from "node:assert/strict";
import {isFounderReferral, isClosedCustomerRoute, shouldBlockBrowseOnlyMutation} from "../src/lib/publicLaunch.ts";
const env = {PASALHO_PREOPEN_FOUNDERS:"true", NEXT_PUBLIC_FOUNDING_SIGNUP_ENABLED:"true"};
const query = new URLSearchParams("next=/founding-1000");
assert.equal(isFounderReferral("/r/hari",query,env), true);
for (const flag of Object.keys(env)) assert.equal(isFounderReferral("/r/hari",query,{...env,[flag]:"false"}),false);
for (const path of ["/creator","/r/hari/admin","/account","/checkout","/r/.."]) {
  assert.equal(isFounderReferral(path,query,env),false);
  assert.equal(isClosedCustomerRoute(path,env),true);
}
for(const q of ["","next=//invalid.test","next=/founding-1000&next=/"]) {
  assert.equal(isFounderReferral("/r/hari",new URLSearchParams(q),env),false);
}
for(const path of ["/api/auth/google","/api/founders/join"]) assert.equal(shouldBlockBrowseOnlyMutation(path,"POST",env),false);
assert.equal(shouldBlockBrowseOnlyMutation("/api/checkout/cod","POST",env),true);
console.log("PASS pre-opening founder referrals with checkout and creator accounts closed");
