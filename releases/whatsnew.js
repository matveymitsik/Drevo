/* Trial versions only: what changed in this version, shown on the tree itself. Loaded by testdrive.js, so every version has it.
   The list comes from releases/index.json. A note there is a string, or {t:"text", do:"steps"}: then it gets «Показать».
   Steps, split by «;»:
     open WHO, edit WHO, look WHO (comes close without opening), hover WHO   WHO = me, any, kids, couple, single, parents, orphan, siblings, dated, photo; joined by commas: open couple,kids
     view scheme|tree|fan|time       far (whole tree)       zoom 0.3
     tap X, mark X                   X = css selector (#id, .class, [attr]) or the words on a button; mark puts a ring round it
     wait MS                         say TEXT (a hint of what to try by hand)       only pc|phone
     a step written pc:STEP or phone:STEP runs only there
   Steps must not add or delete people: «Было» and «Стало» run the same ones. */
(()=>{
const q=new URLSearchParams(location.search),V=window.DRV_V,B=window.DRV_BUILT,was=q.get('was'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),phone=()=>innerWidth<=720;
const css=document.createElement('style');css.textContent=`
#wn,#wns{position:fixed;z-index:100;background:var(--panel,#fff);color:var(--text,#111);font:15px/1.4 Inter,system-ui,sans-serif;box-shadow:0 6px 30px #0004,0 0 0 1px var(--line,#ddd);box-sizing:border-box}
#wn[hidden],#wns[hidden]{display:none}
#wn{right:12px;bottom:12px;width:380px;max-width:calc(100vw - 16px);max-height:min(72vh,640px);border-radius:20px;display:flex;flex-direction:column;overflow:hidden}
#wn header{display:flex;align-items:center;padding:12px 8px 8px 18px;font-size:17px;font-weight:700}
#wn .x,#wns .x{margin-left:auto;width:40px;height:40px;padding:0;background:none;font-size:22px;flex:none}
#wn .b{overflow:auto;overscroll-behavior:contain;padding:0 18px 14px}
#wn h5{margin:12px 0 2px;font-size:13px;color:var(--grey,#777)}
#wn .n{display:flex;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--line,#ddd)}#wn h5+.n{border:0}#wn .n span{flex:1}
#wn .n small{color:var(--grey,#777)}#wn details{border-top:1px solid var(--line,#ddd)}#wn summary{padding:12px 0;font-weight:700;cursor:pointer}
#wn button,#wns button{font:600 14px Inter,system-ui,sans-serif;border:0;border-radius:12px;padding:0 14px;min-height:40px;background:var(--soft,#eee);color:inherit;cursor:pointer;white-space:nowrap}
#wn .go,#wns .on{background:#c2410c;color:#fff}
#wns{left:50%;transform:translateX(-50%);bottom:12px;width:520px;max-width:calc(100vw - 16px);border-radius:18px;padding:8px 8px 8px 14px}
#wns.up{bottom:auto;top:var(--wnt,64px)}
#wns .t{display:flex;align-items:center;gap:6px}#wns .t p{margin:0;flex:1;max-height:4.2em;overflow:auto;font-size:14px}#wns small{display:block;color:#c2410c;font-weight:600}
#wns .r{display:flex;gap:6px;margin-top:6px;padding-right:6px}#wns .r button{flex:1;padding:0 8px;min-height:36px}#wns .r .i{flex:0 0 40px;font-size:18px}#wns button:disabled{opacity:.35}
.wnr{position:fixed;z-index:98;pointer-events:none;border:3px solid #c2410c;border-radius:14px;box-sizing:border-box;animation:wnr 1.1s ease-in-out infinite alternate}@keyframes wnr{to{opacity:.35}}
.wnf{position:fixed;z-index:101;left:0;top:0;width:30px;height:30px;margin:-15px;border-radius:50%;background:#c2410c99;border:2px solid #fff;box-sizing:border-box;pointer-events:none;transition:transform .55s ease-in-out,scale .15s}
body:has(#wns:not([hidden])) :is(#tdbar,#tdtab){visibility:hidden}
@media(max-width:720px){#wns{padding:5px 5px 6px 12px}#wns .t p{font-size:13px;line-height:1.3;max-height:3.9em}#wns small{font-size:12px}#wns .r{margin-top:4px}#wns .r button{min-height:32px}#wns .x{height:34px}#wns.up{top:6px}}
@media(prefers-reduced-motion:reduce){.wnr{animation:none}.wnf{transition:none}}`;
document.head.append(css);
const el=(id)=>{const d=document.createElement('div');d.id=id;d.hidden=true;document.body.append(d);return d;},box=el('wn'),strip=el('wns');
const nm=v=>(R.find(r=>r.v===v)||{}).ver||v;
let R=[],all=[],shown=[],cur=-1,job=0,rings=[],finger=null,hint='';

/* --- finding things on whatever tree is open --- */
const fam=(id,side)=>T.families.filter(f=>f[side].includes(id));
const is={any:()=>true,me:p=>p.id===T.ego,kids:p=>fam(p.id,'parents').some(f=>f.children.length>1),couple:p=>fam(p.id,'parents').some(f=>f.parents.length>1),
  single:p=>!fam(p.id,'parents').some(f=>f.parents.length>1),parents:p=>fam(p.id,'children').some(f=>f.parents.length>1),orphan:p=>!fam(p.id,'children').length,
  siblings:p=>fam(p.id,'children').some(f=>f.children.length>1),dated:p=>/^\d\d?\.\d\d?\.\d{4}$/.test(p.birth||''),photo:p=>!!p.photo};
function who(s){
  const k=(s||'any').split(',').map(x=>x.trim());k.forEach(x=>{if(!is[x])throw Error('unknown person: '+x);});
  const all=T.people.filter(p=>p.first&&!p.ghostOf),me=all.find(p=>p.id===T.ego)||all[0],far=p=>Math.abs(p.gen-me.gen)*1e3+Math.abs(p.x-me.x);
  const p=all.filter(p=>k.every(x=>is[x](p))).sort((a,b)=>far(a)-far(b)||(a.id<b.id?-1:1))[0];
  if(!p)throw Error('nobody: '+s);return p.id;}
const seen=e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>2&&r.height>2&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight&&c.visibility!=='hidden'&&+c.opacity>.05&&!e.closest('#wn,#wns,#tdbar,#tdtab');};
function find(x){
  if(/^[#.[]/.test(x))return [...document.querySelectorAll(x)].find(seen);
  const l=x.toLowerCase(),a=[...document.querySelectorAll('button,a,[role=button],.handle,summary,input,h4,b')].filter(seen),w=e=>[e.textContent.trim(),e.title,e.getAttribute('aria-label'),e.placeholder].filter(Boolean).map(s=>String(s).toLowerCase());
  return a.find(e=>w(e).includes(l))||a.find(e=>w(e).some(s=>s.startsWith(l)))||a.find(e=>w(e).some(s=>s.includes(l)));}
async function get(x){for(let i=0;i<25;i++){const e=find(x);if(e)return e;await wait(100);}throw Error('not on the screen: '+x);}
async function still(){let a='',n=0;for(let i=0;i<70&&n<4;i++){await wait(90);const b=[view.x,view.y,view.k].map(v=>v.toFixed(3)).join();n=a===b?n+1:0;a=b;}}
const mid=e=>{const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
async function point(x,y){
  if(!finger){finger=document.createElement('div');finger.className='wnf';finger.style.transform=`translate(${innerWidth/2}px,${innerHeight/2}px)`;document.body.append(finger);finger.offsetWidth;}
  finger.style.transform=`translate(${x}px,${y}px)`;await wait(600);}
function ring(f){const d=document.createElement('div');d.className='wnr';document.body.append(d);const o={d,f};rings.push(o);
  const step=()=>{if(!rings.includes(o))return;const r=f();d.style.display=r?'':'none';if(r)d.style.cssText=`left:${r.left-6}px;top:${r.top-6}px;width:${r.width+12}px;height:${r.height+12}px`;requestAnimationFrame(step);};step();}
function clean(){rings.forEach(o=>o.d.remove());rings=[];if(finger)finger.remove();finger=null;}

const act={
  open:async a=>{goFound(who(a));await still();},
  edit:async a=>{editP(who(a));await still();},
  look:async a=>{const p=P(who(a)),A=area(),k=130/CW;camTo(k,(A.l+A.r)/2-p.x*k,(A.t+A.b)/2-(L.rowTop[p.gen]+CH/2)*k,500);await wait(550);await still();},
  hover:async a=>{const id=who(a);if(!cardEl(id))throw Error('card not on the screen');const [x,y]=mid(cardEl(id));await point(x,y);
    for(let i=6;i>=0;i--){const X=x-i*4,Y=y-i*2,t=document.elementFromPoint(X,Y)||document.body;t.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:X,clientY:Y,pointerType:'mouse',pointerId:1}));await wait(40);}
    await wait(500);},
  view:async a=>{if(VM!==a)setView(a);await wait(700);await still();},
  far:async()=>{fit(true);await wait(500);await still();},
  zoom:async a=>{const A=area(),x=(A.l+A.r)/2,y=(A.t+A.b)/2,k=+a;camTo(k,x-(x-view.x)/view.k*k,y-(y-view.y)/view.k*k,500);await wait(550);await still();},
  tap:async a=>{const e=await get(a);await point(...mid(e));finger.style.scale='.7';await wait(150);finger.style.scale='1';e.click?e.click():e.dispatchEvent(new MouseEvent('click',{bubbles:true}));await wait(450);await still();},
  mark:async a=>{await get(a);ring(()=>{const e=find(a);return e&&e.getBoundingClientRect();});await wait(150);},
  wait:async a=>wait(+a),
  say:async a=>{hint=a;paint();},
  only:async a=>{if((a==='phone')!==phone())throw Error('only '+a);}};
const parse=s=>s.split(';').map(x=>x.trim()).filter(x=>x&&!x.startsWith(phone()?'pc:':'phone:')).map(x=>{x=x.replace(/^(pc|phone): */,'');const i=x.indexOf(' '),c=i<0?x:x.slice(0,i);if(!act[c])throw Error('unknown step: '+c);return [c,i<0?'':x.slice(i+1).trim()];});
/* everything that is open is put away, and the tree stands as after opening */
async function reset(){
  if(typeof BKN==='undefined'){   // before v182
    const n=[...document.querySelectorAll('button')].find(b=>seen(b)&&b.textContent.trim()==='Закрыть');if(n)n.click();
    closeMenus();closeFind();sel=selFam=null;mode='view';applyFocus();renderPop();
  }else for(let i=0;i<14&&BKN.layers().length;i++){BKN.top();await wait(30);}
  const x=[...document.querySelectorAll('#bdp.on .bdx')].find(seen);if(x)x.click();
  if(VM!=='scheme')setView('scheme');homeView(300);await wait(350);await still();}

async function run(i){
  const my=++job,n=shown[cur=i];clean();hint='';box.hidden=true;strip.hidden=false;paint('Показываю…');let err='';
  try{const st=parse(n.do);await reset();
    for(const [c,a] of st){if(my!==job)return 'stopped';await act[c](a);place();}
  }catch(e){err=e.message;}
  if(my!==job)return 'stopped';if(finger){finger.remove();finger=null;}
  paint(err?(was?'Здесь этого ещё не было':/^nobody/.test(err)?'На этом древе такого случая нет':'На этом древе показать не получилось'):'');
  return err||'ok';}

/* the strip stands at the bottom, or under the top bar while something of the app is at the bottom */
function place(){
  const w=strip.offsetWidth,l=(innerWidth-w)/2,h=strip.offsetHeight;strip.classList.remove('up');
  const low=[...document.querySelectorAll('#pop.open,#bdp.on,#toast.on,#relp,#acc.on,#mg.on')].concat(rings.map(o=>o.d)).filter(seen).map(e=>e.getBoundingClientRect()).some(r=>r.bottom>innerHeight-h-20&&r.right>l&&r.left<l+w);
  const bar=document.querySelector('#bar .grp'),b=bar?bar.getBoundingClientRect().bottom:56;strip.style.setProperty('--wnt',Math.max(b,8)+8+'px');strip.classList.toggle('up',low);}
const url=(v,built,x)=>`../v${v}/index.html?${built}&${x}`;
const prev=v=>R.filter(r=>r.v<v).sort((a,b)=>b.v-a.v)[0];
function paint(state){
  const n=shown[cur],p=prev(n.v);
  strip.innerHTML=`<div class="t"><p><small>${state||(was?`Так было в v${nm(V)}`:hint?esc(hint):`Новое в v${nm(n.v)}`)}</small>${esc(n.t)}</p><button class="x" aria-label="Закрыть">×</button></div><div class="r"><button class="i" data-g="-1" aria-label="Предыдущее"${cur?'':' disabled'}>‹</button>${p?`<button data-s="0" class="${was?'on':''}">Было</button><button data-s="1" class="${was?'':'on'}">Стало</button>`:''}<button data-l>Список</button><button class="i" data-g="1" aria-label="Следующее"${cur<shown.length-1?'':' disabled'}>›</button></div>`;
  strip.querySelector('.x').onclick=()=>{job++;clean();strip.hidden=true;if(was)back('');};
  strip.querySelector('[data-l]').onclick=()=>{job++;clean();strip.hidden=true;was?back('list'):list();};
  strip.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{const i=cur+ +b.dataset.g;was?back(shown[i].key):run(i);});
  strip.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>+b.dataset.s?(was?back(n.key):run(cur)):was?run(cur):location.replace(url(p.v,p.built,`show=${n.key}&was=${V}.${B}`)));
  place();}
const back=k=>{const [v,b]=was.split('.');location.replace(url(+v,+b,'show='+k));};
function list(){
  const rows=v=>{let h='';return all.filter(n=>n.v===v).map(n=>`${n.h!==h&&(h=n.h)?`<h5>${esc(n.h)}</h5>`:''}<div class="n"><span>${esc(n.t)}</span>${n.only?`<small>на ${n.only==='phone'?'телефоне':'компьютере'}</small>`:n.do?`<button class="go" data-n="${shown.indexOf(n)}">Показать</button>`:''}</div>`).join('');};
  const vs=[...new Set(all.map(n=>n.v))];
  box.innerHTML=`<header>Что нового в v${nm(V)}<button class="x" aria-label="Закрыть">×</button></header><div class="b">${rows(V)}${vs.filter(v=>v!==V).map(v=>`<details><summary>v${nm(v)}, тоже ещё не на сайте</summary>${rows(v)}</details>`).join('')}</div>`;
  box.querySelector('.x').onclick=()=>box.hidden=true;box.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>run(+b.dataset.n));box.hidden=false;}

const ready=(async()=>{
  const j=async u=>(await fetch(u+'?'+Date.now(),{cache:'no-store'})).json();R=await j('../index.json');let live=0;try{live=(await j('../../version.json')).v;}catch(e){}
  const top=was?+was.split('.')[0]:V;
  for(const r of R.filter(r=>r.v===top||r.v<top&&r.v>live).sort((a,b)=>b.v-a.v)){let i=0;
    for(const g of r.notes)for(const t of g.h?g.items:[g]){all.push({v:r.v,h:g.h||'',t:t.t||t,do:t.do,key:r.v+'-'+i++});}}
  all.forEach(n=>{const o=/(?:^|;) *only (\w+)/.exec(n.do||'');n.only=o&&(o[1]==='phone')!==phone()?o[1]:'';});shown=all.filter(n=>n.do&&!n.only);
  for(let i=0;i<200;i++){try{if(T&&L&&!document.getElementById('boot'))break;}catch(e){}await wait(100);}
  await wait(900);await still();
  const k=q.get('show'),at=shown.findIndex(n=>n.key===k),seenB=localStorage.getItem('drevo:wn');localStorage.setItem('drevo:wn',String(B));
  if(at>=0)run(at);else if(k||k===null&&seenB!==String(B)&&all.length&&JSON.parse(localStorage.getItem('drevo:share')||'{}').token)list();
})();
window.WN={ready,list,run,notes:()=>shown,close:()=>{job++;clean();box.hidden=strip.hidden=true;}};
})();
