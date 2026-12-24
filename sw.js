const V='drevo-v176',FILES=['./','index.html','manifest.webmanifest','manifest-dark.webmanifest','manifest-auto.webmanifest','icon-192.png','icon-512.png','icon-apple.png','favicon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k.indexOf('drevo-bg')).map(k=>caches.delete(k)))));self.clients.claim();});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||e.request.url.indexOf('/bg/')>0)return;
  const net=fetch(e.request).then(r=>{if(r.ok||r.type==='opaque'){const c=r.clone();e.waitUntil(caches.open(V).then(x=>x.put(e.request,c)));}return r;});
  const kept=()=>caches.match(e.request,{ignoreSearch:true});
  const slow=e.request.mode==='navigate'&&e.request.cache!=='reload'?new Promise(ok=>setTimeout(ok,3000)).then(kept).then(r=>r||net):null;
  e.waitUntil(net.catch(()=>0));
  e.respondWith((slow?Promise.race([net,slow]):net).catch(()=>kept().then(r=>r||caches.match('index.html'))));});
