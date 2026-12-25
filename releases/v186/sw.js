const V='drevo-v186',PAGE='./',FILES=['manifest.webmanifest','manifest-dark.webmanifest','manifest-auto.webmanifest','icon-192.png','icon-512.png','icon-apple.png','favicon.png'];
/* straight from the site, past the browser's own ten-minute memory: otherwise the page of the version before could be kept under the new name */
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll([PAGE,...FILES].map(f=>new Request(f,{cache:'no-cache'})))));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k.startsWith('drevo-v')).map(k=>caches.delete(k)))));self.clients.claim();});
const home=new URL('./',self.location).pathname;
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url),at=u.pathname.slice(home.length);
  /* only the app itself is kept: not what is asked anew every minute, not the panel, not trial versions, not other sites */
  if(q.method!=='GET'||q.cache==='no-store'||u.origin!==self.location.origin||!u.pathname.startsWith(home)||/^(releases|admin)\//.test(at)||/^(version|room)\.json$/.test(at))return;
  /* one copy of the page, whatever follows the question mark in the link */
  const page=at===''||at==='index.html',key=page?PAGE:home+at,go=q.mode==='navigate';
  /* the page is always checked against the site: unchanged, it costs one short answer; changed, it is there at once */
  const net=(page&&go?fetch(PAGE,{cache:'no-cache'}):fetch(q)).then(r=>{if(r.ok&&r.type==='basic'){const c=r.clone();e.waitUntil(caches.open(V).then(x=>x.put(key,c)).catch(()=>0));}return r;});
  const kept=()=>caches.open(V).then(c=>c.match(key).then(r=>r||(go?c.match(PAGE):undefined)));
  const slow=go&&q.cache!=='reload'?new Promise(ok=>setTimeout(ok,3000)).then(kept).then(r=>r||net):null;
  e.waitUntil(net.catch(()=>0));
  /* the site answers with a fault of its own: the kept copy is better than its error page */
  const sound=go?net.then(r=>r.status>=500?kept().then(k=>k||r):r):net;
  e.respondWith((slow?Promise.race([sound,slow]):sound).catch(()=>kept().then(r=>r||Response.error())));});
