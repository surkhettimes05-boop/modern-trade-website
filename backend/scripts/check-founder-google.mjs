import {generateKeyPairSync, sign} from "node:crypto";
import assert from "node:assert/strict";
import {verifyFirebaseGoogleIdToken, resetFirebaseIdentityKeyCacheForTests} from "../dist/services/firebaseIdentityService.js";

// Standalone process, ephemeral signing pair, no external accounts or network.
process.env.FIREBASE_PROJECT_ID = "test-pasalho";
const {privateKey, publicKey} = generateKeyPairSync("rsa",{modulusLength:2048});
const now = Math.floor(Date.now()/1000);
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function fixture(extra={}) {
  const payload = {
    iss:"https://securetoken.google.com/test-pasalho",aud:"test-pasalho",sub:"demo-subject",
    iat:now,exp:now+300,auth_time:now,email:"test@example.test",email_verified:true,
    firebase:{sign_in_provider:"google.com"},...extra,
  };
  const data = encode({alg:"RS256",kid:"fixture"})+"."+encode(payload);
  return data+"."+sign("RSA-SHA256",Buffer.from(data),privateKey).toString("base64url");
}
const original = globalThis.fetch;
try {
  globalThis.fetch = async () => Response.json({fixture:publicKey.export({type:"spki",format:"pem"})});
  const account = await verifyFirebaseGoogleIdToken(fixture());
  assert.equal(account.emailVerified,true);
  assert.equal(account.subject,"demo-subject");
  for(const extra of [{aud:"other-project"},{exp:now-600},{firebase:{sign_in_provider:"password"}}]){
    await assert.rejects(verifyFirebaseGoogleIdToken(fixture(extra)));
  }
  console.log("PASS Google identity verifier with local test keys, including audience, expiry and provider checks");
} finally {
  globalThis.fetch = original;
  resetFirebaseIdentityKeyCacheForTests();
}
