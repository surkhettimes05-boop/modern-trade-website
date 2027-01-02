import assert from 'node:assert/strict';
import { loadPreviewRows } from '../src/lib/loadPreviewRows.ts';

// Run in a separate Node process. Skip the wait but verify the retry schedule.
const original = globalThis.setTimeout;
const waits = [];
globalThis.setTimeout = (callback, ms) => { waits.push(ms); queueMicrotask(callback); };
try {
  for (const [series, expected] of [
    [[502, 503, 504, 200], true], [[429], false], [[401], false], [[500], false],
    [[0, 200], true], [[502, 502, 502, 502], false], [[200], true], [[201], false],
  ]) {
    waits.length = 0;
    let calls = 0;
    const read = async () => {
      const status = series[calls++];
      if (!status) throw new Error('Network unavailable');
      return Response.json(status === 201 ? {} : [], { status });
    };
    const result = loadPreviewRows('/products', new AbortController().signal, read, () => {});
    if (expected) assert.deepEqual(await result, []);
    else await assert.rejects(result);
    assert.equal(calls, series.length);
    assert.deepEqual(waits, [3000, 12000, 25000].slice(0, calls - 1));
  }
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(loadPreviewRows('/products', controller.signal, async () => Response.json([]), () => {}), { name: 'AbortError' });
  let reads = 0;
  const disrupted = new AbortController();
  const recovered = await loadPreviewRows('/categories', disrupted.signal, async () => {
    if (++reads === 1) return new Response(new ReadableStream({start(c){c.error(new TypeError('interrupted'));}}));
    return Response.json([{name:'Pulses'}]);
  }, () => {});
  assert.deepEqual(recovered, [{name:'Pulses'}]);
  assert.equal(reads, 2);
  await assert.rejects(loadPreviewRows('/products', disrupted.signal, async () => {
    disrupted.abort();
    return Response.json([{name:'stale'}]);
  }, () => {}), {name:'AbortError'});
  console.log('11 catalogue recovery checks passed');
} finally {
  globalThis.setTimeout = original;
}
