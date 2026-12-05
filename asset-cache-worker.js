const prefix = 'motion-atlas-media-';
const limit = 256 * 1024 * 1024;
const fileLimit = 16 * 1024 * 1024;
const video = /\.(mp4|webm|m4v|mov|m3u8)(\?|$)/i;
importScripts(new URL('data/asset-sources.js', self.location.href));
const manifest = self.MotionAtlasAssetSources;
const version = /^[a-f\d]{40}$/i.test(manifest.commit ?? '') ? manifest.commit : 'dev';
const cacheName = `${prefix}v2-${version}`;
const published = new Set(version !== 'dev' ? Object.values(manifest.assets)
  .filter(asset => asset.bytes <= fileLimit && !video.test(asset.url))
  .map(asset => asset.url) : []);

let writing = Promise.resolve();
let generation = 0, cleared = 0;
const evicted = new Map();
const current = (url, started) => started >= cleared && started >= (evicted.get(url) ?? 0);
const bytesOf = response => Number(response.headers.get('Content-Length'));
const cacheURL = url => url.split('#', 1)[0];

function allowed(url) {
  return published.has(url.split(/[?#]/, 1)[0]);
}

function write(operation) {
  const pending = writing.then(operation);
  writing = pending.catch(() => {});
  return pending;
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  try {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
  } catch { /* Storage is optional; network loading remains available. */ }
  await self.clients.claim();
})()));

async function save(url, response, started, replace) {
  if (!current(url, started)) {
    response.body?.cancel().catch(() => {});
    return;
  }
  const reader = response.body?.getReader();
  const chunks = [];
  let bytes = 0;
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > fileLimit || !current(url, started)) {
          reader.cancel().catch(() => {});
          return;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  return write(async () => {
    if (!current(url, started)) return;
    const cache = await caches.open(cacheName);
    const [keys, responses] = await Promise.all([cache.keys(), cache.matchAll()]);
    if (!current(url, started)) return;
    const previous = keys.findIndex(key => key.url === url);
    if (previous !== -1 && !replace) return;
    let total = responses.reduce((sum, item) => sum + bytesOf(item), bytes);
    if (previous !== -1) total -= bytesOf(responses[previous]);
    for (let i = 0; i < keys.length && total > limit; i++) {
      if (i === previous) continue;
      await cache.delete(keys[i]);
      total -= bytesOf(responses[i]);
    }
    if (!current(url, started)) return;
    const headers = new Headers(response.headers);
    headers.delete('Content-Encoding');
    headers.set('Content-Length', String(bytes));
    await cache.put(url, new Response(new Blob(chunks), { status: 200, statusText: response.statusText, headers }));
  });
}

async function load(request, url, started) {
  const tagged = request.headers.get('x-atlas-bypass') === '1';
  const bypass = tagged || request.cache === 'reload';
  if (!bypass) {
    try {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(url);
      if (cached && current(url, started)) return { response: cached };
    } catch { /* Use ordinary network loading when storage is unavailable. */ }
  }
  const options = {};
  if (request.mode === 'no-cors') Object.assign(options, { mode: 'cors', credentials: 'omit' });
  if (bypass || evicted.has(url)) options.cache = 'reload';
  if (tagged) {
    options.headers = new Headers(request.headers);
    options.headers.delete('x-atlas-bypass');
  }
  const response = await fetch(Object.keys(options).length ? new Request(request, options) : request);
  const copy = response.status === 200 && response.type !== 'opaque' ? response.clone() : null;
  return { response, copy, bypass };
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode === 'navigate' || request.cache === 'no-store' ||
      request.destination === 'video' || request.headers.has('Range') || !allowed(request.url)) return;
  const url = cacheURL(request.url);
  const started = generation;
  const pending = load(request, url, started);
  event.respondWith(pending.then(result => result.response));
  event.waitUntil(pending.then(({ copy, bypass }) => copy && save(url, copy, started, bypass)).catch(() => {}));
});

async function status() {
  const cache = await caches.open(cacheName);
  const responses = await cache.matchAll();
  return { available: true, files: responses.length,
    bytes: responses.reduce((sum, response) => sum + bytesOf(response), 0), limit };
}

self.addEventListener('message', event => {
  const { type, urls } = event.data ?? {};
  if (type === 'atlas-cache-remember') {
    const started = generation;
    event.waitUntil((async () => {
      for (const url of new Set(urls.filter(allowed).map(cacheURL))) {
        if (!current(url, started)) continue;
        try {
          const { response, copy } = await load(new Request(url, { mode: 'cors', credentials: 'omit' }), url, started);
          response.body?.cancel().catch(() => {});
          if (copy) await save(url, copy, started, false);
        } catch { /* Warming never delays a page opening. */ }
      }
    })());
    return;
  }
  let pending;
  if (type === 'atlas-cache-clear') {
    cleared = ++generation;
    evicted.clear();
    pending = write(() => caches.delete(cacheName));
  } else if (type === 'atlas-cache-evict') {
    const targets = urls.filter(allowed).map(cacheURL);
    generation++;
    for (const url of targets) evicted.set(url, generation);
    pending = write(async () => {
      const cache = await caches.open(cacheName);
      await Promise.all(targets.map(url => cache.delete(url)));
    });
  } else if (type === 'atlas-cache-status') pending = writing;
  else return;
  event.waitUntil(pending.then(type === 'atlas-cache-evict' ? () => ({ available: true }) : status)
    .then(result => event.ports[0]?.postMessage(result))
    .catch(() => event.ports[0]?.postMessage({ available: false, files: 0, bytes: 0, limit })));
});
