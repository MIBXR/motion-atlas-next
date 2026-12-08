import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../../asset-cache-worker.js', import.meta.url), 'utf8');
const baseUrl = 'https://media.example/commit/';
const sample = 'previews/new image.png';
const url = baseUrl + encodeURI(sample);

function worker({ assets, stored = new Set(), bytes = 3 } = {}) {
  const events = new Map();
  const calls = [];
  const cache = {
    match(key) { calls.push('match'); return stored.has(key) ? new Response() : undefined; },
    put(key) { calls.push('put'); stored.add(key); },
    keys() { return [...stored].map(url => ({ url })); },
    delete(key) { return stored.delete(key.url); },
  };
  const context = {
    URL, Request, Response, Headers,
    self: { location: new URL('https://atlas.example/worker.js'), addEventListener: (name, fn) => events.set(name, fn) },
    importScripts() {
      if (!assets) throw new Error('missing manifest');
      context.MotionAtlasAssetSources = { commit: 'a'.repeat(40), baseUrl, assets };
    },
    caches: { open() { calls.push('open'); return cache; }, match: cache.match },
    fetch() { calls.push('fetch'); return new Response(new Uint8Array(bytes)); },
  };
  vm.runInNewContext(script, context);
  async function request(options) {
    let response;
    const pending = [];
    events.get('fetch')({
      request: new Request(url, options),
      respondWith(value) { response = value; }, waitUntil(value) { pending.push(value); },
    });
    const result = await response;
    await Promise.all(pending);
    return result;
  }
  return { events, calls, request, stored };
}

test('worker registers handlers when loading the manifest throws', () => {
  assert.deepEqual([...worker().events.keys()].sort(), ['activate', 'fetch', 'install', 'message']);
});

test('no-store passes through without touching storage or fetching in the worker', async () => {
  const w = worker({ assets: { [sample]: 3 } });
  assert.equal(await w.request({ cache: 'no-store' }), undefined);
  assert.deepEqual(w.calls, []);
});

test('only a complete response with the declared byte count is stored', async () => {
  for (const bytes of [2, 3, 4]) {
    const w = worker({ assets: { [sample]: 3 }, bytes });
    assert.equal((await w.request()).status, 200);
    assert.equal(w.stored.has(url), bytes === 3);
  }
});

test('a new response over the cache budget evicts the oldest entry', async () => {
  const assets = { [sample]: 3 };
  const stored = new Set();
  for (let i = 0; i < 16; i++) {
    const path = 'previews/' + i + '.png';
    assets[path] = 16 * 1024 * 1024;
    stored.add(baseUrl + path);
  }
  const [, ...retained] = stored;
  const w = worker({ assets, stored });
  await w.request();
  assert.deepEqual([...stored], [...retained, url]);
});
