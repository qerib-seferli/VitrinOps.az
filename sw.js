const base = new URL(self.registration.scope);
const prefix = 'vitrinops-offline:' + base.pathname + ':';
const cacheName = prefix + 'v6';
const offline = new URL('offline.html', base).href;
const resources = [
  offline,
  new URL('assets/css/app.css', base).href,
  new URL('assets/brand/VitrinOps-Logo-1200x300px.png', base).href,
];

self.addEventListener('install', event => {
  const requests = resources.map(url => new Request(url, { cache: 'reload' }));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;

  if (request.mode === 'navigate' || resources.includes(url.href)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return await cache.match(request.mode === 'navigate' ? offline : request) || Response.error();
    }));
  }
});
