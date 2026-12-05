const cacheName = 'vitrinops-shell-8';
const files = ['./','./index.html','./assets/app.css','./assets/app.js','./assets/vendor.js','./assets/vitrinops.webp','./assets/icon-32.png','./assets/icon-180.png','./assets/icon-192.png','./assets/icon-512.png','./manifest.webmanifest'];
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('vitrinops-shell-') && name !== cacheName) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  const path = new URL(event.request.url);
  const iconSlug=path.searchParams.get('pwa-icon'), size=Number(path.searchParams.get('size'));
  if(iconSlug&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(iconSlug)&&[192,512].includes(size)){
    event.respondWith(brandedIcon(iconSlug,size));
    return;
  }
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
async function getBrand(slug) {
  const response=await fetch(api+'/rest/v1/rpc/vo_brand',{method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({slug_arg:slug})});
  return response.ok?(await response.json())[0]:null;
}
async function brandedIcon(slug,size) {
  const fallback=new URL('assets/icon-'+size+'.png',self.registration.scope);
  try {
    const brand=await getBrand(slug);
    if(brand?.logo&&typeof OffscreenCanvas==='function'){
      const url=api+'/storage/v1/object/public/vo-brand/'+brand.logo;
      const response=await fetch(url);
      if(response.ok){
        const image=await createImageBitmap(await response.blob());
        const canvas=new OffscreenCanvas(size,size), context=canvas.getContext('2d');
        const scale=Math.min(size/image.width,size/image.height);
        const w=image.width*scale,h=image.height*scale;
        context.fillStyle='#f2f5fa';context.fillRect(0,0,size,size);
        context.drawImage(image,(size-w)/2,(size-h)/2,w,h);image.close();
        return new Response(await canvas.convertToBlob({type:'image/png'}),{headers:{'Content-Type':'image/png'}});
      }
    }
  } catch {}
  return (await caches.match(fallback.href))||fetch(fallback);
}
async function brandedManifest(slug) {
  const base=self.registration.scope;
  const start=new URL(base);
  start.searchParams.set('store',slug);
  let brand;
  try {brand=await getBrand(slug);} catch {brand=null;}
  const icons=[192,512].map(size=>{
    const url=new URL(base);
    url.searchParams.set('pwa-icon',slug);url.searchParams.set('size',size);
    return {src:url.href,sizes:size+'x'+size,type:'image/png',purpose:'any'};
  });
  return new Response(JSON.stringify({
    id:start.href,name:brand?.name?brand.name+' VitrinOPS':'VitrinOps',short_name:brand?.name?brand.name+' VitrinOPS':'VitrinOps',
    start_url:start.href,scope:base,lang:'az',display:'standalone',
    theme_color:brand?.color||'#101b30',background_color:'#f2f5fa',icons
  }),{headers:{'Content-Type':'application/manifest+json','Cache-Control':'no-store'}});
}
