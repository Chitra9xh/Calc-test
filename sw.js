// The build fills these from the same fingerprints used to verify the live release.
const release = "";
const assets = [];
const prefix = '100ms:' + self.registration.scope + ':';
const cacheName = prefix + release;
const files = new Map(assets.map(([path,integrity]) => [new URL(path,self.registration.scope).href,integrity]));

self.addEventListener('install', event => {
  if (!release) return; // Source development stays network-only; the built app supports offline use.
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      await cache.addAll(assets.map(([path,integrity]) => new Request(new URL(path,self.registration.scope),{cache:'reload',integrity})));
      // Complete releases can take over without waiting for every old tab to close.
      await self.skipWaiting();
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});

// Existing pages retain their running state until the user elects to reload.
self.addEventListener('activate', event => {
  if (release) event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))))
  ]));
});

self.addEventListener('fetch', event => {
  if (!release || event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = ''; url.hash = '';
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  if (!files.has(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.href)) || fetch(new Request(event.request,{integrity:files.get(url.href)}))));
});
