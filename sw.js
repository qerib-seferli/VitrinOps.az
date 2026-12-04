const cacheName = 'vitrinops-shell-2';
const files = ['./','./index.html','./assets/app.css','./assets/app.js','./assets/vendor.js','./assets/vitrinops.webp','./assets/icon-32.png','./assets/icon-180.png','./assets/icon-192.png','./assets/icon-512.png','./manifest.webmanifest'];
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('vitrinops-shell-') && name !== cacheName) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  const path = new URL(event.request.url);
  const slug=path.searchParams.get('pwa-manifest');
  if(slug && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    event.respondWith(brandedManifest(slug));
  } else if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
  } else if (files.some(file => new URL(file,self.registration.scope).pathname === path.pathname)) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
  }
});

const api = 'https://nidckovpvqluzemkbuxn.supabase.co';
const publicKey = 'sb_publishable_UhQC5S2aI4z4QQchoyqfzw_x2XmNGV4';
async function brandedManifest(slug) {
  const base = self.registration.scope;
  const start = new URL(base);
  start.searchParams.set('store',slug);
  let brand;
  try {
    const response=await fetch(api+'/rest/v1/rpc/vo_brand',{method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({slug_arg:slug})});
    if(response.ok) [brand]=await response.json();
  } catch {
    brand=null;
  }
  const icons=[192,512].map(size=>({src:new URL('assets/icon-'+size+'.png',base).href,sizes:size+'x'+size,type:'image/png',purpose:'any'}));
  if(brand?.logo) icons.unshift({src:api+'/storage/v1/object/public/vo-brand/'+brand.logo,sizes:'any',type:'image/jpeg',purpose:'any'});
  return new Response(JSON.stringify({
    id:start.href,name:brand?.name||'VitrinOps',short_name:brand?.name||'VitrinOps',
    start_url:start.href,scope:base,lang:'az',display:'standalone',
    theme_color:brand?.color||'#101b30',background_color:'#f2f5fa',icons
  }),{headers:{'Content-Type':'application/manifest+json','Cache-Control':'no-store'}});
}
