import assert from 'node:assert/strict';
import { verify } from './verify-live.mjs';
const revision = 'a'.repeat(40);
const fixture = [{ revision, channel:'prelaunch' },'Browse published products',
  [{id:1,name:'Dal',price:'200',category_id:3}], [{id:'3',name:'Pulses'}]];
function reader(index = -1, replacement) {
  let count = 0;
  return async (url, options) => {
    assert.equal(new URL(url).origin, 'https://modern-trade-website.surkhettimes05.workers.dev');
    assert.equal(options.method, 'GET');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const i = count++;
    if (i === index) return replacement;
    return i === 1 ? new Response(fixture[i], {headers:{'content-type':'text/html'}}) : Response.json(fixture[i]);
  };
}
assert.deepEqual(await verify(revision,reader()), {products:1,categories:1});
for (const [index,replacement,reason] of [
  [0,Response.json({}),/mismatch/],
  [1,new Response('Please wait',{headers:{'content-type':'text/html'}}),/heading/],
  [2,new Response('Gateway error',{status:502}),/HTTP 502/],
  [2,Response.json([]),/priced/],
  [2,Response.json([{id:1,name:'Tea',price:0}]),/priced/],
  [3,Response.json([]),/No categories/],
  [3,Response.json([{id:4,name:'Rice'}]),/matches/],
  [3,new Response('HTML'),/expected JSON/],
  [2,Response.json({}),/Invalid catalogue/]
]) await assert.rejects(verify(revision,reader(index,replacement)),reason);
console.log('10 release probe checks passed');
