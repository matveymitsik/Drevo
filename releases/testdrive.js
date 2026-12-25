/* Trial versions only: a stand-in for the Google Drive script, running in this browser on the preview's own storage */
(()=>{
const URL_='https://testdrive.invalid/exec',ls=localStorage;
function sha(str){const K=[],H=[];let n=2,c=0;const fr=x=>((x-Math.floor(x))*4294967296)|0;
  while(c<64){let p=true;for(let i=2;i*i<=n;i++)if(n%i===0){p=false;break;}if(p){if(c<8)H[c]=fr(Math.sqrt(n));K[c++]=fr(Math.cbrt(n));}n++;}
  const b=Array.from(new TextEncoder().encode(str)),len=b.length*8;b.push(128);while(b.length%64!==56)b.push(0);
  for(let i=7;i>=0;i--)b.push(i>3?0:(len>>>(i*8))&255);
  const R=(x,s)=>(x>>>s)|(x<<(32-s));
  for(let o=0;o<b.length;o+=64){const w=[];for(let i=0;i<64;i++)w[i]=i<16?(b[o+4*i]<<24)|(b[o+4*i+1]<<16)|(b[o+4*i+2]<<8)|b[o+4*i+3]:(((R(w[i-2],17)^R(w[i-2],19)^(w[i-2]>>>10))+w[i-7]+(R(w[i-15],7)^R(w[i-15],18)^(w[i-15]>>>3))+w[i-16])|0);
    let [a,bb,cc,d,e,f,g,h]=H;
    for(let i=0;i<64;i++){const t1=(h+(R(e,6)^R(e,11)^R(e,25))+((e&f)^(~e&g))+K[i]+w[i])|0,t2=((R(a,2)^R(a,13)^R(a,22))+((a&bb)^(a&cc)^(bb&cc)))|0;h=g;g=f;f=e;e=(d+t1)|0;d=cc;cc=bb;bb=a;a=(t1+t2)|0;}
    [a,bb,cc,d,e,f,g,h].forEach((v,i)=>H[i]=(H[i]+v)|0);}
  const out=[];H.forEach(v=>{for(let s=24;s>=0;s-=8){const x=(v>>>s)&255;out.push(x>127?x-256:x);}});return out;}
const hex=s=>sha(s).map(x=>(x&255).toString(16).padStart(2,'0')).join('');
let S={files:{},props:{},cache:{},n:0};
const api=id=>({getId:()=>id,getName:()=>S.files[id].name,setContent:s=>{S.files[id].body=s;},getBlob:()=>({getDataAsString:()=>S.files[id].body,getBytes:()=>({b64:S.files[id].body})}),makeCopy:(nm,d)=>mk(nm,S.files[id].body,d&&d.getId()),setTrashed:()=>{delete S.files[id];}});
const mk=(name,body,dir)=>{const id='f'+(++S.n);S.files[id]={name,body,dir:dir||'dir'};return api(id);};
const folder=(dir='dir')=>({getId:()=>dir,setTrashed:()=>{Object.keys(S.files).forEach(k=>{if((S.files[k].dir||'dir')===dir)delete S.files[k];});},createFile:(n,b)=>b===undefined?mk(n.n,n.b.b64,dir):mk(n,b,dir),getFiles:()=>{const a=Object.keys(S.files).filter(k=>(S.files[k].dir||'dir')===dir).map(api);let i=0;return{hasNext:()=>i<a.length,next:()=>a[i++]};}});
const env={PropertiesService:{getScriptProperties:()=>({getProperty:k=>S.props[k]||null,setProperty:(k,v)=>{S.props[k]=v;}})},
  DriveApp:{createFolder:()=>folder(S.n?'dir'+(++S.n):'dir'),getFolderById:folder,getFileById:api},
  CacheService:{getScriptCache:()=>({get:k=>S.cache[k]||null,put:(k,v)=>{S.cache[k]=v;}})},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}}),getUserLock:()=>({tryLock(){return true;},releaseLock(){}})},
  Utilities:{newBlob:(b,m,n)=>({b,m,n}),base64Decode:s=>({b64:s}),base64Encode:b=>b.b64,getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(a,s)=>sha(s)},
  Logger:{log(){}},ContentService:{MimeType:{JSON:1},createTextOutput:s=>({s,setMimeType(){return this;}})}};
const fresh=!ls.getItem('drevo:share');
const session=role=>role==='new'?(ls.setItem('drevo:share',JSON.stringify({url:URL_,code:'test',client:'c-new'+Math.random().toString(36).slice(2,8),rev:0})),['drevo:intro','drevo:last','drevo:news'].forEach(k=>ls.removeItem(k))):ls.setItem('drevo:share',JSON.stringify({url:URL_,code:'test',client:'c-'+role+Math.random().toString(36).slice(2,8),token:'t-'+role,rev:0}));
if(fresh){session('admin');ls.setItem('drevo:intro','1');}
const role=()=>{const t=JSON.parse(ls.getItem('drevo:share')||'{}').token;return t==='t-rel'?'rel':t==='t-admin'?'admin':'new';};
const two=()=>(JSON.parse(ls.getItem('drevo:share')||'{}').code||'test')===S.props.Z_CODE,slot=()=>!!JSON.parse(ls.getItem('drevo:share')||'{}').slot;
const open_=(name,up)=>new Promise((ok,no)=>{const r=indexedDB.open(name,1);if(up)r.onupgradeneeded=()=>up(r.result);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
const store=()=>open_('drevo-testdrive',d=>d.createObjectStore('s'));
const save=async()=>{const d=await store();d.transaction('s','readwrite').objectStore('s').put(JSON.stringify(S),'state');d.close();};
async function localTree(){
  try{const d=await open_('drevo-lib',d=>{d.createObjectStore('m',{keyPath:'id'});d.createObjectStore('d',{keyPath:'id'});});
    const all=await req(d.transaction('d').objectStore('d').getAll());d.close();
    const trees=all.map(r=>{try{return JSON.parse(r.data);}catch(e){return null;}}).filter(t=>t&&t.people&&t.families);
    trees.sort((a,b)=>b.people.length-a.people.length);
    const cur=trees.find(t=>t.id===ls.getItem('drevo:cur'));if(!cur)return trees[0];
    /* the open tree may be a part of a larger one kept on this device: the larger one is tried, as after the two are united */
    const has=t=>{const s=new Set(t.people.map(p=>p.id));return cur.people.filter(p=>s.has(p.id)).length>=cur.people.length*.6;},big=trees.find(has)||cur;
    if(big!==cur&&!big.ego&&big.people.some(p=>p.id===cur.ego))big.ego=cur.ego;
    /* parts and older copies of it leave the list of the trial; the trial has its own copy of the library, the real one is not touched */
    const all_=new Set(big.people.map(p=>p.id)),drop=trees.filter(t=>t!==big&&t.people.length&&t.people.filter(p=>all_.has(p.id)).length>=t.people.length*.6);
    if(drop.length){const w=await open_('drevo-lib'),x=w.transaction(['m','d'],'readwrite');for(const t of drop){x.objectStore('m').delete(t.id);x.objectStore('d').delete(t.id);}await new Promise(ok=>{x.oncomplete=x.onerror=x.onabort=ok;});w.close();}
    ls.setItem('drevo:cur',big.id);
    return big;}catch(e){return null;}
}
let server,TWO=()=>{};
const ready=(async()=>{
  const code=await (await fetch('Code.gs',{cache:'no-store'})).text();
  server=new Function(...Object.keys(env),code+';return {setup:setup,post:doPost};')(...Object.values(env));
  if(!fresh){const d=await store(),s=await req(d.transaction('s').objectStore('s').get('state'));d.close();if(s){S=JSON.parse(s);return;}}
  server.setup();S.props.CODE='test';S.props.ADMIN='test';
  const tree=await localTree()||{id:'shtest',app:'drevo',title:'Пробное древо',people:[{id:'p0',first:'Я',last:'',sex:'m',gen:1,x:0},{id:'p1',first:'Мама',last:'',sex:'f',gen:2,x:0}],families:[{id:'f0',parents:['p1'],children:['p0']}]};
  const ego=tree.ego;delete tree.ego;delete tree.egoGen;
  server.post({postData:{contents:JSON.stringify({code:'test',init:tree})}});
  const all=tree.people.filter(p=>!p.death&&!p.ghostOf&&p.first),me=all.find(p=>p.id===ego)||all[0],rest=all.filter(p=>p!==me&&(p.first!==me.first||p.last!==me.last)),living=[me,...rest];
  const user=(id,p,name,admin)=>({id,me:p?p.id:'',name,hash:'x',salt:'x',tok:[hex('t-'+id)],admin,created:Date.now()-864e5});
  const acc=env.DriveApp.getFolderById().createFile('accounts.json',JSON.stringify({users:[user('admin',living[0],'Вы (админ)',true),user('rel',living[1],'Тестовый родственник',false),user('rel2',living[2],'Тётя Проба',false)]}));
  S.props.ACC=acc.getId();
  // a few edits by relatives, so there is something to check
  const as=(who,ops)=>server.post({postData:{contents:JSON.stringify({token:'t-'+who,client:'seed',rev:0,ops})}});
  const free=living.slice(3).filter(p=>!p.job),dated=living.slice(3).find(p=>p.birth),far=free[Math.floor(free.length*.6)],last=free[free.length-1],par=free[1];
  if(free[0])as('rel',[{t:'p',id:free[0].id,k:'job',v:'Учитель'},{t:'p',id:free[0].id,k:'live',v:'Рыбинск'}]);
  if(far)as('rel2',[{t:'p',id:far.id,k:'edu',v:'Ярославский университет'},{t:'p',id:far.id,k:'bplace',v:'Ярославль'}]);
  if(dated)as('rel2',[{t:'p',id:dated.id,k:'birth',v:'01.01.1900'}]);
  if(last&&last!==far)as('rel',[{t:'p',id:last.id,k:'notes',v:'Играл на баяне, пел в хоре.'}]);
  if(par)as('rel2',[{t:'padd',p:{id:'ptest1',first:'Пробный',last:'Ребёнок',sex:'m',gen:par.gen-1,x:par.x||0}},{t:'f+',f:'ftest1',side:'parents',p:par.id},{t:'f+',f:'ftest1',side:'children',p:'ptest1'}]);
  for(const f of Object.values(S.files))if(f.name==='history.json'){const h=JSON.parse(f.body);h.forEach((e,i)=>e.ts-=(h.length-1-i)*95*6e4);f.body=JSON.stringify(h);}
  await save();
})();
/* The test accounts sit on real cards but have no password anyone could type. So while you are the newcomer they step off their cards,
   and take them back when you return to their role. Pressing «Новичок» is a first visit again: earlier newcomers step off too. */
function seats(){
  const f=S.files[S.props.ACC];if(!f)return;
  if(two()||slot())return;const A=JSON.parse(f.body),r=role(),again=r==='new'&&ls.getItem('drevo:tdnew'),test=u=>['admin','rel','rel2'].includes(u.id);
  const off=u=>{u.seat=u.me;u.me='';};
  if(r==='new'){
    const go=A.users.filter(u=>u.me&&u.hash&&(test(u)||again));   // an empty hash: the admin has reset it, so the card is open already
    go.forEach(off);ls.removeItem('drevo:tdnew');
    if(go.length)Object.keys(S.cache).filter(k=>k.startsWith('try:')).forEach(k=>delete S.cache[k]);
  }else for(const u of A.users.filter(test)){
    if(u.seat){A.users.filter(x=>x!==u&&x.me===u.seat).forEach(off);u.me=u.seat;delete u.seat;}
    if(u.id===r&&u.hash&&!u.tok.includes(hex('t-'+r)))u.tok.push(hex('t-'+r));   // signed out earlier: the role button signs back in
  }
  const body=JSON.stringify(A);if(body!==f.body)f.body=body;
}
/* two make-believe relatives are always in the app, so that the online list can be seen */
function here(){
  const f=S.files[S.props.ACC];if(!f)return;
  const all=JSON.parse(S.cache.pres||'{}');delete all.seed;
  JSON.parse(f.body).users.filter(u=>['rel','rel2'].includes(u.id)&&u.id!==role()).forEach((u,i)=>{const me=u.me||u.seat||'';all['td-'+u.id]={u:u.id,name:u.name,me,sel:i?me:'',t:Date.now()};});
  S.cache.pres=JSON.stringify(all);
}
const real=window.fetch.bind(window);
window.fetch=async(u,o)=>{if(u!==URL_)return real(u,o);await ready;seats();here();const out=server.post({postData:{contents:o.body}});await save();TWO();return new Response(out.s,{headers:{'Content-Type':'application/json'}});};
addEventListener('DOMContentLoaded',()=>{
  const bar=document.createElement('div');bar.id='tdbar';
  bar.style.cssText='position:fixed;left:8px;bottom:8px;z-index:99;display:flex;gap:4px;align-items:center;background:#c2410c;color:#fff;font:700 12px sans-serif;padding:4px 4px 4px 10px;border-radius:99px;flex-wrap:wrap;max-width:calc(100vw - 16px);box-sizing:border-box;transform-origin:left bottom';
  const btn=(t,on,f)=>{const b=document.createElement('button');b.textContent=t;b.style.cssText=`font:inherit;border:0;border-radius:99px;padding:6px 10px;cursor:pointer;background:${on?'#fff':'rgba(255,255,255,.2)'};color:${on?'#c2410c':'#fff'}`;b.onclick=f;bar.appendChild(b);};
  const V=+(location.pathname.match(/\/v(\d+)\//)||[])[1]||0,B=window.DRV_BUILT||0,hm=t=>new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const mark=document.createTextNode('');bar.append(mark);
  let mine=window.DRV_VER||V;const show=()=>{mark.textContent=`v${mine}${B?' · '+hm(B):''}`;};show();
  // a newer build: a button while you are here, by itself when you come back to the tab
  let newer=null,upd=null,tabEl=null;
  const goNew=()=>{location.href=`../v${newer.v}/index.html?${newer.built}`;};
  const look=async()=>{if(/[?&]was=/.test(location.search))return;try{const r=await fetch('../index.json?'+Date.now(),{cache:'no-store'}),all=await r.json(),top=all.filter(x=>x.built).sort((a,b)=>b.v-a.v)[0];mine=(all.find(x=>x.v===V)||{}).ver||mine;show();
    if(B&&top&&top.v>=V&&top.built>B){newer=top;if(!upd){upd=document.createElement('button');upd.id='tdnew';upd.onclick=goNew;upd.style.cssText='font:inherit;border:0;border-radius:99px;padding:6px 10px;cursor:pointer;background:#111;color:#fff';bar.appendChild(upd);}
      upd.textContent=`Открыть новую: v${top.ver||top.v} · ${hm(top.built)}`;if(tabEl){tabEl.textContent='Есть новее';tabEl.style.background='#111';}}}catch(e){}};
  setInterval(()=>{if(!document.hidden)look();},20000);look();
  document.addEventListener('visibilitychange',async()=>{if(document.hidden)return;await look();if(newer)goNew();});
  for(const [r,t] of [['admin','Админ'],['rel','Родственник'],['new','Новичок']])btn(t,role()===r&&!slot(),()=>{session(r);ls.removeItem('drevo:shares');if(r!=='new')ls.setItem('drevo:intro','1');r==='new'?ls.setItem('drevo:tdnew','1'):ls.removeItem('drevo:tdnew');['drevo:news','drevo:introAt','drevo:none'].forEach(k=>ls.removeItem(k));location.reload();});
  // once the administrator has made a second tree: a first visit by its link
  TWO=()=>{if(!S.props.Z_CODE||[...bar.children].some(b=>b.textContent==='Вторая ссылка'))return;btn('Вторая ссылка',two(),()=>{session('new');ls.setItem('drevo:share',JSON.stringify({url:URL_,code:S.props.Z_CODE,client:'c-z'+Math.random().toString(36).slice(2,8),slot:'z'+Date.now(),rev:0}));['drevo:introAt','drevo:none','drevo:shares'].forEach(k=>ls.removeItem(k));location.reload();});bar.insertBefore(bar.lastChild,[...bar.children].find(b=>b.textContent==='Сброс'));};ready.then(TWO);
  btn('Сброс',false,()=>{['drevo:shares','drevo:share','drevo:news','drevo:last','drevo:tdnew','drevo:introAt','drevo:none'].forEach(k=>ls.removeItem(k));location.reload();});
  // what changed in this version, shown on the tree
  btn('Что нового',false,()=>window.WN&&WN.list());
  document.body.appendChild(bar);
  const wn=document.createElement('script');wn.src='../whatsnew.js?'+Date.now();document.body.appendChild(wn);
  if(innerWidth<=720){   // on a phone: a tab on the edge, so it covers nothing
    const full=bar.style.cssText,small='position:fixed;left:0;top:46%;z-index:99;background:#c2410c;color:#fff;border:0;font:700 11px sans-serif;padding:10px 4px;border-radius:0 8px 8px 0;writing-mode:vertical-rl';
    const tab=document.createElement('button');tab.id='tdtab';tab.textContent='Проба';tabEl=tab;tab.style.cssText=small;bar.style.cssText=full+';display:none;top:46%;bottom:auto';document.body.appendChild(tab);
    tab.onclick=()=>{tab.style.display='none';bar.style.display='flex';};
    addEventListener('pointerdown',e=>{if(!bar.contains(e.target)&&e.target!==tab){bar.style.display='none';tab.style.display='';}},true);
  }
});
})();
