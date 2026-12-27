/* ===== Семейное древо: общий доступ через ваш Google Диск =====
   1. Выберите функцию setup и нажмите «Выполнить». В журнале появится код доступа.
   2. «Начать развёртывание» → «Веб-приложение»: запуск от вашего имени, доступ — «Все».  */
var FOLDER='Семейное древо — общий доступ',NAME='Семейное древо';   // the common tree has one name for everybody
function setup(){
  var p=PropertiesService.getScriptProperties();
  if(!p.getProperty('FOLDER')){var d=DriveApp.createFolder(FOLDER);p.setProperty('FOLDER',d.getId());
    p.setProperty('TREE',d.createFile('family.drevo','{"rev":0,"layRev":0,"tree":null}').getId());
    p.setProperty('HIST',d.createFile('history.json','[]').getId());}
  Logger.log('КОД ДОСТУПА: '+secret(p,'CODE',20));
  Logger.log('КОД АДМИНИСТРАТОРА (никому не давайте): '+secret(p,'ADMIN',12));
}
/* Drive refuses to write a text above 10 MB at once. While the tree is small it lies whole in one file. Once its pictures would make it too big they move
   into files of their own beside it («фото древа»), and the tree keeps a short mark for each. Those files only ever grow and are never deleted, so old copies stay complete. */
var MARK='\u0001',PICS=null,ROOM_=8e6;
function weigh(s){return s.length>ROOM_*1.15?1e9:s.length+s.replace(/[\x00-\x7f]/g,'').length;}
function eachPic(o,f){if(o&&o.people)o.people.forEach(function(p){['photo','photoSrc'].forEach(function(k){if(typeof p[k]==='string'&&p[k])f(p,k);});});}
function pics(){
  if(PICS)return PICS;
  var all=PropertiesService.getScriptProperties();PICS={at:{},ids:JSON.parse(all.getProperty('PICS')||'[]'),last:{}};
  PICS.ids.forEach(function(id){PICS.last=JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8'));Object.keys(PICS.last).forEach(function(k){PICS.at[k]=PICS.last[k];});});
  return PICS;
}
function readTree(text){
  var st=JSON.parse(text);if(text.indexOf('\\u0001')>=0)eachPic(st.tree,function(p,k){if(p[k].charAt(0)===MARK){var v=pics().at[p[k].slice(1)];if(v)p[k]=v;}});
  return st;
}
function writeTree(file,st){
  var s=JSON.stringify(st);if(weigh(s)<=ROOM_){file.setContent(s);return;}
  var all=PropertiesService.getScriptProperties(),B=pics(),add={},n=0,out=JSON.parse(s);
  eachPic(out.tree,function(p,k){if(p[k].length<2000)return;var v=p[k],h=sha(v).slice(0,32);if(B.at[h]===undefined){B.at[h]=v;add[h]=v;n+=v.length;}p[k]=MARK+h;});
  var keys=Object.keys(add);
  while(keys.length){   // into the last file while there is room in it, then into a new one
    var fresh=!B.ids.length||JSON.stringify(B.last).length+add[keys[0]].length>ROOM_;if(fresh)B.last={};
    var size=JSON.stringify(B.last).length;while(keys.length&&(size+add[keys[0]].length<=ROOM_||!Object.keys(B.last).length)){size+=add[keys[0]].length+40;B.last[keys[0]]=add[keys[0]];keys.shift();}
    if(fresh){B.ids.push(DriveApp.getFolderById(all.getProperty('FOLDER')).createFile('фото древа '+(B.ids.length+1)+'.json',JSON.stringify(B.last)).getId());all.setProperty('PICS',JSON.stringify(B.ids));}
    else DriveApp.getFileById(B.ids[B.ids.length-1]).setContent(JSON.stringify(B.last));
  }
  file.setContent(JSON.stringify(out));   // last: the pictures are safe by now
}
function secret(p,k,n){var v=p.getProperty(k);if(!v){v=Utilities.getUuid().replace(/-/g,'').slice(0,n);p.setProperty(k,v);}return v;}
function doGet(){return ContentService.createTextOutput('Семейное древо: работает');}
function doPost(e){
  var out;PICS=null;
  try{out=handle(JSON.parse(e.postData.contents));}catch(err){out={err:'server',msg:String(err&&err.message||err)};}
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---- accounts: passwords are kept only as salted hashes, sessions only as hashes of their tokens ---- */
function sha(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');}
function stretch(pepper,salt,pass){var h=pepper+salt+pass;for(var i=0;i<60;i++)h=sha(salt+h);return h;}
function uuid(){return Utilities.getUuid().replace(/-/g,'');}
/* Two trees may live in one script. The main one uses the plain names, the second one («branch») the same names with BR in front:
   its own folder, tree, history, accounts, codes and copies. SP says which of the two this request belongs to.
   Whatever changes in the second tree is repeated in the main one; nothing ever goes the other way, and an answer to the second link never mentions the main tree. */
var BR='Z_',SP='';
/* Besides, anybody may make copies of the tree they are in. Each copy is a space of its own, C_<id>_, and nothing passes between it and any other tree.
   COPIES lists them: id -> [invitation code, whose it is: space and account]. Whoever makes a copy is its administrator. */
var CP=/^C_/,MYMAX=5,ALLMAX=100;
function copyMap(all){try{return JSON.parse(all.getProperty('COPIES')||'{}');}catch(e){return {};}}
function copyPre(id){return 'C_'+id+'_';}
function copyAt(M,q){var id=String(q.cp||'');if(id)return Object.prototype.hasOwnProperty.call(M,id)?id:null;return Object.keys(M).filter(function(i){return q.code&&M[i][0]===q.code;})[0]||'';}   // null: it has been deleted
function myCopies(all,pre,u){var M=copyMap(all);return Object.keys(M).filter(function(i){return M[i][1]===pre+u.id;}).map(function(i){return {id:i,title:all.getProperty(copyPre(i)+'LABEL')||''};});}
function copyNew(q,all,props,u,A){
  var M=copyMap(all),T,st,id,pre,p,d,f,zl,L,Z;
  if(myCopies(all,SP,u).length>=MYMAX||Object.keys(M).length>=ALLMAX)return {err:'many'};
  st=readTree(DriveApp.getFileById(props.getProperty('TREE')).getBlob().getDataAsString('UTF-8'));T=st.tree;if(!T)return {err:'empty'};
  var al=(st.alias||{}).p||{},title=String(q.title||'').trim().slice(0,80)||T.title||'Семейное древо',code=uuid().slice(0,20);
  id=uuid().slice(0,10);pre=copyPre(id);p=space(all,pre);T.id='t'+uuid().slice(0,12);T.title=title;
  d=DriveApp.createFolder(FOLDER+' — копия ('+u.name+')');p.setProperty('FOLDER',d.getId());
  var ns={rev:st.rev,layRev:st.layRev,tree:T,born:st.born||Date.now(),meta:st.meta||{p:{},l:{}},metaSaved:1};if(st.relay)ns.relay=1;
  f=d.createFile('family.drevo','{}');writeTree(f,ns);p.setProperty('TREE',f.getId());
  p.setProperty('HIST',d.createFile('history.json','[]').getId());
  var me={id:u.id,me:u.me||'',name:u.name,created:Date.now(),admin:true,hash:u.hash,salt:u.salt,tok:[]};
  p.setProperty('ACC',d.createFile('accounts.json',JSON.stringify({users:[me]})).getId());
  p.setProperty('PEPPER',secret(props,'PEPPER',32));p.setProperty('ADMIN',uuid().slice(0,12));p.setProperty('SRC',SP);p.setProperty('LABEL',title);
  L=library(props);Z=!SP&&all.getProperty(BR+'CODE')?library(space(all,BR)):null;   // the papers themselves are not doubled: both lists point to the same files
  var items=L.items.concat(Z?Z.items.map(function(i){var y=SYNCORE.copy(i),o=L.over[i.id]||{};y.people=y.people.map(function(k){return al[k]||k;});Object.keys(o).forEach(function(k){y[k]=o[k];});return y;}):[]);
  if(items.length){items.forEach(function(i){i.r=1;});zl=library(p,true);zl.items=items;zl.rev=1;zl.save();}
  p.setProperty('CODE',code);M[id]=[code,SP+u.id];all.setProperty('COPIES',JSON.stringify(M));   // last: from here on it works
  return copyIn(all,id,u,{rev:ns.rev,layRev:ns.layRev,tid:T.id,title:title});
}
/* the maker walks into the copy without a password */
function copyIn(all,id,u,more){
  var p=space(all,copyPre(id)),A=accounts(p),x=A.users.filter(function(y){return y.id===u.id;})[0];if(!x)return {err:'gone'};
  var s=session(A,x);s.code=p.getProperty('CODE');s.cp=id;s.own=x.admin?1:0;Object.keys(more||{}).forEach(function(k){s[k]=more[k];});return s;
}
/* a relative who is signed in to the tree the copy was made of needs no second password for it */
function copyKin(all,pre,q){
  var th=q.token?sha(String(q.token)):'';if(!th)return null;
  return accounts(space(all,all.getProperty(pre+'SRC')||'')).users.filter(function(x){return !x.blocked&&x.hash&&(x.tok||[]).indexOf(th)>=0;})[0]||null;
}
function copyJoin(q,all,id){
  var pre=copyPre(id),u=copyKin(all,pre,q);if(!u)return {err:'auth'};
  var A=accounts(space(all,pre)),x=A.users.filter(function(y){return y.id===u.id;})[0];
  if(x&&x.blocked)return {err:'blocked'};
  if(!x){
    var T=readTree(DriveApp.getFileById(all.getProperty(pre+'TREE')).getBlob().getDataAsString('UTF-8')).tree,free=u.me&&T.people.some(function(p){return p.id===u.me;})&&!A.users.some(function(y){return y.me===u.me;});
    A.users.push({id:u.id,me:free?u.me:'',name:u.name,created:Date.now(),hash:u.hash,salt:u.salt,tok:[]});A.save();}
  return copyIn(all,id,u);
}
/* only its maker deletes a copy. The Drive keeps the folder in the bin for 30 days */
function copyDel(all,id,by){
  var M=copyMap(all),pre=copyPre(id);if(!M[id])return {err:'gone'};if(M[id][1]!==by)return {err:'admin'};
  var kids=Object.keys(M).some(function(i){return all.getProperty(copyPre(i)+'SRC')===pre;}),dir=all.getProperty(pre+'FOLDER');
  delete M[id];all.setProperty('COPIES',JSON.stringify(M));
  if(!kids)try{DriveApp.getFolderById(dir).setTrashed(true);}catch(e){}   // copies made of this copy may still point to its papers
  return {ok:true,deleted:id};
}
/* a paper is thrown away only when no other tree lists it */
function paperUsed(all,f){return ['',BR].concat(Object.keys(copyMap(all)).map(copyPre)).some(function(p){if(p===SP)return false;var id=all.getProperty(p+'LIB');return !!id&&DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8').indexOf('"'+f+'"')>=0;});}
function space(all,pre){return pre?{getProperty:function(k){return all.getProperty(pre+k);},setProperty:function(k,v){all.setProperty(pre+k,v);}}:all;}
function accounts(props){
  var id=props.getProperty('ACC'),f;
  if(id)f=DriveApp.getFileById(id);
  else{f=DriveApp.getFolderById(props.getProperty('FOLDER')).createFile('accounts.json','{"users":[]}');props.setProperty('ACC',f.getId());}
  var A=JSON.parse(f.getBlob().getDataAsString('UTF-8'));A.save=function(){f.setContent(JSON.stringify({users:A.users}));};return A;
}
function tries(key){key=SP+key;var c=CacheService.getScriptCache(),n=+c.get('try:'+key)||0;return {blocked:n>=8,fail:function(){c.put('try:'+key,String(n+1),900);},ok:function(){c.put('try:'+key,'0',1);}};}
function fullName(p){return [p.last,p.first,p.middle].filter(Boolean).join(' ')||'Без имени';}
function shortName(p){return [p.first,p.last].filter(Boolean).join(' ')||'Без имени';}
function session(A,u){var t=uuid()+uuid();u.tok=(u.tok||[]).slice(-39).concat(sha(t));u.seen=Date.now();A.save();return {ok:true,token:t,you:you(u)};}
function you(u){return {uid:u.id,me:u.me,name:u.name,admin:!!u.admin};}
function claims(A){var m={};A.users.forEach(function(u){if(u.me&&!u.blocked)m[u.me]={uid:u.id,name:u.name};});return m;}

/* signing in: needs the invitation code */
function enter(q,props,A,st){
  var T=st.tree,u=null,name=String(q.who||'').trim().slice(0,60);
  var kin=function(id){var a=[];T.families.forEach(function(f){if(f.children.indexOf(id)>=0)f.parents.forEach(function(i){var x=T.people.filter(function(y){return y.id===i;})[0];if(x&&x.first)a.push(x.first);});});return a.join(' и ');};
  var known=q.token&&A.users.some(function(x){return (x.tok||[]).indexOf(sha(String(q.token)))>=0&&!x.blocked;});   // the same tree under a new link: no need to sign in again
  if(q.act==='people')return {ok:true,same:known||undefined,kin:CP.test(SP)&&copyKin(PropertiesService.getScriptProperties(),SP,q)?1:undefined,empty:!T,count:T?T.people.filter(function(p){return !p.ghostOf;}).length:0,title:T?T.title:'',people:T?T.people.filter(function(p){return !p.ghostOf&&!p.death;}).map(function(p){
    return {id:p.id,name:fullName(p),birth:p.birth||'',kin:kin(p.id),taken:A.users.some(function(x){return x.me===p.id&&x.hash;})};}):[]};
  var me=String(q.me||'');
  u=A.users.filter(function(x){return me?x.me===me:!x.me&&x.name.toLowerCase()===name.toLowerCase();})[0];
  var pass=String(q.pass||''),key=me||name.toLowerCase(),t=tries(key);
  if(!T||(!me&&!name))return {err:'nouser'};
  if(t.blocked)return {err:'wait'};
  if(u&&u.blocked)return {err:'blocked'};
  if(q.act==='login'){
    if(!u||!u.hash)return {err:'nouser'};
    if(stretch(secret(props,'PEPPER',32),u.salt,pass)!==u.hash){t.fail();return {err:'pass'};}
    t.ok();return session(A,u);
  }
  if(q.act==='signup'){
    if(u&&u.hash)return {err:'taken'};
    if(pass.length<6)return {err:'short'};
    var p=me&&T.people.filter(function(x){return x.id===me&&!x.death&&!x.ghostOf;})[0];if(me&&!p)return {err:'nouser'};
    if(!u){u={id:uuid().slice(0,10),me:me,name:'',created:Date.now(),tok:[]};A.users.push(u);}
    u.name=p?shortName(p):name;u.salt=uuid();u.hash=stretch(secret(props,'PEPPER',32),u.salt,pass);
    return session(A,u);
  }
  return {err:'act'};
}

/* who added what: meta.p[person][field] and meta.l[family|side|person] = [name, time, account] */
function metaOf(st,H){
  if(st.meta)return st.meta;
  var m={p:{},l:{}},h=H();st.born=st.born||(h.length?h[0].ts:Date.now());
  h.forEach(function(e){if(e.undone||!e.what)return;var x=m.p[e.pid]||(m.p[e.pid]={});e.what.forEach(function(k){if(k==='+')x._=[e.who,e.ts];else if(k!=='link'&&k!=='-')x[k]=[e.who,e.ts];});});
  return st.meta=m;
}
var QUIET={gen:1,ghostOf:1};
function stamp(meta,ops,who){
  ops.forEach(function(o){
    var by=who?[who.name,Date.now(),who.id]:null,x;
    if(o.t==='padd'){if(o.p&&!meta.p[o.p.id])meta.p[o.p.id]={_:by};}
    else if(o.t==='p'&&!QUIET[o.k]){x=meta.p[o.id]||(meta.p[o.id]={});if('m' in o){if(o.m)x[o.k]=o.m;else delete x[o.k];}else x[o.k]=by;}
    else if(o.t==='f+')meta.l[o.f+'|'+o.side+'|'+o.p]=o.m||by;
    else if(o.t==='f-')delete meta.l[o.f+'|'+o.side+'|'+o.p];
    else if(o.t==='title')meta.t=by;
  });
}

/* Messengers and social networks (netMax, netTg...) are filled in only by the person whose card it is. Nobody else can, the administrator included.
   A removed person who is brought back keeps the contacts they had. */
var CONTACT=/^net[A-Z]/;
function ownContacts(u,ops,H){
  var denied=0,had={};
  if(ops.some(function(o){return o.t==='padd'&&o.p&&o.p.id!==u.me&&Object.keys(o.p).some(function(k){return CONTACT.test(k);});}))
    H().forEach(function(e){(e.inv||[]).forEach(function(o){if(o.t==='padd'&&o.p)had[o.p.id]=o.p;});});
  var keep=ops.filter(function(o){
    if(o.t==='p'&&CONTACT.test(o.k)&&(!u.me||o.id!==u.me)){denied++;return false;}
    if(o.t==='padd'&&o.p&&(!u.me||o.p.id!==u.me))Object.keys(o.p).forEach(function(k){if(CONTACT.test(k)&&(had[o.p.id]||{})[k]!==o.p[k]){delete o.p[k];denied++;}});
    return true;
  });
  return {ops:keep,denied:denied};
}
/* Everybody with an account may change, add and remove among their own relatives: all by blood, their partners, and the partner's family. Whom one has added oneself
   is always one's own, and a tie may be made to anybody. Other families are only looked at; the administrator may do everything.
   A card another person has claimed is not theirs to remove. A removal that is refused takes its links along: they go whole or not at all. */
function outside(u,st,ops,meta){
  if(u.admin||!u.me||!st.tree||!st.tree.people.some(function(p){return p.id===u.me;}))return ops.map(function(){return false;});
  var V=FAMS(st.tree).circle(u.me),fam={},mine=function(id){return !!V[id]||!!(meta&&meta.p[id]&&meta.p[id]._&&meta.p[id]._[2]===u.id);};
  st.tree.families.forEach(function(f){fam[f.id]=f.parents.concat(f.children);});
  ops.forEach(function(o){if(o.t==='padd'&&o.p&&!st.tree.people.some(function(p){return p.id===o.p.id;}))V[o.p.id]=1;});
  ops.forEach(function(o){if(o.t==='f+')(fam[o.f]=fam[o.f]||[]).push(o.p);});
  return ops.map(function(o){return o.t==='p'||o.t==='pdel'?!mine(o.id):o.t==='f+'||o.t==='f-'?!mine(o.p)&&!(fam[o.f]||[]).some(mine):false;});
}
function permit(u,A,st,ops,meta){
  if(u.admin)return {ops:ops,denied:0};
  var cl=claims(A),out=outside(u,st,ops,meta),bad=ops.map(function(o,i){return out[i]||o.t==='pdel'&&!!cl[o.id]&&cl[o.id].uid!==u.id;}),broken=ops.some(function(o,i){return bad[i]&&SYNCORE.STRUCT[o.t];});
  var keep=ops.filter(function(o,i){return !bad[i]&&!(broken&&(SYNCORE.STRUCT[o.t]||o.t==='lay'));});
  return {ops:keep,denied:ops.length-keep.length};
}

/* what taking a line back does: a field that somebody else has changed since stays as they left it */
function takeBack(meta,e){return e.inv.filter(function(o){if(o.t!=='p')return true;var m=(meta.p[o.id]||{})[o.k];return !m||m[2]===undefined||m[2]===e.uid;});}
/* On a weak signal an answer may be lost and the app sends the same changes once more. Whatever is so already is left out: no second line in the log,
   no new number for everybody to fetch. A person who has been added by the first try gets what their author has typed since. */
function newOnly(T,ops,meta,u){
  var js=function(v){return v===undefined||v===null||v===''?'':JSON.stringify(v);},who={},fam={},hit={},out=[];
  T.people.forEach(function(p){who[p.id]=p;});T.families.forEach(function(f){fam[f.id]=f;});
  ops.forEach(function(o){
    var p,k;
    if(o.t==='padd'){
      if(!o.p)return;p=who[o.p.id];if(!p){if(!hit['i|'+o.p.id])out.push(o);hit['i|'+o.p.id]=1;return;}
      var m=meta.p[p.id]||{};if(!m._||m._[2]!==u.id)return;
      Object.keys(o.p).forEach(function(k){if(k==='id'||k==='x'||k==='dx'||k==='gx'||js(o.p[k])===js(p[k])||m[k]&&m[k][2]!==u.id)return;hit['p|'+p.id+'|'+k]=1;out.push({t:'p',id:p.id,k:k,v:o.p[k],gone:false});});
      return;}
    if(o.t==='lay'){out.push(o);return;}
    k=o.t==='title'?'title':keyOf(o);
    if(!hit[k]){
      if(o.t==='p'){p=who[o.id];if(!p&&!hit['i|'+o.id]||p&&js(p[o.k])===js(o.gone?undefined:o.v))return;}
      else if(o.t==='pdel'){if(!who[o.id])return;}
      else if(o.t==='f+'||o.t==='f-'){var on=!!fam[o.f]&&(fam[o.f][o.side]||[]).indexOf(o.p)>=0;if(on===(o.t==='f+')||o.t==='f+'&&!who[o.p]&&!hit['i|'+o.p])return;}
      else if(o.t==='title'){if(String(o.v)===T.title)return;}
      else if(o.t==='geo'){if(js((T.geo||{})[o.k])===js(o.v))return;}
    }
    hit[k]=1;out.push(o);
  });
  return out;
}
/* the tree without its pictures: the app has nearly all of them already and asks for the rest */
function thin(T){var R=JSON.parse(JSON.stringify(T,function(k,v){return (k==='photo'||k==='photoSrc')&&typeof v==='string'&&v.length>2000?'='+v.length+':'+v.slice(-60):v;}));return R;}

/* ---- the administrator's tools ---- */
function copies(props){var a=[],it=DriveApp.getFolderById(props.getProperty('FOLDER')).getFiles();while(it.hasNext()){var f=it.next();if(f.getName().indexOf('копия ')===0)a.push(f);}var at=function(f){return f.getName().replace(/^(копия \d{4}-\d\d-\d\d)\.drevo$/,'$1 00-00-00');};return a.sort(function(x,y){return at(x)<at(y)?1:-1;});}

function handle(q){
  var all=PropertiesService.getScriptProperties(),main=all.getProperty('CODE'),second=all.getProperty(BR+'CODE');
  if(!main)return {err:'setup'};
  secret(all,'ADMIN',12);
  var one=oneOf(all);if(one.code&&q.code===one.code)q.code=main;   // the link of the former second tree
  if(q.act==='room')return room(q,all,second);
  if(q.act==='look')return look(q,all);
  if(q.act==='lookjoin')return lookJoin(q,all);
  if(q.act==='libfile'){
    var lc=copyAt(copyMap(all),q),lt=q.token?sha(String(q.token)):'-';if(lc===null)return {err:'gone'};
    if(lc)return accounts(space(all,copyPre(lc))).users.some(function(x){return !x.blocked&&(x.tok||[]).indexOf(lt)>=0;})?libRead(q,all,copyPre(lc)):{err:'auth'};
    var tk=q.token?sha(String(q.token)):'-',who=function(p){return accounts(space(all,p)).users.filter(function(x){return !x.blocked&&(x.tok||[]).indexOf(tk)>=0;})[0];};
    return second&&q.code===second?(who(BR)?libRead(q,all,BR):{err:'auth'}):who('')?libRead(q,all,''):second&&who(BR)?libRead(q,all,BR):{err:'auth'};
  }
  var lock=LockService.getScriptLock();lock.waitLock(25000);
  try{
    SP='';
    var cid=copyAt(copyMap(all),q);if(cid===null)return {err:'gone'};
    if(cid){
      if(q.act==='cpjoin')return copyJoin(q,all,cid);
      SP=copyPre(cid);
      if(q.init)return {err:'act'};
      if(q.act==='people'||q.act==='login'||q.act==='signup')return run(q,all,null);
      var ct=q.token?sha(String(q.token)):'',cu=ct?accounts(space(all,SP)).users.filter(function(x){return (x.tok||[]).indexOf(ct)>=0;})[0]:null;
      if(!cu)return {err:'auth'};
      if(/^wish/.test(q.act||''))return wish(q,all,cu);
      if(q.act==='branch'||q.act==='bopen'||q.space)return {err:'act'};
      return run(q,all,null);
    }
    if(q.act==='people'||q.act==='login'||q.act==='signup'||q.init){
      if(second&&q.code===second)SP=BR;else if(q.code!==main)return {err:'code'};
      return run(q,all,null);
    }
    var th=q.token?sha(String(q.token)):'',at=function(p){return th?accounts(space(all,p)).users.filter(function(x){return (x.tok||[]).indexOf(th)>=0;})[0]:null;};
    var u=null;
    if(second&&q.code===second){u=at(BR);if(u)SP=BR;}
    if(!u)u=at('');
    if(!u&&second&&q.code!==second){u=at(BR);if(u)SP=BR;}
    if(!u)return {err:'auth'};
    if(/^wish/.test(q.act||''))return wish(q,all,u);
    if(!SP&&!u.blocked&&q.act==='unite')return u.admin?unite(q,all,u):{err:'admin'};
    if(!SP&&!u.blocked&&(q.act==='branch'||q.act==='bopen'||q.space==='b')){
      if(!u.admin)return {err:'admin'};
      if(q.act==='branch')return branch(q,all,u);
      if(!second)return {err:'nobranch'};
      SP=BR;
      if(q.act==='bopen'){   // the main tree's administrator walks into the second one without a password
        var ZA=accounts(space(all,BR)),me=ZA.users.filter(function(x){return x.id===u.id;})[0];
        if(!me){me={id:u.id,me:'',name:u.name,created:Date.now(),hash:u.hash,salt:u.salt,tok:[]};ZA.users.push(me);}
        me.admin=true;me.blocked=false;var s=session(ZA,me);s.code=second;s.label=all.getProperty(BR+'LABEL')||'';return s;
      }
      if(/^(members|block|reset|newcode|revert|backups|copy|restore|log|logdel)$/.test(q.act||''))return run(q,all,{id:u.id,name:u.name,me:'',admin:true,tok:[],seen:Date.now()});
      return {err:'act'};
    }
    return run(q,all,null);
  }catch(err){if(SP)return {err:'server',msg:'Не получилось'};throw err;}
  finally{lock.releaseLock();}
}
/* The two trees become one. The main one already holds everything the second one has (mirror), so only its people come over: with their card, name and password.
   Their comments, chat and papers join the lists of the main tree, and both old links lead to it. The files of the second tree stay on the Drive as they were.
   Asked without go it only says what would happen. Until the last step nothing is different for anybody, so it can be started again. */
function oneOf(all){try{return JSON.parse(all.getProperty('ONE')||'{}');}catch(e){return {};}}
function unite(q,all,u){
  if(!all.getProperty(BR+'CODE'))return {ok:true,done:1};
  var zp=space(all,BR),file=DriveApp.getFileById(all.getProperty('TREE')),st=readTree(file.getBlob().getDataAsString('UTF-8')),W=st.tree,Z=readTree(DriveApp.getFileById(zp.getProperty('TREE')).getBlob().getDataAsString('UTF-8')).tree;
  if(!W||!Z)return {err:'empty'};
  var al=(st.alias||{}).p||{},here={},to=function(i){return al[i]||i;},A=accounts(all),ZA=accounts(zp),uid={},card={},n=0,same=[];
  W.people.forEach(function(p){here[p.id]=p;});
  A.users.forEach(function(x){uid[x.id]=x;if(x.me)card[x.me]=x;});
  var only=Z.people.filter(function(p){return !p.ghostOf&&p.first&&!here[to(p.id)];}).map(fullName),who={},pep=secret(zp,'PEPPER',32)===secret(all,'PEPPER',32);
  ZA.users.forEach(function(x){
    var me=x.me&&here[to(x.me)]?to(x.me):'',m=uid[x.id];
    if(m){who[x.id]=m.id;if(q.go)m.tok=(m.tok||[]).concat((x.tok||[]).filter(function(t){return (m.tok||[]).indexOf(t)<0;})).slice(-40);return;}   // the administrator walked over with the same account
    if(me&&card[me]){who[x.id]=card[me].id;same.push(x.name);return;}   // the same card in both: they sign in with the password it has here
    n++;who[x.id]=x.id;if(!q.go)return;
    var y=SYNCORE.copy(x);y.me=me;delete y.admin;if(!pep)y.hash='';A.users.push(y);uid[y.id]=y;if(me)card[me]=y;});
  if(!q.go)return {ok:true,n:n,same:same,only:only};
  backup(all,file,'перед объединением');
  var L,ZL,have,K=FAMS(W);
  if(zp.getProperty('LIB')){L=library(all,true);ZL=library(zp);have={};L.items.forEach(function(i){have[i.id]=1;});
    ZL.items.forEach(function(i){if(have[i.id])return;var y=SYNCORE.copy(i),o=L.over[i.id]||{};y.people=(y.people||[]).map(to);Object.keys(o).forEach(function(k){y[k]=o[k];});y.r=++L.rev;L.items.push(y);});L.save();}
  ['COM','CHAT'].forEach(function(kind){if(!zp.getProperty(kind))return;
    var count={},h='',best=0;Z.people.forEach(function(p){if(here[to(p.id)])K.rooms(to(p.id)).forEach(function(x){count[x.h]=(count[x.h]||0)+1;});});Object.keys(count).forEach(function(k){if(count[k]>best)best=count[k],h=k;});   // the common chat of the second tree was the chat of this family
    L=talk(all,true,kind);ZL=talk(zp,false,kind);have={};L.items.forEach(function(i){have[i.id]=1;});
    ZL.items.forEach(function(i){if(have[i.id])return;var y=SYNCORE.copy(i);if(kind==='COM')y.pid=to(y.pid);else if(/^(dm|gr):/.test(y.h||'')){if(/^dm:/.test(y.h))y.h='dm:'+y.h.split(':').slice(1).map(function(i){return who[i]||i;}).sort().join(':');}else{var k=y.h?K.room(to(y.h)):h;if(k)y.h=k;}if(y.uid&&who[y.uid])y.uid=who[y.uid];y.r=++L.rev;L.items.push(y);});
    if(ZL.groups){L.groups=L.groups||{};Object.keys(ZL.groups).forEach(function(k){if(!L.groups[k]){var v=ZL.groups[k];v.m=v.m.map(function(i){return who[i]||i;});L.groups[k]=v;}});}
    L.items.sort(function(a,b){return a.ts-b.ts;});L.save();});
  var wf=all.getProperty('WISH');if(wf){wf=DriveApp.getFileById(wf);var ws=JSON.parse(wf.getBlob().getDataAsString('UTF-8'));ws.forEach(function(w){var i=String(w.u).indexOf(BR)===0?w.u.slice(BR.length):'';if(who[i])w.u=who[i];});wf.setContent(JSON.stringify(ws));}
  var M=copyMap(all),mv=false;Object.keys(M).forEach(function(i){var o=String(M[i][1]);if(o.indexOf(BR)===0&&who[o.slice(BR.length)]){M[i][1]=who[o.slice(BR.length)];if(all.getProperty(copyPre(i)+'SRC')===BR)all.setProperty(copyPre(i)+'SRC','');mv=true;}});
  if(mv)all.setProperty('COPIES',JSON.stringify(M));
  A.save();
  all.setProperty('ONE',JSON.stringify({code:all.getProperty(BR+'CODE'),look:all.getProperty(BR+'LOOK')||'',at:Date.now(),by:u.id}));
  all.setProperty(BR+'CODE','');   // last: from here on there is one tree
  return {ok:true,done:1,n:n,same:same,only:only};
}
/* the second tree is cut out of the main one: above the chosen people nothing is taken, and only those still connected to them stay */
function branch(q,all,u){
  var S=readTree(DriveApp.getFileById(all.getProperty('TREE')).getBlob().getDataAsString('UTF-8')).tree,cuts=(q.cuts||[]).map(String),label=String(q.label||'').trim().slice(0,40);
  if(q.show){   // who from this tree may be seen in the second one: only its maker says
    if(!owner(all,u))return {err:'admin'};
    var ids=[].concat(q.show).map(String).filter(function(i){return S&&S.people.some(function(p){return p.id===i;});}).slice(0,50);
    all.setProperty(BR+'SHOW',JSON.stringify(ids));return {ok:true,branch:{label:all.getProperty(BR+'LABEL'),invite:all.getProperty(BR+'CODE'),mine:1,show:ids}};}
  if(all.getProperty(BR+'CODE')&&!q.cuts){if(label)all.setProperty(BR+'LABEL',label);return {ok:true,branch:{label:all.getProperty(BR+'LABEL'),invite:all.getProperty(BR+'CODE')}};}
  if(!S||!label||!cuts.length||!cuts.every(function(i){return S.people.some(function(p){return p.id===i;});}))return {err:'cuts'};
  if(all.getProperty(BR+'CODE')&&accounts(space(all,BR)).users.some(function(x){return x.id!==u.id;}))return {err:'busy'};   // somebody already uses it
  var T=SYNCORE.part(S,cuts);T.id='t'+uuid().slice(0,12);
  var p=space(all,BR),d=DriveApp.createFolder(FOLDER+' ('+label+')'),st={rev:1,layRev:1,tree:T,born:Date.now(),meta:{p:{},l:{}},metaSaved:1,relay:1},code=uuid().slice(0,20);
  var tw=u.me&&T.people.some(function(x){return x.id===u.me;})?u.me:'';
  p.setProperty('FOLDER',d.getId());
  var zf=d.createFile('family.drevo','{}');writeTree(zf,st);p.setProperty('TREE',zf.getId());
  p.setProperty('HIST',d.createFile('history.json','[]').getId());
  p.setProperty('ACC',d.createFile('accounts.json',JSON.stringify({users:[{id:u.id,me:tw,name:u.name,created:Date.now(),admin:true,hash:u.hash,salt:u.salt,tok:[]}]})).getId());
  p.setProperty('PEPPER',secret(all,'PEPPER',32));p.setProperty('ADMIN',uuid().slice(0,12));p.setProperty('DAY','');p.setProperty('LIB','');p.setProperty('LIBREV','0');p.setProperty('COM','');p.setProperty('COMREV','0');p.setProperty('CHAT','');p.setProperty('CHATREV','0');p.setProperty('LABEL',label);
  p.setProperty('OWNER',u.id);p.setProperty('SHOW','[]');p.setProperty('CUTS',JSON.stringify(cuts));
  p.setProperty('CODE',code);   // last: from here on the second link works
  return {ok:true,n:T.people.length,branch:{label:label,invite:code}};
}
/* A change made through the second link, repeated in the main tree. before/after are the second tree.
   What only the main tree holds is never lost: a person with relatives there stays, and somebody added again there is recognised instead of doubled. */
function mirror(all,before,after,u){
  var ops=SYNCORE.diff(before,after).filter(function(o){return o.t!=='title';});if(!ops.length)return;
  var file=DriveApp.getFileById(all.getProperty('TREE')),st=readTree(file.getBlob().getDataAsString('UTF-8')),S=st.tree;if(!S)return;
  var hf=DriveApp.getFileById(all.getProperty('HIST')),H=JSON.parse(hf.getBlob().getDataAsString('UTF-8')),meta=metaOf(st,function(){return H;});
  var al=st.alias||(st.alias={p:{},f:{}});
  ops=SYNCORE.carry(S,before,after,ops,al,claims(accounts(space(all,''))));
  if(ops.length){
    var by={id:u.id,name:u.name},n=H.length,old=H.slice();
    backup(all,file);record(H,S,ops,by,meta,1);stamp(meta,ops,by);SYNCORE.apply(S,ops);st.rev++;
    if(ops.some(function(o){return SYNCORE.STRUCT[o.t];}))st.relay=1;   // the next person in the main tree arranges it and sends the places back
    st.by=st.by||{};st.by[u.id]=Date.now();
    hf.setContent(JSON.stringify(slim(H.slice(-3000))));
  }
  writeTree(file,st);
}
/* The other way round: what the maker of the second tree does himself in the main one also goes into the second,
   as far as it lies on his own side of it. «His side» starts at his card and does not go through the parent behind whom the tree was cut.
   Nobody else's changes are ever carried, and nobody the second tree doesn't know is named there unless he added them himself. */
function owner(all,u){
  if(!u.admin||!all.getProperty(BR+'CODE'))return false;
  var o=all.getProperty(BR+'OWNER');
  if(!o){o=(accounts(space(all,BR)).users[0]||{}).id||'-';all.setProperty(BR+'OWNER',o);}
  return o===u.id;
}
function keyOf(o){return o.t==='p'?'p|'+o.id+'|'+o.k:o.t==='padd'?'i|'+o.p.id:o.t==='pdel'?'i|'+o.id:o.t==='geo'?'g|'+o.k:o.f+'|'+o.side+'|'+o.p;}
/* was: the main tree before his own changes; made: their lines in its history; undone: lines he has just taken back */
function share(all,was,st,u,made,undone,mainH){
  var p=space(all,BR),file=DriveApp.getFileById(p.getProperty('TREE')),zt=readTree(file.getBlob().getDataAsString('UTF-8')),Z=zt.tree,W=st.tree;if(!Z||!W)return;
  var hf=DriveApp.getFileById(p.getProperty('HIST')),H=JSON.parse(hf.getBlob().getDataAsString('UTF-8')),meta=metaOf(zt,function(){return H;}),al=st.alias||{p:{},f:{}},born=zt.born||0,by={id:u.id,name:u.name},touched=false;
  var first=!st.sent||st.sent.at!==born||!!st.sent.again;if(!st.sent||st.sent.at!==born)st.sent={at:born,p:{}};delete st.sent.again;
  var sent=st.sent.p,his=function(b,i){return !!(b&&b[2]===u.id&&b[1]>born);};
  var cuts=JSON.parse(p.getProperty('CUTS')||'null'),note=function(why,n){if(!u.quiet)all.setProperty(BR+'SENT',JSON.stringify({at:Date.now(),why:why||'',n:n||0}));};
  if(!cuts){   // the tree was made by an earlier version of this script: the cut is where the oldest people of the main tree are missing
    var zi={},lost={};Z.people.forEach(function(x){zi[x.id]=1;});H.forEach(function(e){if(e.what&&e.what.indexOf('-')>=0)lost[e.pid]=1;});cuts=[];
    var out={};W.people.forEach(function(x){var b=(st.meta.p[x.id]||{})._;if(!zi[x.id]&&!lost[x.id]&&!(b&&b[1]>born))out[x.id]=1;});
    W.families.forEach(function(f){if(f.parents.some(function(i){return out[i];}))f.children.forEach(function(i){if(zi[i]&&cuts.indexOf(i)<0)cuts.push(i);});});
    if(!cuts.length){st.sent.again=1;note('cuts');return;}
    p.setProperty('CUTS',JSON.stringify(cuts));
  }
  var twins=function(e){return H.filter(function(x){return (e.z||[]).indexOf(x.id)>=0;});},copied=false,safe=function(){if(!copied)backup(p,file);copied=true;touched=true;};
  undone.slice().reverse().forEach(function(e){twins(e).reverse().forEach(function(x){   // taken back here: the same line is taken back there
    if(x.undone)return;safe();var xi=takeBack(meta,x);SYNCORE.apply(Z,xi);stamp(meta,xi,null);x.undone=true;if(x.inv.some(function(o){return SYNCORE.STRUCT[o.t];}))zt.relay=1;});});
  var ops=SYNCORE.diff(was,W),now={};ops.forEach(function(o){if(o.t==='padd')now[o.p.id]=1;});
  if(first){var old=[];   // the first time: also what he has done since the second tree was made
    Object.keys(st.meta.l).forEach(function(k){var q=k.split('|'),f=his(st.meta.l[k])&&W.families.filter(function(x){return x.id===q[0];})[0];if(f&&f[q[1]].indexOf(q[2])>=0)old.push({t:'f+',f:q[0],side:q[1],p:q[2]});});
    W.people.forEach(function(x){var m=st.meta.p[x.id]||{};Object.keys(m).forEach(function(k){if(k!=='_'&&his(m[k]))old.push({t:'p',id:x.id,k:k,v:x[k]===undefined?null:x[k],gone:x[k]===undefined});});});
    ops=old.concat(ops);}
  var inv=function(e,key){return (e.inv||[]).filter(function(o){return keyOf(o)===key;})[0];};
  var tool={also:u.also,
    may:function(i){return now[i]&&sent[i]===2||his((st.meta.p[i]||{})._)&&(!sent[i]||!!now[i]);},
    person:function(x,id){   // somebody he took away and brings back is there as they were there
      if(sent[x.id]===2)for(var i=H.length-1;i>=0;i--){var o=inv(H[i],'i|'+id);if(o&&o.p)return SYNCORE.copy(o.p);}
      var q=SYNCORE.copy(x),m=st.meta.p[x.id]||{};Object.keys(m).forEach(function(k){if(k!=='_'&&m[k]&&m[k][2]!==u.id)delete q[k];});return q;},
    back:function(o,id){   // the value from before his own edit again: there it is the one they had
      for(var i=mainH.length-1;i>=0&&i>=mainH.length-60;i--){var e=mainH[i];if(e.pid!==o.id||e.uid!==u.id||e.undone||!e.z)continue;
        var a=inv(e,keyOf(o));if(!a)continue;if(JSON.stringify(a.gone?null:a.v)!==JSON.stringify(o.gone?null:o.v))return null;
        var t=twins(e).map(function(x){return inv(x,'p|'+id+'|'+o.k);}).filter(Boolean)[0];return t||null;}
      return null;}};
  var me=W.people.some(function(x){return x.id===u.me;})?u.me:'';if(!me)st.sent.again=1;
  var inZ=me&&Z.people.some(function(x){return x.id===me||al.p[x.id]===me;});if(me&&!inZ)st.sent.again=1;
  ops=me?give(was,W,Z,ops,al,me,cuts,tool):[];
  note(!me?'me':!inZ?'part':'',ops.length);
  if(ops.length){
    safe();var lines=record(H,Z,ops,by,meta),ip={};Object.keys(al.p).forEach(function(i){ip[al.p[i]]=i;});
    made.forEach(function(e){lines.forEach(function(x){if(x.pid===(ip[e.pid]||e.pid)&&(e.z||(e.z=[])).indexOf(x.id)<0)e.z.push(x.id);});});
    stamp(meta,ops,by);SYNCORE.apply(Z,ops);
    ops.forEach(function(o){if(o.t==='padd')sent[o.p.id]=1;else if(o.t==='pdel')sent[al.p[o.id]||o.id]=2;});
    if(ops.some(function(o){return SYNCORE.STRUCT[o.t];}))zt.relay=1;
  }
  if(!touched)return;
  zt.rev++;zt.by={};H.forEach(function(e){if(!e.undone)zt.by[e.uid||e.who]=e.ts;});
  hf.setContent(JSON.stringify(slim(H.slice(-3000))));writeTree(file,zt);
}
/* his changes of the whole tree W (it was B before), said in the terms of the part Z */
function give(B,W,Z,ops,al,me,cuts,tool){
  var js=JSON.stringify,z={},zf={},w={},ip={},jf={},out=[],add={},done={};
  Z.people.forEach(function(p){z[p.id]=p;});Z.families.forEach(function(f){zf[f.id]=f;});W.people.forEach(function(p){w[p.id]=p;});
  Object.keys(al.p).forEach(function(i){if(z[i])ip[al.p[i]]=i;});Object.keys(al.f).forEach(function(i){if(zf[i])jf[al.f[i]]=i;});
  var P=function(i){return ip[i]||i;},F=function(i){return jf[i]||i;},there=function(i){return !!z[P(i)];};
  var open={};if(!there(me))return out;
  [B,W].forEach(function(T){
    var fam={},stop={};T.families.forEach(function(f){f.parents.concat(f.children).forEach(function(i){(fam[i]||(fam[i]=[])).push(f);});});
    cuts.forEach(function(i){stop[i]=1;});
    var leads=function(q,not){var seen={},todo=[q];seen[me]=1;while(todo.length){var i=todo.pop();if(seen[i])continue;seen[i]=1;if(cuts.indexOf(i)>=0)return true;
      (fam[i]||[]).forEach(function(f){if(f!==not)f.parents.concat(f.children).forEach(function(k){if(!seen[k])todo.push(k);});});}return false;};
    (fam[me]||[]).forEach(function(f){if(f.children.indexOf(me)<0)return;var bad=f.parents.filter(function(q){return leads(q,f);});if(bad.length<f.parents.length)bad.forEach(function(q){stop[q]=1;});});
    var seen={},todo=[me];
    while(todo.length){var i=todo.pop();if(seen[i])continue;seen[i]=1;open[i]=1;(fam[i]||[]).forEach(function(f){f.parents.concat(f.children).forEach(function(k){if(!seen[k]&&!stop[k]&&(there(k)||tool.may(k)))todo.push(k);});});}
  });
  if(tool.also&&there(tool.also))[B,W].forEach(function(T){   // a named relative: their own card too, and a partner or children they add to it
    var todo=[tool.also],seen={};
    while(todo.length){var i=todo.pop();if(seen[i])continue;seen[i]=1;open[i]=1;T.families.forEach(function(f){if(f.parents.indexOf(i)<0)return;f.parents.concat(f.children).forEach(function(k){if(!seen[k]&&!there(k)&&tool.may(k))todo.push(k);});});}
  });
  var off=(typeof z[P(me)].gen==='number'&&w[me]&&typeof w[me].gen==='number')?z[P(me)].gen-w[me].gen:0,has=function(i){return there(i)||!!add[i];};
  var push=function(o){var k=keyOf(o);if(done[k])return;done[k]=1;out.push(o);};
  var come=W.people.filter(function(p){return open[p.id]&&!there(p.id)&&!p.ghostOf;});
  come.forEach(function(p){
    var q=tool.person(p,p.id);delete q.ghostOf;q.gen=(p.gen||0)+off;
    var row=W.people.filter(function(k){return k.gen===p.gen&&there(k.id);}),l=null,r=null;   // beside the same neighbour as here
    row.forEach(function(k){if(k.x<=p.x){if(!l||k.x>l.x)l=k;}else if(!r||k.x<r.x)r=k;});
    if(l){var x0=z[P(l.id)].x||0,nx=Infinity;Z.people.forEach(function(k){if(k.gen===q.gen&&k.x>x0&&k.x<nx)nx=k.x;});q.x=x0+Math.min((p.x||0)-(l.x||0),(nx-x0)*.8);}
    else if(r)q.x=(z[P(r.id)].x||0)-((r.x||0)-(p.x||0));
    add[p.id]=1;push({t:'padd',p:q});});
  var link=function(f,side,i){   // a person joins a family; if it is new there, those it is about come along
    if(!has(i))return;var f0=zf[F(f.id)],put=function(s,k){if(has(k)&&!(f0&&f0[s].indexOf(P(k))>=0))push({t:'f+',f:F(f.id),side:s,p:P(k)});};
    put(side,i);if(f0)return;f.parents.forEach(function(k){put('parents',k);});if(side==='parents')f.children.forEach(function(k){put('children',k);});};
  W.families.forEach(function(f){['parents','children'].forEach(function(s){f[s].forEach(function(i){if(add[i])link(f,s,i);});});});
  var fam=function(T,id){return T.families.filter(function(f){return f.id===id;})[0];},ours=function(f){return !!f&&f.parents.concat(f.children).some(function(i){return open[i]&&has(i);});};
  ops.forEach(function(o){
    var f,q,k;
    if(o.t==='f+'){f=fam(W,o.f);if(ours(f)&&f[o.side].indexOf(o.p)>=0)link(f,o.side,o.p);}
    else if(o.t==='f-'){f=zf[F(o.f)];if(f&&there(o.p)&&f[o.side].indexOf(P(o.p))>=0&&ours(fam(B,o.f)))push({t:'f-',f:f.id,side:o.side,p:P(o.p)});}
    else if(o.t==='pdel'){if(open[o.id]&&there(o.id))push({t:'pdel',id:P(o.id)});}
    else if(o.t==='p'){
      if(!open[o.id]||!there(o.id)||!w[o.id]||o.k==='ghostOf')return;q=z[P(o.id)];
      (/^photo/.test(o.k)?['photo','photoSrc','photoEd']:[o.k]).forEach(function(n){   // a picture and its frame only make sense together
        var v=w[o.id][n],a={t:'p',id:P(o.id),k:n,v:v===undefined?null:SYNCORE.copy(v),gone:v===undefined},b=n==='gen'?null:tool.back({t:'p',id:o.id,k:n,v:a.v,gone:a.gone},P(o.id));
        if(b){a.v=SYNCORE.copy(b.v);a.gone=b.gone;if(a.gone)a.v=null;}
        if(n==='gen')a.v=v+off;
        if(js(q[n]===undefined?null:q[n])!==js(a.v))push(a);});
    }
  });
  var R=SYNCORE.apply(SYNCORE.copy(Z),out),low=function(s){return String(s||'').toLowerCase().replace(/ё/g,'е');},txt=low(R.people.map(function(p){return [p.live,p.bplace,p.dplace,p.grave].join(' ; ');}).join(' ; '));
  ops.forEach(function(o){if(o.t==='geo'&&txt.indexOf(low(o.k))>=0&&js((Z.geo||{})[o.k])!==js(o.v))push({t:'geo',k:o.k,v:SYNCORE.copy(o.v)});});
  return out;
}
/* The library: scans, papers and photos linked to people. Every file lies in the tree's folder on the Drive as an ordinary picture or document,
   library.json only lists them with a small preview. The main tree also shows what the second one has; its own remarks on those are kept apart (over). */
var LIBMIME=/^data:((?:image\/(?:webp|jpeg|png))|application\/(?:pdf|msword|rtf|vnd\.[\w.\-]+)|text\/plain);base64,/;
function library(props,make){
  var id=props.getProperty('LIB'),f=null,L={items:[],over:{},rev:0};
  if(id){f=DriveApp.getFileById(id);L=JSON.parse(f.getBlob().getDataAsString('UTF-8'));}
  else if(make){f=DriveApp.getFolderById(props.getProperty('FOLDER')).createFile('library.json','{"items":[],"over":{},"rev":0}');props.setProperty('LIB',f.getId());}
  L.save=function(){f.setContent(JSON.stringify({items:L.items,over:L.over,rev:L.rev}));props.setProperty('LIBREV',String(L.rev));};
  return L;
}
function libText(o,to){
  [['title',200],['date',60],['src',400],['url',1000],['note',4000]].forEach(function(k){if(k[0] in o)to[k[0]]=String(o[k[0]]||'').slice(0,k[1]);});
  if('url' in o&&to.url&&!/^https?:\/\//.test(to.url))to.url='';
  if('kind' in o)to.kind=o.kind==='photo'?'photo':'doc';
  if(o.people)to.people=o.people.filter(function(i,n,a){return typeof i==='string'&&/^[\w-]{1,40}$/.test(i)&&a.indexOf(i)===n;}).slice(0,80);
  return to;
}
function libFile(props,data,name){
  var m=String(data||'').match(LIBMIME);if(!m||data.length>2e7)return null;
  var ext={'image/webp':'webp','image/jpeg':'jpg','image/png':'png','application/pdf':'pdf','text/plain':'txt','application/msword':'doc','application/rtf':'rtf'}[m[1]]||(m[1].indexOf('wordprocessingml')>0?'docx':m[1].indexOf('spreadsheetml')>0?'xlsx':'bin');
  var nm='библиотека '+String(name||'без названия').replace(/[\\\/:*?"<>|\n]/g,' ').slice(0,80)+'.'+ext;
  var f=DriveApp.getFolderById(props.getProperty('FOLDER')).createFile(Utilities.newBlob(Utilities.base64Decode(data.slice(m[0].length)),m[1],nm));
  return {f:f.getId(),mime:m[1],size:Math.round((data.length-m[0].length)*.75)};
}
function libRead(q,all,sp){   // only reads, so nobody waits for it
  var id=String(q.id||''),x=library(space(all,sp)).items.filter(function(i){return i.id===id;})[0];
  if(!x&&!sp&&all.getProperty(BR+'CODE'))x=library(space(all,BR)).items.filter(function(i){return i.id===id;})[0];
  var p=x&&x.files[+q.n||0];if(!p)return {err:'nofile'};
  return {ok:true,data:'data:'+p.mime+';base64,'+Utilities.base64Encode(DriveApp.getFileById(p.f).getBlob().getBytes())};
}
function lib(q,all,props,u,st){
  var Z=!SP&&all.getProperty(BR+'CODE')?library(space(all,BR)):null,L,x,id=String(q.id||(q.item||{}).id||'');
  var find=function(l){return l.items.filter(function(i){return i.id===id;})[0];};
  if(q.act==='libadd'){
    if(!/^[\w-]{1,40}$/.test(id))return {err:'id'};
    L=library(props,true);
    if(!find(L)){
      x=libText(q.item,{id:id,kind:'doc',title:'',people:[],by:u.name,uid:u.id,ts:Date.now(),files:[]});
      if(q.data){var a=libFile(props,q.data,x.title);if(!a)return {err:'file'};x.files.push(a);}else if(!x.url)return {err:'file'};
      if(/^data:image\/(webp|jpeg|png);base64,[\w+\/=]+$/.test(q.thumb||'')&&q.thumb.length<60000)x.thumb=q.thumb;
      x.r=++L.rev;L.items.push(x);L.save();
    }
  }else if(q.act==='libpage'||q.act==='libset'||q.act==='libdel'){
    L=library(props,true);x=find(L);
    if(!x&&Z&&q.act==='libset'&&find(Z)){   // a remark of the main tree on something from the second one: stays here
      x=L.over[id]=libText(q.item||{},L.over[id]||{});x.r=++L.rev;L.save();
    }else if(!x)return {err:'nofile'};
    else if(q.act==='libpage'){if(x.files.length!==+q.n)return {ok:true,rev:L.rev};var b=x.files.length<60&&libFile(props,q.data,x.title+' '+(x.files.length+1));if(!b)return {err:'file'};x.files.push(b);x.r=++L.rev;L.save();}
    else if(q.act==='libset'){libText(q.item||{},x);x.ed=u.name;x.r=++L.rev;L.save();}
    else{
      x.files.forEach(function(p){if(paperUsed(all,p.f))return;try{DriveApp.getFileById(p.f).setTrashed(true);}catch(e){}});   // the Drive keeps it in the bin for 30 days
      L.items=L.items.filter(function(i){return i!==x;});L.rev++;L.save();}
  }
  L=library(props);var since=q.since||[0,0],al=(st.alias||{}).p||{},ids=[],out=[];
  var show=function(i,b,o){
    ids.push(i.id);if(i.r<=since[b?1:0]&&!(o&&o.r>since[0]))return;
    var y={};Object.keys(i).forEach(function(k){y[k]=i[k];});y.files=i.files.map(function(p){return {mime:p.mime,size:p.size};});
    if(b){y.b=1;y.people=y.people.map(function(k){return al[k]||k;});if(o)Object.keys(o).forEach(function(k){if(k!=='r')y[k]=o[k];});}
    delete y.r;out.push(y);};
  L.items.forEach(function(i){show(i,0);});if(Z)Z.items.forEach(function(i){show(i,1,L.over[i.id]);});
  return {ok:true,items:out,ids:ids,rev:[L.rev,Z?Z.rev:0]};
}
/* Comments pinned to places on the tree (COM: pid is the nearest person, at says how far from their card, so the pin goes along when the tree is arranged; to names the comment it answers) and the chat of a tree (CHAT). They lie in files of their own, so that a comment can never touch the tree, its log or its copies.
   A removed one is only marked and can be brought back. Everybody signed in may write; only the author changes a text, the author or an administrator removes it. */
function talk(props,make,kind){
  kind=kind||'COM';var id=props.getProperty(kind),f=null,L={items:[],rev:0};
  if(id){f=DriveApp.getFileById(id);L=JSON.parse(f.getBlob().getDataAsString('UTF-8'));}
  else if(make){f=DriveApp.getFolderById(props.getProperty('FOLDER')).createFile(kind==='COM'?'comments.json':'chat.json','{"items":[],"rev":0}');props.setProperty(kind,f.getId());}
  L.save=function(){f.setContent(JSON.stringify({items:L.items,rev:L.rev,groups:L.groups}));props.setProperty(kind+'REV',String(L.rev));};
  return L;
}
/* The main tree also shows what is written in the second one. The other way only what its maker, or a relative he has named, writes under a person
   both trees have, and only if their app has told them so (z); such a comment is kept in the second tree alone. */
function comment(q,all,props,u,st){
  var id=String(q.id||''),al=(st.alias||{}).p||{},zp=!SP&&all.getProperty(BR+'CODE')?space(all,BR):null,both=null;
  if(zp&&st.tree&&(owner(all,u)||shown(all,u))){
    var zt=JSON.parse(DriveApp.getFileById(zp.getProperty('TREE')).getBlob().getDataAsString('UTF-8')).tree,here={};both={};
    st.tree.people.forEach(function(p){here[p.id]=1;});
    if(zt)zt.people.forEach(function(p){var m=al[p.id]||p.id;if(here[m])both[m]=p.id;});
  }
  var find=function(L){return L.items.filter(function(c){return c.id===id;})[0];},text=String(q.t||'').trim().slice(0,2000);
  if(q.act!=='com'){
    if(!/^[\w-]{1,40}$/.test(id))return {err:'id'};
    var L=talk(props,true),x=find(L);if(!x&&zp){var ZL=talk(zp);x=find(ZL);if(x)L=ZL;}
    if(q.act==='comadd'){
      if(!x){   // sent twice on a weak signal it counts once
        var pid=String(q.pid||'');if(!text)return {err:'empty'};
        if(!st.tree||!st.tree.people.some(function(p){return p.id===pid;}))return {err:'gone'};
        if(outside(u,st,[{t:'p',id:pid}],st.meta)[0])return {err:'other'};
        var to=String(q.to||''),root=null,far=false,n={};
        if(to){id=to;root=find(L);if(!root&&zp){root=find(talk(zp));far=!!root;}id=String(q.id);if(!root||root.x||root.to)return {err:'gone'};}   // an answer lies where the comment itself does
        if(q.z&&both&&both[pid]&&(!to||far)){L=talk(zp,true);pid=both[pid];}
        n={id:id,pid:pid,t:text,by:u.name,uid:u.id,ts:Date.now(),r:++L.rev};
        if(to)n.to=to;else n.at=(Array.isArray(q.at)?q.at:[]).slice(0,4).map(function(v){return Math.round(+v)||0;});
        L.items.push(n);L.save();
      }
    }else{
      if(!x)return {err:'gone'};
      if(q.act==='comset'){if(x.x)return {err:'gone'};if(x.uid!==u.id)return {err:'admin'};if(!text)return {err:'empty'};if(x.t!==text){x.t=text;x.ed=Date.now();x.r=++L.rev;L.save();}}
      else if(q.act==='comdel'){
        if(!u.admin&&(x.uid!==u.id||q.back&&x.x&&x.x!==u.id))return {err:'admin'};   // what an administrator has removed stays removed
        if(!x.x!==!!q.back){if(q.back)delete x.x;else x.x=u.id;x.r=++L.rev;L.save();}}
      else return {err:'act'};
    }
  }
  var A=talk(props),B=zp?talk(zp):null,since=q.since||[0,0],out=[];
  var show=function(c,b){if(c.r<=(+since[b]||0))return;if(c.x){out.push({id:c.id,x:1});return;}
    var y={id:c.id,pid:b?al[c.pid]||c.pid:c.pid,t:c.t,by:c.by,uid:c.uid,ts:c.ts};if(c.ed)y.ed=1;if(c.to)y.to=c.to;if(c.at)y.at=c.at;if(b)y.b=1;out.push(y);};
  A.items.forEach(function(c){show(c,0);});if(B)B.items.forEach(function(c){show(c,1);});
  return {ok:true,coms:out,rev:[A.rev,B?B.rev:0],both:both?Object.keys(both):[]};
}
/* The chat: every family in a tree has its own (h: the person at its beginning, see FAMS), what has none is the common one. Everybody may read all of them, one writes in one's own two.
   Every tree keeps its chats apart, and neither of two trees learns anything of the other's. A long one keeps its oldest part in a file beside it. */
function chat(q,props,u,st){
  var L=talk(props,q.act!=='chat','CHAT'),id=String(q.id||''),text=String(q.t||'').trim().slice(0,2000),x=L.items.filter(function(c){return c.id===id;})[0];
  if(q.act!=='chat'&&!/^[\w-]{1,40}$/.test(id))return {err:'id'};
  /* Private chats: 'dm:a:b' between two accounts, 'gr:x' a group with its members in L.groups. Only they ever get or touch what is written there, an administrator included. */
  var G=L.groups||(L.groups={}),A=accounts(props),PRIV=function(h){return /^(dm|gr):/.test(h||'');};
  var there=function(i){return A.users.filter(function(y){return y.id===i&&!y.blocked&&y.name;})[0];};
  var mine=function(h){if(!PRIV(h))return true;if(h.indexOf('dm:')===0){var p=h.split(':');return p[1]===u.id||p[2]===u.id;}return !!G[h]&&G[h].m.indexOf(u.id)>=0;};
  if(x&&!mine(x.h))return {err:'gone'};
  if(q.act==='chatadd'){
    if(!x){
      if(!text)return {err:'empty'};
      var n={id:id,t:text,by:u.name,uid:u.id,ts:Date.now(),r:++L.rev};if(q.q)n.q={i:String(q.q.i||'').slice(0,40),b:String(q.q.b||'').slice(0,60),t:String(q.q.t||'').slice(0,140)};
      if(q.h&&PRIV(String(q.h))){var w=String(q.h);
        if(w.indexOf('dm:')===0){var two=w.split(':').slice(1).sort(),to=two[0]===u.id?two[1]:two[0];if(two.length!==2||two[0]===two[1]||two.indexOf(u.id)<0||!there(to))return {err:'other'};w='dm:'+two.join(':');}
        else if(!mine(w))return {err:'other'};
        n.h=w;}
      else if(q.h){var K=st.tree&&FAMS(st.tree),h=K&&K.top(String(q.h))?K.room(String(q.h)):'';if(!h)return {err:'gone'};if(!u.admin&&!K.rooms(u.me).some(function(x){return x.h===h;}))return {err:'other'};n.h=h;}
      L.items.push(n);
      if(L.items.length>6000)DriveApp.getFolderById(props.getProperty('FOLDER')).createFile('чат, начало до '+new Date(L.items[2999].ts).toISOString().slice(0,10)+'.json',JSON.stringify(L.items.splice(0,3000)));
      L.save();
    }
  }else if(q.act==='chatgrp'){
    var gh='gr:'+id,gr=G[gh];if(gr&&gr.m.indexOf(u.id)<0)return {err:'gone'};
    var add=[].concat(q.add||[]).map(String).filter(function(i,n){return i!==u.id&&there(i)&&(!gr||gr.m.indexOf(i)<0);});
    if(!gr){if(add.length<2)return {err:'empty'};G[gh]={n:String(q.name||'').trim().slice(0,60),m:[u.id].concat(add).slice(0,100),ts:Date.now()};L.rev++;L.save();}
    else if(add.length){gr.m=gr.m.concat(add).slice(0,100);L.rev++;L.items.filter(function(c){return c.h===gh;}).slice(-100).forEach(function(c){c.r=++L.rev;});L.save();}
  }else if(q.act==='chatleave'){
    var lh='gr:'+id,lg=G[lh];
    if(lg&&lg.m.indexOf(u.id)>=0){lg.m=lg.m.filter(function(i){return i!==u.id;});if(!lg.m.length)delete G[lh];L.rev++;L.save();}
  }else if(q.act==='chatset'){
    if(!x||x.x)return {err:'gone'};if(x.uid!==u.id)return {err:'admin'};if(!text)return {err:'empty'};
    if(x.t!==text){x.t=text;x.ed=Date.now();x.r=++L.rev;L.save();}
  }else if(q.act==='chatdel'){
    if(!x)return {err:'gone'};if(!u.admin&&(x.uid!==u.id||q.back&&x.x&&x.x!==u.id))return {err:'admin'};
    if(!x.x!==!!q.back){if(q.back)delete x.x;else x.x=u.id;x.r=++L.rev;L.save();}
  }else if(q.act==='chatre'){
    if(!x||x.x)return {err:'gone'};
    var e=String(q.e||''),had=(x.re||{})[u.id];
    if(e&&['👍','❤️','😂','😮','😢','🙏','🤣','😁','😍','🥰','🤔','👏','🎉','🔥','💯','👌','👎','😡'].indexOf(e)<0)return {err:'act'};
    if((had?had.e:'')!==e){x.re=x.re||{};if(e)x.re[u.id]={e:e,n:u.name,t:Date.now()};else delete x.re[u.id];if(!Object.keys(x.re).length)delete x.re;x.r=++L.rev;L.save();}
  }else if(q.act==='chatpin'){
    if(!x||x.x)return {err:'gone'};
    if(!!x.pin!==!!q.p){if(q.p)x.pin=Date.now();else delete x.pin;x.r=++L.rev;L.save();}
  }else if(q.act!=='chat')return {err:'act'};
  var since=+(q.since||[0])[0]||0,see=function(c){return !PRIV(c.h)||!!q.pm&&mine(c.h);},live=L.items.filter(function(c){return !c.x&&see(c);}),out,res={ok:true,rev:[L.rev,0]},say=function(c){var y={id:c.id,t:c.t,by:c.by,uid:c.uid,ts:c.ts};if(c.q)y.q=c.q;if(c.pin)y.pin=1;if(c.ed)y.ed=1;if(c.h)y.h=c.h;if(c.re)y.re=Object.keys(c.re).sort(function(a,b){return c.re[a].t-c.re[b].t;}).map(function(k){return [c.re[k].e,k,c.re[k].n];});return y;};
  if(q.pm){   // the private chats of the one asking, and who can be written to
    var nm=function(i){var y=A.users.filter(function(z){return z.id===i;})[0];return [i,y&&y.name||'?'];},seen={};
    res.me=u.id;res.people=A.users.filter(function(y){return y.id!==u.id&&!y.blocked&&y.name&&(y.hash||(y.tok||[]).length);}).map(function(y){return [y.id,y.name];});
    res.rooms=Object.keys(G).filter(mine).map(function(h){return {h:h,n:G[h].n,m:G[h].m.map(nm)};});
    live.forEach(function(c){if(/^dm:/.test(c.h||'')&&!seen[c.h]){seen[c.h]=1;res.rooms.push({h:c.h,m:c.h.split(':').slice(1).map(nm)});}});
  }
  if(q.before){out=live.filter(function(c){return c.ts<+q.before;});res.more=out.length>100;res.coms=out.slice(-100).map(say);res.older=1;res.rev=q.since||[0,0];return res;}
  res.pins=live.filter(function(c){return c.pin;}).sort(function(a,b){return b.pin-a.pin;}).slice(0,20).map(say);
  if(!since){res.more=live.length>100;res.coms=live.slice(-100).map(say);return res;}
  res.coms=L.items.filter(function(c){return c.r>since&&see(c);}).map(function(c){return c.x?{id:c.id,x:1}:say(c);});return res;
}
/* The one exception to the wall between the two trees: relatives from the main tree whom the maker of the second one has named there (by their card).
   The second tree is told when they are online, which card is theirs, and what they themselves change on the maker's side of the tree. Nothing else. */
function shownIds(all){try{return all.getProperty(BR+'CODE')?JSON.parse(all.getProperty(BR+'SHOW')||'[]'):[];}catch(e){return [];}}
function shown(all,u){return !!u.me&&!u.blocked&&u.id!==all.getProperty(BR+'OWNER')&&shownIds(all).indexOf(u.me)>=0;}
/* their changes go across the same way as the maker's own, seen from the maker's card, with a mark of their own of what was carried */
function shareAs(all,was,st,u,A,made,undone,mainH){
  var o=A.users.filter(function(x){return x.id===all.getProperty(BR+'OWNER');})[0];if(!o||!o.me)return;
  var keep=st.sent;st.sent=(st.sentBy||{})[u.id];
  try{share(all,was,st,{id:u.id,name:u.name,me:o.me,also:u.me,quiet:1},made,undone,mainH);}catch(e){if(st.sent)st.sent.again=1;}
  if(st.sent)(st.sentBy||(st.sentBy={}))[u.id]=st.sent;
  if(keep)st.sent=keep;else delete st.sent;
}
function run(q,all,as){
  var props=space(all,SP),code=props.getProperty('CODE');
    var file=DriveApp.getFileById(props.getProperty('TREE'));
    var raw=file.getBlob().getDataAsString('UTF-8'),st=readTree(raw),rev0=st.rev;
    var A=accounts(props);
    var renamed=!CP.test(SP)&&st.tree&&st.tree.title!==NAME;if(renamed)st.tree.title=NAME;
    if(q.act==='people'||q.act==='login'||q.act==='signup')return enter(q,props,A,st);
    var changed=false,hist=null,hf=null,histDirty=false,made=[],undone=[],mid=null,alone=false;
    var H=function(){if(!hist){hf=DriveApp.getFileById(props.getProperty('HIST'));hist=JSON.parse(hf.getBlob().getDataAsString('UTF-8'));}return hist;};
    var save=function(){if(CP.test(SP)&&changed&&st.tree&&st.tree.title!==props.getProperty('LABEL'))props.setProperty('LABEL',st.tree.title||'');
      if(SP===BR&&changed&&q.act!=='slim'){var was=readTree(raw).tree;if(was&&st.tree)mirror(all,was,st.tree,u);}
      if(!SP&&!q.act&&!q.init&&st.tree&&(changed||!st.sent||q.share)&&owner(all,u)){var hh=H();if(q.share&&st.sent)st.sent.again=1;try{share(all,mid||readTree(raw).tree,st,u,made,undone,hh);changed=true;if(made.length)histDirty=true;}catch(e){if(st.sent)st.sent.again=1;all.setProperty(BR+'SENT',JSON.stringify({at:Date.now(),why:'err',msg:String(e&&e.message||e).slice(0,200)}));}}   // the main tree is saved in any case, and next time the rest is caught up with
      else if(!SP&&!q.act&&!q.init&&st.tree&&shown(all,u)&&(changed||!(st.sentBy||{})[u.id])){var hs=H();shareAs(all,mid||readTree(raw).tree,st,u,A,made,undone,hs);changed=true;if(made.length)histDirty=true;}
      if(changed)writeTree(file,st);if(hist&&histDirty)hf.setContent(JSON.stringify(slim(hist.slice(-3000))));};
    if(q.init){   // the very first upload: only into an empty store, and only with the invitation code
      if(!st.tree&&q.init.people&&q.init.families){st.tree=q.init;if(!CP.test(SP))st.tree.title=NAME;st.rev=1;st.layRev=1;st.born=Date.now();st.meta={p:{},l:{}};changed=true;save();}
      return {ok:true,rev:st.rev,layRev:st.layRev,empty:!st.tree};
    }
    var th=q.token?sha(String(q.token)):'',u=as||A.users.filter(function(x){return th&&(x.tok||[]).indexOf(th)>=0;})[0];
    if(!u)return {err:'auth'};
    if(u.blocked)return {err:'blocked'};
    if(q.act==='passwd'){var tp=tries(u.id);if(tp.blocked)return {err:'wait'};if(stretch(secret(props,'PEPPER',32),u.salt,String(q.old||''))!==u.hash){tp.fail();return {err:'pass'};}
      if(String(q.pass||'').length<6)return {err:'short'};tp.ok();u.salt=uuid();u.hash=stretch(secret(props,'PEPPER',32),u.salt,String(q.pass));u.tok=[th];A.save();return {ok:true};}
    if(/^lib/.test(q.act||''))return lib(q,all,props,u,st);
    if(/^com/.test(q.act||''))return comment(q,all,props,u,st);
    if(/^chat/.test(q.act||''))return chat(q,props,u,st);
    if(q.act==='cpnew')return copyNew(q,all,props,u,A);
    if(q.act==='cpopen'){var cm=copyMap(all)[String(q.id||'')];return !cm?{err:'gone'}:cm[1]!==SP+u.id?{err:'admin'}:copyIn(all,String(q.id),u);}
    if(q.act==='cpdel')return CP.test(SP)?copyDel(all,SP.slice(2,-1),(copyMap(all)[SP.slice(2,-1)]||[])[1]===(props.getProperty('SRC')||'')+u.id?(props.getProperty('SRC')||'')+u.id:'-'):copyDel(all,String(q.id||''),SP+u.id);
    if(q.act==='logout'){u.tok=u.tok.filter(function(t){return t!==th;});A.save();return {ok:true};}
    var res={ok:true,sv:222},meta=st.tree?metaOf(st,H):null;
    if(meta&&!st.metaSaved){st.metaSaved=1;changed=true;}
    if(renamed){st.rev++;changed=true;}
    if(q.act==='slim'){   // the administrator's app sends the same photos made smaller: no history line, nobody's name changes
      if(!u.admin)return {err:'admin'};
      var small=0,img=/^data:image\/(webp|jpeg|png);base64,/;
      if(st.tree)(q.photos||[]).slice(0,20).forEach(function(o){
        var sp=st.tree.people.filter(function(y){return y.id===o.id;})[0],now=sp&&sp.photo;
        if(!now||!o.was||now.length!==o.was[0]||now.slice(-60)!==o.was[1])return;   // changed in the meantime: left alone
        var src=sp.photoSrc||'',ns=src?String(o.photoSrc||''):'',np=String(o.photo||'');
        if(!img.test(np)||(src&&!img.test(ns))||np.length+ns.length>=now.length+src.length)return;
        if(!small)backup(props,file);
        sp.photo=np;if(src)sp.photoSrc=ns;
        if(sp.photoEd)sp.photoEd.s=1;small++;});
      if(small){st.rev++;changed=true;save();}
      return {ok:true,slimmed:small,rev:st.rev};
    }
    if(q.act==='pics'){   // the pictures of these people, as many as one answer carries well
      var want=(q.ids||[]).slice(0,400).map(String),load=0;res.rev=st.rev;res.pics=[];
      if(st.tree)st.tree.people.forEach(function(p){if(want.indexOf(p.id)<0||load>5e6)return;['photo','photoSrc'].forEach(function(k){if(p[k]){res.pics.push(p[k]);load+=p[k].length;}});});
      save();return res;
    }
    if(q.act==='thank'){   // a quiet thank-you under somebody's change; only its author is told
      var told={};
      (q.ids||[]).slice(0,40).map(String).forEach(function(id){
        var e=H().filter(function(x){return x.id===id;})[0];if(!e||e.b||e.undone||!e.uid||e.uid===u.id)return;
        var au=A.users.filter(function(x){return x.id===e.uid&&!x.blocked;})[0];if(!au)return;
        if(!e.th)e.th={};if(e.th[u.id])return;e.th[u.id]=u.name;histDirty=true;
        if(!told[au.id]){told[au.id]=1;au.thx=(au.thx||[]).slice(-19).concat({from:u.name,pid:e.pid,name:e.name,ts:Date.now()});}
      });
      if(histDirty)A.save();
      save();res.log=H().slice(-300).reverse().map(line);res.you=you(u);return res;
    }
    if(q.act==='thxok'){u.thx=(u.thx||[]).filter(function(t){return t.ts>+q.ts;});A.save();return res;}
    if(q.act==='log'){
      if(q.hello){res.since=u.read||u.created||Date.now();u.read=Date.now();A.save();}
      res.log=H().slice(-300).reverse().map(line);res.you=you(u);save();return res;
    }
    if(q.act==='logdel'){   // the administrator takes lines out of the log; the tree itself stays as it is
      if(!u.admin)return {err:'admin'};
      var bye=(q.ids||[]).slice(0,3000).map(String),tw=[];
      hist=H().filter(function(e){if(bye.indexOf(e.id)<0)return true;tw=tw.concat(e.z||[]);return false;});
      if(tw.length&&!SP&&owner(all,u)){   // and his own lines from the second tree with them
        var zh=DriveApp.getFileById(all.getProperty(BR+'HIST')),zl=JSON.parse(zh.getBlob().getDataAsString('UTF-8'));zh.setContent(JSON.stringify(zl.filter(function(e){return tw.indexOf(e.id)<0;})));}
      st.by={};hist.forEach(function(e){if(!e.undone)st.by[e.uid||e.who]=e.ts;});changed=histDirty=true;save();
      res.log=hist.slice(-300).reverse().map(line);res.you=you(u);return res;
    }
    if(q.claim){var t=tries('admin:'+u.id);if(t.blocked)return {err:'wait'};if(String(q.claim).trim()===props.getProperty('ADMIN')){u.admin=true;A.save();t.ok();res.claimed_admin=true;}else{t.fail();res.claimed_admin=false;}}

    if(q.act==='members'||q.act==='block'||q.act==='reset'||q.act==='revert'||q.act==='newcode'||q.act==='backups'||q.act==='copy'||q.act==='restore'){
      if(!u.admin)return {err:'admin'};
      var x=A.users.filter(function(y){return y.id===q.uid;})[0];
      if(q.act==='block'&&x&&x.id!==u.id){x.blocked=!!q.on;x.tok=[];A.save();}
      if(q.act==='reset'&&x&&x.id!==u.id){x.hash='';x.tok=[];A.save();}
      if(q.act==='newcode'){code=uuid().slice(0,20);props.setProperty('CODE',code);res.invite=code;res.look=uuid().slice(0,10);props.setProperty('LOOK',res.look);if(!SP&&oneOf(all).code)all.setProperty('ONE','{}');
        if(CP.test(SP)){var nm=copyMap(all);nm[SP.slice(2,-1)][0]=code;all.setProperty('COPIES',JSON.stringify(nm));}}
      if(q.act==='revert'&&x&&st.tree){
        backup(props,file,'перед отменой');
        var n=0,h=H();
        for(var i=h.length-1;i>=0;i--){var e=h[i];if(e.uid!==x.id||e.undone)continue;
          var inv=takeBack(meta,e);
          SYNCORE.apply(st.tree,inv);stamp(meta,inv,null);e.undone=true;n++;}
        if(n){st.rev++;st.layRev=st.rev;changed=true;histDirty=true;}res.reverted=n;
      }
      if(q.act==='restore'&&st.tree){
        var src=copies(props).filter(function(f){return f.getName()===q.copy;})[0];
        if(src){var old=readTree(src.getBlob().getDataAsString('UTF-8'));
          if(old.tree){backup(props,file,'перед восстановлением');st.tree=old.tree;st.meta=meta=old.meta||{p:{},l:{}};st.born=old.born||st.born;st.rev++;st.layRev=st.rev;changed=true;
            H().push({id:uuid().slice(0,8),pid:'__title',ts:Date.now(),who:u.name,uid:u.id,name:src.getName().replace('.drevo',''),what:['restore'],inv:[],fields:false});histDirty=true;res.restored=1;
            if(!SP&&/ своя\.drevo$/.test(q.copy)&&all.getProperty(BR+'CODE')&&twin(space(all,BR),q.copy,u)){st.sent=old.sent;st.alias=old.alias||st.alias;res.restored=2;}}}
      }
      if(q.act==='copy'&&st.tree){var tm=new Date();if(changed)writeTree(file,st);backup(props,file,'своя',tm);res.copied=1;   // the second tree's administrator is told of his own tree only
        if(!SP&&all.getProperty(BR+'CODE')){var zp=space(all,BR);backup(zp,DriveApp.getFileById(zp.getProperty('TREE')),'своя',tm);res.copied=2;}}
      if(q.act==='backups'||q.act==='copy')res.copies=copies(props).map(function(f){return f.getName();});
      if(q.act==='members'||q.act==='block'||q.act==='reset'||q.act==='revert'){var hh=H();res.members=A.users.map(function(y){return {uid:y.id,name:y.name,me:y.me,admin:!!y.admin,blocked:!!y.blocked,open:!y.hash,seen:y.seen||0,changes:hh.filter(function(e){return e.uid===y.id&&!e.undone;}).length};});}
    }else if(st.tree){
      var ops=(q.ops||[]).slice(0,3000),undoing=false;
      if(!CP.test(SP))ops=ops.filter(function(o){return o.t!=='title';});
      if(!SP&&q.tid&&q.tid!==st.tree.id){   // this device still has the former second tree: its names for people and families are put into those of this one
        var ap=(st.alias||{}).p||{},af=(st.alias||{}).f||{};q.rev=-1;
        ops=ops.filter(function(o){return o.t!=='lay';});ops.forEach(function(o){if(o.id&&ap[o.id])o.id=ap[o.id];if(typeof o.p==='string'&&ap[o.p])o.p=ap[o.p];if(o.f&&af[o.f])o.f=af[o.f];});}
      if(q.undo){var un=[].concat(q.undo).map(String),held=claims(A);H().filter(function(e){return un.indexOf(e.id)>=0&&!e.undone&&(u.admin||e.uid===u.id||!(e.inv||[]).some(function(o){return o.t==='p'&&CONTACT.test(o.k)&&o.id!==u.me;}))&&!(e.what||[]).some(function(w){return w==='restore';});}).reverse().forEach(function(en){   // newest first
        if(!u.admin&&en.inv.some(function(o){return o.t==='pdel'&&held[o.id]&&held[o.id].uid!==u.id;})||en.uid!==u.id&&outside(u,st,en.inv,meta).indexOf(true)>=0){res.denied=(res.denied||0)+1;return;}   // the card is somebody's own by now
        if(!undoing){backup(props,file);st.rev++;st.layRev=st.rev;}
        var ei=takeBack(meta,en);SYNCORE.apply(st.tree,ei);stamp(meta,ei,null);en.undone=true;changed=true;histDirty=true;undoing=true;undone.push(en);});if(undoing)mid=SYNCORE.copy(st.tree);}
      if(ops.length){
        var own=ownContacts(u,ops,H),ok=permit(u,A,st,newOnly(st.tree,own.ops,meta,u),meta);if(ok.denied||own.denied)res.denied=(res.denied||0)+ok.denied+own.denied;ops=ok.ops;
        if(ops.length){
          backup(props,file);
          made=record(H(),st.tree,ops,u,meta);histDirty=true;
          stamp(meta,ops,u);
          SYNCORE.apply(st.tree,ops);st.rev++;changed=true;
          alone=!undoing&&ops.every(function(o){if(o.t!=='p')return o.t!=='title'||st.tree.title===o.v;var y=st.tree.people.filter(function(z){return z.id===o.id;})[0];return !!y&&JSON.stringify(y[o.k]===undefined?null:y[o.k])===JSON.stringify(o.gone||o.v===undefined?null:o.v);});
          if(ops.some(function(o){return o.t==='lay';})){st.layRev=st.rev;st.tree.arranged=true;delete st.relay;}
        }
      }
    }
    if(hist&&histDirty){st.by={};hist.forEach(function(e){if(!e.undone)st.by[e.uid||e.who]=e.ts;});changed=true;}   // when each person last changed something
    if(q.pv&&typeof q.pv==='object'&&+q.pv.t>0&&!(u.pv&&u.pv.t>=+q.pv.t)){var pl=function(a){return (Array.isArray(a)?a:[]).filter(function(i){return typeof i==='string'&&/^[\w-]{1,40}$/.test(i);}).slice(-80);};u.pv={all:q.pv.all?1:undefined,open:pl(q.pv.open),shut:pl(q.pv.shut),keep:pl(q.pv.keep),t:+q.pv.t};A.save();}
    if(u.pv&&'pvt' in q&&u.pv.t>+q.pvt)res.pv=u.pv;
    if(!u.seen||Date.now()-u.seen>600000){u.seen=Date.now();A.save();}
    save();
    if(u.thx&&u.thx.length)res.thx=u.thx;
    res.rev=st.rev;res.layRev=st.layRev;res.empty=!st.tree;res.you=you(u);res.claims=claims(A);
    res.folk=A.users.filter(function(x){return !x.blocked&&x.name&&(x.hash||(x.tok||[]).length);}).map(function(x){return [x.id,x.name,x.me||''];});res.by=st.by||{};
    if(st.relay)res.relay=1;
    res.lib=[+props.getProperty('LIBREV')||0,!SP&&all.getProperty(BR+'CODE')?+all.getProperty(BR+'LIBREV')||0:0];
    res.com=[+props.getProperty('COMREV')||0,!SP&&all.getProperty(BR+'CODE')?+all.getProperty(BR+'COMREV')||0:0];
    res.chat=[+props.getProperty('CHATREV')||0,0];
    res.people=presence({uid:u.id,client:q.client,name:u.name,me:u.me,sel:q.sel,bye:q.bye});
    res.look=secret(props,'LOOK',10);   // the address of this tree
    res.invite=code;   // everyone may pass the link on to relatives
    if(!SP&&oneOf(all).code)res.was=[oneOf(all).code];
    if(CP.test(SP)){res.cp=SP.slice(2,-1);res.own=(copyMap(all)[res.cp]||[])[1]===(props.getProperty('SRC')||'')+u.id?1:0;}
    res.mycp=myCopies(all,SP,u);
    if(SP===BR&&shownIds(all).length){   // the named relatives from the main tree
      var guests=accounts(space(all,'')).users.filter(function(x){return shown(all,x)&&x.id!==u.id;}),here={},gid={};
      if(st.tree)st.tree.people.forEach(function(x){here[x.id]=1;});
      guests.forEach(function(x){gid[x.id]=x.name;if(here[x.me]&&!res.claims[x.me])res.claims[x.me]={uid:x.id,name:x.name};});
      if(guests.length)presence({peek:1,key:''}).forEach(function(v){if(gid[v.u])res.people.push({c:'a-'+v.c,u:v.u,name:v.name,me:here[v.me]?v.me:'',sel:here[v.sel]?v.sel:''});});
    }
    if(!SP&&all.getProperty(BR+'CODE')){   // the main tree also shows who is in the second one
      var al=(st.alias||{}).p||{},to=function(i){return al[i]||i||'';},zc=claims(accounts(space(all,BR)));
      res.branch={label:all.getProperty(BR+'LABEL')||''};if(u.admin){res.branch.invite=all.getProperty(BR+'CODE');res.branch.look=secret(space(all,BR),'LOOK',10);}
      if(owner(all,u)){res.branch.mine=1;res.branch.show=shownIds(all);res.branch.sent=JSON.parse(all.getProperty(BR+'SENT')||'null');}
      Object.keys(zc).forEach(function(i){if(!res.claims[to(i)])res.claims[to(i)]={uid:zc[i].uid,name:zc[i].name,b:1};});
      presence({peek:1,key:BR}).forEach(function(v){res.people.push({c:'b-'+v.c,u:v.u,name:v.name,me:to(v.me),sel:to(v.sel),b:1});});
    }
    if(st.tree&&(q.rev!==st.rev||res.denied)){res.meta=st.meta;res.born=st.born;
      if(!(q.lean&&alone&&q.rev===rev0&&!res.denied)){if(q.lean){res.tree=thin(st.tree);res.thin=1;}else res.tree=st.tree;}}   // his own changes only: his device knows the tree already
    if(q.history)res.history=H().slice(-100).reverse().map(line);
    return res;
}
/* Earlier versions of photos are the heavy part of the history. The newest ones stay, so a changed photo can be taken back;
   beyond about 4 MB the oldest are dropped, or one day the file would be too big for Drive to save. The tree itself is not touched. */
function slim(h){
  var left=4e6,big=function(v){return typeof v==='string'&&v.length>2000;};
  for(var i=h.length-1;i>=0;i--){
    var e=h[i];if(!e.inv)continue;
    var size=0;e.inv.forEach(function(o){if(o.t==='p'&&/^photo/.test(o.k)&&big(o.v))size+=o.v.length;if(o.t==='padd'&&o.p)['photo','photoSrc'].forEach(function(k){if(big(o.p[k]))size+=o.p[k].length;});});
    if(!size)continue;
    left-=size;if(left>=0)continue;
    e.inv=e.inv.filter(function(o){return !(o.t==='p'&&/^photo/.test(o.k));});
    e.inv.forEach(function(o){if(o.t==='padd'&&o.p){var p=SYNCORE.copy(o.p);delete p.photo;delete p.photoSrc;delete p.photoEd;o.p=p;}});
  }
  return h;
}
/* a history line as the app shows it: d = [field, before, after], links = [added?, family, side, person] */
function brief(k,v){return v===null||v===undefined||v===''?'':/^photo/.test(k)?1:typeof v==='object'?1:String(v).slice(0,300);}
function line(e){
  var d=[],links=[],to=e.to||{};
  (e.inv||[]).forEach(function(o){
    if(o.t==='p'&&!QUIET[o.k]&&o.k!=='photoSrc'&&o.k!=='photoEd')d.push([o.k,brief(o.k,o.gone?null:o.v)].concat(o.k in to?[to[o.k]]:[]));
    else if(o.t==='title')d.push(['title',brief('title',o.v)].concat('title' in to?[to.title]:[]));
    else if((o.t==='f-'||o.t==='f+')&&e.what.indexOf('-')<0)links.push([o.t==='f-'?1:0,o.f,o.side,o.p]);});
  return {id:e.id,b:e.b,pid:e.pid,ts:e.ts,who:e.who,uid:e.uid||'',name:e.name,what:e.what,d:d,links:links,undone:!!e.undone,th:Object.keys(e.th||{}).map(function(k){return [k,e.th[k]];})};
}
/* one line of history per person per burst of typing; keeps what is needed to take it back */
function record(H,T,ops,u,meta,b){
  var who=u.name;
  var groups={},order=[];
  var person=function(id){return T.people.filter(function(p){return p.id===id;})[0];};
  var added={};ops.forEach(function(o){if(o.t==='padd'&&o.p)added[o.p.id]=o.p;});
  var g=function(id){if(!groups[id]){var p=person(id)||added[id]||{};groups[id]={pid:id,name:[p.last,p.first,p.middle].filter(Boolean).join(' '),what:[],inv:[],fields:true};order.push(id);}return groups[id];};
  var became=function(x,k,v){(x.to||(x.to={}))[k]=brief(k,v);};
  var say=function(x,w){if(x.what.indexOf(w)<0)x.what.push(w);};
  var first=Object.keys(added).filter(function(id){return !person(id);})[0];   // the links that come with a new person belong to their line
  var gone=(ops.filter(function(o){return o.t==='pdel'&&person(o.id);})[0]||{}).id;   // and the links that go with a removed one, to theirs
  var off={};ops.forEach(function(o){if(o.t==='f-')off[o.f]=(off[o.f]||0)+1;});
  ops.forEach(function(o){
    var x,p;
    if(o.t==='p'){p=person(o.id);if(!p)return;x=g(o.id);say(x,o.k);became(x,o.k,o.gone?null:o.v);x.inv.push({t:'p',id:o.id,k:o.k,v:p[o.k]===undefined?null:p[o.k],gone:p[o.k]===undefined,m:(meta.p[o.id]||{})[o.k]||null});}
    else if(o.t==='padd'){if(person(o.p.id))return;x=g(o.p.id);x.fields=false;say(x,'+');x.inv.unshift({t:'pdel',id:o.p.id});}
    else if(o.t==='pdel'){p=person(o.id);if(!p)return;x=g(o.id);x.fields=false;say(x,'-');x.inv.push({t:'padd',p:p});
      T.families.forEach(function(f){if(f.parents.indexOf(o.id)>=0||f.children.indexOf(o.id)>=0)['parents','children'].forEach(function(s){f[s].forEach(function(m){x.inv.push({t:'f+',f:f.id,side:s,p:m});});});});}
    else if(o.t==='f+'||o.t==='f-'){x=g(first||gone||o.p);x.fields=false;say(x,'link');
      var f=T.families.filter(function(y){return y.id===o.f;})[0],has=!!f&&f[o.side].indexOf(o.p)>=0;
      if(o.t==='f+'&&!has)x.inv.push({t:'f-',f:o.f,side:o.side,p:o.p});if(o.t==='f-'&&has){x.inv.push({t:'f+',f:o.f,side:o.side,p:o.p});
        if(f.parents.length+f.children.length-(off[o.f]||0)<2)['parents','children'].forEach(function(s){f[s].forEach(function(m){if(!x.inv.some(function(v){return v.t==='f+'&&v.f===o.f&&v.side===s&&v.p===m;}))x.inv.push({t:'f+',f:o.f,side:s,p:m});});});}}
    else if(o.t==='title'){x=g('__title');say(x,'title');became(x,'title',o.v);x.inv.push({t:'title',v:T.title});}
    else if(o.t==='geo'){x=g('__geo');x.name=o.k;say(x,'geo');x.inv.push({t:'geo',k:o.k,v:(T.geo||{})[o.k]===undefined?null:T.geo[o.k]});}
  });
  var now=Date.now(),lines=[];
  order.forEach(function(id){var x=groups[id],last=null,i;
    for(i=H.length-1;i>=0&&i>H.length-8;i--)if(H[i].pid===id){last=H[i];break;}
    if(last&&x.fields&&last.fields&&!last.undone&&last.uid===u.id&&!last.b===!b&&now-last.ts<300000){
      x.inv.forEach(function(v){if(!last.inv.some(function(u){return u.t===v.t&&u.k===v.k;}))last.inv.push(v);});
      x.what.forEach(function(w){say(last,w);});for(var k in x.to||{})(last.to||(last.to={}))[k]=x.to[k];last.ts=now;last.name=x.name||last.name;lines.push(last);return;}
    x.id=Utilities.getUuid().slice(0,8);x.ts=now;x.who=who;x.uid=u.id;if(b)x.b=1;
    H.push(x);lines.push(x);});
  return lines;
}
/* a copy of the tree from before the first change of each day and before anything drastic: only the newest of these is kept. Besides it the three newest made by hand */
function backup(props,file,why,when){
  when=when||new Date();var day=when.toISOString().slice(0,10);if(!why&&props.getProperty('DAY')===day)return;
  var d=DriveApp.getFolderById(props.getProperty('FOLDER'));
  file.makeCopy('копия '+(why?day+' '+when.toISOString().slice(11,19).replace(/:/g,'-')+' '+why:day)+'.drevo',d);
  if(!why)props.setProperty('DAY',day);
  var n={};copies(props).forEach(function(f){var nm=f.getName(),k=/ своя\.drevo$/.test(nm)?'own':/^копия \d{4}-\d\d-\d\d\.drevo$/.test(nm)?'day':'safe';n[k]=(n[k]||0)+1;if(n[k]>(k==='own'?3:1))f.setTrashed(true);});   // the Drive keeps them in the bin for 30 days
}
/* the second tree goes back to the copy made in the same moment */
function twin(p,name,u){
  var src=copies(p).filter(function(f){return f.getName()===name;})[0];if(!src)return false;
  var old=readTree(src.getBlob().getDataAsString('UTF-8')),file=DriveApp.getFileById(p.getProperty('TREE')),st=readTree(file.getBlob().getDataAsString('UTF-8'));if(!old.tree)return false;
  backup(p,file,'перед восстановлением');
  st.tree=old.tree;st.meta=old.meta||{p:{},l:{}};st.born=old.born||st.born;st.rev++;st.layRev=st.rev;writeTree(file,st);
  var hf=DriveApp.getFileById(p.getProperty('HIST')),H=JSON.parse(hf.getBlob().getDataAsString('UTF-8'));
  H.push({id:uuid().slice(0,8),pid:'__title',ts:Date.now(),who:u.name,uid:u.id,name:name.replace('.drevo',''),what:['restore'],inv:[],fields:false});hf.setContent(JSON.stringify(slim(H.slice(-3000))));
  return true;
}
/* wishes about the app. They lie in a file of their own beside the main tree and are never part of any answer about a tree */
function wish(q,all,u){
  if(u.blocked)return {err:'blocked'};
  var id=all.getProperty('WISH'),f=id?DriveApp.getFileById(id):null,L=f?JSON.parse(f.getBlob().getDataAsString('UTF-8')):[],me=SP+u.id,dirty=false;
  var keep=function(){var s=JSON.stringify(L);if(f)f.setContent(s);else{f=DriveApp.getFolderById(all.getProperty('FOLDER')).createFile('wishes.json',s);all.setProperty('WISH',f.getId());}};
  if(q.act==='wishall'||q.act==='wishset'){
    if(!u.admin||SP)return {err:'admin'};
    if(q.act==='wishset'){
      var w=L.filter(function(x){return x.id===q.id;})[0];if(!w)return {err:'gone'};
      if(q.del){(w.f||[]).forEach(function(i){try{DriveApp.getFileById(i).setTrashed(true);}catch(e){}});L=L.filter(function(x){return x!==w;});}
      else{if('done' in q)w.done=q.done?Date.now():0;if('re' in q){w.re=String(q.re||'').trim().slice(0,2000);w.reAt=w.re?Date.now():0;}w.seen=1;}
      dirty=true;
    }
    var out=L.map(function(x){return {id:x.id,at:x.at,name:x.name,t:x.t,v:x.v,on:x.on,tree:x.u.indexOf(BR)===0?(all.getProperty(BR+'LABEL')||''):CP.test(x.u)?'Своя копия':'',done:x.done||0,re:x.re||'',pics:(x.f||[]).length,fresh:!x.seen};}).reverse();
    if(q.read)L.forEach(function(x){if(!x.seen){x.seen=1;dirty=true;}});
    if(dirty)keep();
    return {ok:true,wishes:out};
  }
  if(q.act==='wishpic'){
    var y=L.filter(function(x){return x.id===q.id&&(u.admin&&!SP||x.u===me);})[0],pf=y&&(y.f||[])[+q.i||0];if(!pf)return {err:'gone'};
    return {ok:true,data:'data:image/jpeg;base64,'+Utilities.base64Encode(DriveApp.getFileById(pf).getBlob().getBytes())};
  }
  if(q.act==='wish'){
    var t=String(q.t||'').trim().slice(0,2000),n=String(q.n||'').slice(0,40);
    var pics=(Array.isArray(q.pics)?q.pics:[]).filter(function(d){return typeof d==='string'&&d.length<3e6&&/^data:image\/jpeg;base64,[\w+\/=]+$/.test(d);}).slice(0,3);
    if((t||pics.length)&&!L.some(function(x){return x.u===me&&x.n===n;})){   // the same one sent twice counts once
      if(L.filter(function(x){return x.u===me&&Date.now()-x.at<864e5;}).length>=30)return {err:'wait'};
      var wid=uuid().slice(0,12),dir=pics.length?DriveApp.getFolderById(all.getProperty('FOLDER')):null,fs=pics.map(function(d,i){return dir.createFile(Utilities.newBlob(Utilities.base64Decode(d.slice(23)),'image/jpeg','пожелание-'+wid+'-'+(i+1)+'.jpg')).getId();});
      L.push({id:wid,f:fs,n:n,u:me,name:String(u.name||'').slice(0,80),at:Date.now(),t:t,v:+q.v||0,on:String(q.on||'').slice(0,60)});L=L.slice(-2000);keep();
    }
  }
  return {ok:true,mine:L.filter(function(x){return x.u===me;}).slice(-50).reverse().map(function(x){return {n:x.n,at:x.at,t:x.t,done:x.done||0,re:x.re||'',pics:(x.f||[]).length};})};
}
/* Who is looking at the example tree. Open to anybody who has the script's address, with no code and no password: nothing of the family passes here.
   A name is told only to somebody signed in, and never across the wall between the two trees. Kept off the tree's lock, so that guests can't hold up saving. */
function room(q,all,second){
  var c=CacheService.getScriptCache(),now=Date.now(),id=String(q.client||''),ok=/^[\w-]{1,40}$/;
  if(!ok.test(id))return {err:'act'};
  var th=q.token?sha(String(q.token)):'',hit=th?c.get('roomt:'+th):null,me=null;
  if(hit)me=JSON.parse(hit);
  else{
    var min='roomn:'+Math.floor(now/60000),n=+c.get(min)||0;if(n>600)return {err:'wait'};c.put(min,String(n+1),120);
    if(th){
      var rc=copyAt(copyMap(all),q);
      (rc?[copyPre(rc)]:[''].concat(second?[BR]:[])).some(function(p){
        var u=accounts(space(all,p)).users.filter(function(x){return !x.blocked&&(x.tok||[]).indexOf(th)>=0;})[0];
        if(u)me={u:u.id,name:u.name,sp:p,shown:!p&&shown(all,u)?1:0};return !!u;});
      if(me)c.put('roomt:'+th,JSON.stringify(me),600);
    }
  }
  var gname=me?'':String(q.name||'').replace(/[<>"&\u0000-\u001f]/g,'').replace(/\s+/g,' ').trim().slice(0,30);
  var lock=LockService.getUserLock(),L={};if(!lock.tryLock(3000))return {err:'wait'};
  try{
    try{L=JSON.parse(c.get('room')||'{}');}catch(e){}
    if(gname&&!q.bye)guestIn(all,c,gname);
    L[id]={t:now,sel:ok.test(q.sel||'')?q.sel:'',u:me?me.u:'',name:me?me.name:gname,sp:me?me.sp:'',shown:me?me.shown:0};
    Object.keys(L).forEach(function(k){if(now-L[k].t>30000||(q.bye&&k===id))delete L[k];});
    Object.keys(L).sort(function(a,b){return (!!L[b].u-!!L[a].u)||L[b].t-L[a].t;}).slice(40).forEach(function(k){delete L[k];});
    c.put('room',JSON.stringify(L),120);
  }finally{lock.releaseLock();}
  return {ok:true,people:Object.keys(L).filter(function(k){return k!==id;}).map(function(k){
    var v=L[k],see=!!me&&!!v.u&&(!me.sp||v.sp===me.sp||!!v.shown);
    return {c:k,u:see?v.u:'',name:v.u?(see?String(v.name).slice(0,60):'Родственник'):v.name||'Гость',g:v.u?0:1,me:'',sel:v.sel};}),
    log:q.log?guests(all):undefined};
}
function guests(all){try{return JSON.parse(all.getProperty('GUESTS')||'[]').slice().reverse();}catch(e){return [];}}
/* The address of a tree is also its invitation (Matvey's decision): a relative finds themselves and signs in as with any invitation. A guest looks at what is
   left once everything about the living but their names is taken out. An unknown address says nothing about which trees there are. */
function lookAt(all,id){
  if(!/^[a-z0-9]{8,20}$/.test(id))return null;
  if(oneOf(all).look===id)return '';
  var a=[''].concat(all.getProperty(BR+'CODE')?[BR]:[],Object.keys(copyMap(all)).map(copyPre)).filter(function(p){return space(all,p).getProperty('LOOK')===id;});
  return a.length?a[0]:null;
}
function look(q,all){
  var c=CacheService.getScriptCache(),min='lookn:'+Math.floor(Date.now()/60000),n=+c.get(min)||0;if(n>120)return {err:'wait'};c.put(min,String(n+1),120);
  var pre=lookAt(all,String(q.look||''));if(pre===null)return {err:'code'};
  var toks=(q.toks||[]).slice(0,8).map(function(t){return sha(String(t));}),same=-1;   // this device is signed in here already
  if(toks.length)accounts(space(all,pre)).users.forEach(function(u){if(!u.blocked)toks.forEach(function(t,i){if((u.tok||[]).indexOf(t)>=0)same=i;});});
  if(same>=0)return {ok:true,same:same};
  var T=readTree(DriveApp.getFileById(space(all,pre).getProperty('TREE')).getBlob().getDataAsString('UTF-8')).tree;
  return T?{ok:true,tree:forGuests(T,q.look)}:{err:'empty'};
}
var DEADKEYS=['last','first','middle','nick','sex','gen','ghostOf','birth','death','bplace','dplace','grave','live','job','edu','serve','nat','faith','photo'],LIVEKEYS=['last','first','sex','gen','ghostOf'];
/* Who is not known to have died counts as living, unless their own or their descendants' years say that it was more than 110 years ago */
function forGuests(T,id){
  var by={},kids={},est={},now=new Date().getFullYear();
  T.people.forEach(function(p){by[p.id]=p;});T.families.forEach(function(f){f.parents.forEach(function(i){kids[i]=(kids[i]||[]).concat(f.children);});});
  var year=function(p){var m=/(^|\D)(1[0-9]{3}|20[0-9]{2})(?!\d)/.exec(String(p.birth||''));return m?+m[2]:Infinity;};
  var born=function(i){if(est[i]!==undefined)return est[i];est[i]=Infinity;var p=by[i];if(!p)return Infinity;var y=year(p);if(y===Infinity)(kids[i]||[]).forEach(function(k){y=Math.min(y,born(k)-15);});return est[i]=y;};
  var gone=function(p){p=p.ghostOf&&by[p.ghostOf]||p;return !!String(p.death||'').trim()||born(p.id)<now-110;};
  var R={app:'drevo',version:T.version,id:'look-'+id,title:T.title,arranged:T.arranged,people:T.people.map(function(p){
    var o={id:p.id};(gone(p)?DEADKEYS:LIVEKEYS).forEach(function(k){if(p[k]!==undefined)o[k]=p[k];});if(typeof p.x==='number')o.x=p.x;return o;}),
    families:T.families.map(function(f){return {id:f.id,parents:f.parents,children:f.children};})};
  ['dec','splits','seps'].forEach(function(k){if(T[k]!==undefined)R[k]=T[k];});
  if(T.geo){var low=function(v){return String(v||'').toLowerCase().replace(/ё/g,'е');},txt=low(R.people.map(function(p){return [p.live,p.bplace,p.dplace,p.grave].join(' ; ');}).join(' ; '));
    R.geo={};Object.keys(T.geo).forEach(function(k){if(txt.indexOf(low(k))>=0)R.geo[k]=T.geo[k];});}
  return R;
}
function lookJoin(q,all){
  var c=CacheService.getScriptCache(),min='lookj:'+Math.floor(Date.now()/60000),n=+c.get(min)||0;if(n>120)return {err:'wait'};c.put(min,String(n+1),120);
  var pre=lookAt(all,String(q.look||''));return pre===null?{err:'code'}:{ok:true,code:space(all,pre).getProperty('CODE')};
}
/* one line per guest and visit (six hours); the oldest go when the list is full */
function guestIn(all,c,name){
  var key='guest:'+sha(name.toLowerCase()).slice(0,16);if(c.get(key))return;
  var hour='guestn:'+Math.floor(Date.now()/3600000),n=+c.get(hour)||0;if(n>=40)return;
  var G=guests(all).reverse(),now=Date.now();
  if(!G.some(function(e){return e.n===name&&now-e.t<216e5;})){
    G.push({n:name,t:now});while(G.length>80||JSON.stringify(G).length>4000)G.shift();
    all.setProperty('GUESTS',JSON.stringify(G));c.put(hour,String(n+1),3600);
  }
  c.put(key,'1',21600);
}
function presence(q){
  var c=CacheService.getScriptCache(),all={},now=Date.now();try{all=JSON.parse(c.get((q.key!==undefined?q.key:SP)+'pres')||'{}');}catch(e){}
  if(/^[\w-]{1,40}$/.test(q.client||''))all[q.client]={u:q.uid,name:String(q.name||'Гость').slice(0,60),me:String(q.me||'').slice(0,40),sel:String(q.sel||'').slice(0,40),t:now};
  Object.keys(all).forEach(function(k){if(now-all[k].t>30000||(q.bye&&k===q.client))delete all[k];});
  if(!q.peek)c.put(SP+'pres',JSON.stringify(all),120);
  return Object.keys(all).filter(function(k){return k!==q.client;}).map(function(k){var v=all[k];return {c:k,u:v.u||'',name:v.name,me:v.me,sel:v.sel};});
}
/* shared by the app and the Drive script: what changed between two trees, and how to apply it */
/* Who belongs where in a tree that everybody shares. The script and the app use the same function.
   homes(id): the two families of a person, father's side and mother's side. A family is everybody who descends from one person at the very beginning of the tree;
   of all the beginnings on a side it is the one with the most descendants, so that relatives meet in the same one. Who has no parents in the tree joins their own descendants, then the partner's families.
   circle(id): whose cards a person may change: all blood relatives, their partners, and the same on the partner's side */
function FAMS(T){
  var P={},C={},R={},S={},D={},N={},twin={},own=Object.prototype.hasOwnProperty,add=function(m,i,f){(own.call(m,i)?m[i]:m[i]=[]).push(f);},g=function(m,i){return own.call(m,i)?m[i]:[];};
  T.people.forEach(function(p){P[p.id]=p;});
  T.people.forEach(function(p){if(p.ghostOf&&P[p.ghostOf]){twin[p.id]=p.ghostOf;twin[p.ghostOf]=p.id;}});
  T.families.forEach(function(f){f.children.forEach(function(i){if(P[i])add(C,i,f);});f.parents.forEach(function(i){if(P[i])add(R,i,f);});});
  var pars=function(i){var o=[];g(C,i).forEach(function(f){f.parents.forEach(function(j){if(P[j]&&o.indexOf(j)<0)o.push(j);});});return o;};
  var mates=function(i){var o=[];g(R,i).forEach(function(f){f.parents.forEach(function(j){if(P[j]&&j!==i&&o.indexOf(j)<0)o.push(j);});});return o;};
  var down=function(i,s){var st=[i];while(st.length){var q=st.pop();if(s[q]||!P[q])continue;s[q]=1;g(R,q).forEach(function(f){f.children.forEach(function(c){st.push(c);});});if(twin[q])st.push(twin[q]);}return s;};
  var kids=function(h){return D[h]||(D[h]=down(h,{}));},size=function(h){return own.call(S,h)?S[h]:S[h]=Object.keys(kids(h)).length;};
  var tops=function(i){var s={},o=[],st=[i];while(st.length){var q=st.pop();if(s[q])continue;s[q]=1;var p=pars(q);if(!p.length&&twin[q])p=pars(twin[q]);if(p.length)st=st.concat(p);else o.push(q);}return o;};
  var rank=function(a,b){return size(b)-size(a)||(P[a].sex==='m'?0:1)-(P[b].sex==='m'?0:1)||(a<b?-1:1);};
  var best=function(i){return tops(i).sort(rank)[0];};
  var side=function(i){var o=[],p=pars(i);if(!p.length&&twin[i])p=pars(twin[i]);p.sort(function(a,b){return (P[a].sex==='m'?0:1)-(P[b].sex==='m'?0:1);}).forEach(function(j){var h=best(j);if(!o.some(function(x){return x.h===h;}))o.push({h:h,side:P[j].sex==='m'?'f':'m'});});return o;};
  var homes=function(i){
    if(!P[i])return [];
    var o=side(i).slice(0,2);if(!o.length&&size(i)>1)o.push({h:best(i),side:'o'});
    mates(i).forEach(function(j){side(j).forEach(function(x){if(o.length<2&&!o.some(function(y){return y.h===x.h;}))o.push({h:x.h,side:'p'});});});
    return o;};
  /* a beginning that has got parents since: the family goes on from them */
  var top=function(h){return !P[h]?'':pars(h).length?best(h):h;};
  /* a maiden name in brackets does not count */
  var stem=function(l){l=String(l||'').replace(/\(.*?\)/g,'').trim().split(/\s+/)[0]||'';return l.replace(/(ов|ев|ёв|ин|ын)а$/,'$1').replace(/ая$/,'ий');};
  var many=function(l){var b=stem(l);return /(ов|ев|ёв|ин|ын)$/i.test(b)?b+'ы':/(ск|цк)(ий|ой)$/i.test(b)?b.replace(/(ий|ой)$/,'ие'):'Семья '+b;};
  var name=function(h){
    if(N[h])return N[h];var c={},b='',n=0;Object.keys(kids(h)).forEach(function(i){var l=stem(P[i].last);if(/[а-яёa-z]/i.test(l))c[l]=(c[l]||0)+1;});
    if(P[h]&&c[stem(P[h].last)])c[stem(P[h].last)]+=.5;
    Object.keys(c).forEach(function(l){if(c[l]>n)n=c[l],b=l;});
    return N[h]=!b?'Без фамилии':many(b);};
  var all=function(){var n={};T.people.forEach(function(p){if(p.ghostOf)return;homes(p.id).forEach(function(x){n[x.h]=(n[x.h]||0)+1;});});return n;};
  /* The chats: as few as the tree allows. The beginning whose family holds the most people comes first; another one gets a chat of its own only if it brings FEW more people
     whom no chat has yet. Whoever is in none of them belongs to the nearest one, and so does everything that was ever written under a smaller family */
  var FEW=20,CH=null,NR=null;
  var held=function(h){var s={};Object.keys(kids(h)).forEach(function(i){s[i]=1;mates(i).forEach(function(j){s[j]=1;if(twin[j])s[twin[j]]=1;});});return s;};
  var chats=function(){
    if(CH)return CH;var c=T.people.filter(function(p){return !pars(p.id).length&&!(twin[p.id]&&pars(twin[p.id]).length)&&g(R,p.id).length;}).map(function(p){var s=held(p.id);return {h:p.id,s:s,l:Object.keys(s).filter(function(i){return !P[i].ghostOf;})};}),got={};CH=[];
    for(;;){var b=null,n=0;c.forEach(function(x){var k=0;if(x.l.length<=n)return;x.l.forEach(function(i){if(!got[i])k++;});if(k>n||k===n&&b&&rank(x.h,b.h)<0)n=k,b=x;});
      if(!b||n<FEW)break;CH.push(b);b.l.forEach(function(i){got[i]=1;});}
    return CH;};
  var near=function(i){
    if(!NR){NR={};var q=[];chats().forEach(function(x){x.l.forEach(function(j){if(!NR[j]){NR[j]=x.h;q.push(j);}});});
      for(var n=0;n<q.length;n++){var a=[];g(C,q[n]).concat(g(R,q[n])).forEach(function(f){a=a.concat(f.parents,f.children);});if(twin[q[n]])a.push(twin[q[n]]);a.forEach(function(j){if(P[j]&&!NR[j]){NR[j]=NR[q[n]];q.push(j);}});}}
    return NR[i]||(chats()[0]||{h:''}).h;};
  var room=function(h){return !P[h]?'':chats().some(function(x){return x.h===h;})?h:near(h);};
  var rooms=function(i){
    if(!P[i]||!chats().length)return [];var p=pars(i),o=[];if(!p.length&&twin[i])p=pars(twin[i]);
    chats().forEach(function(x){if(!x.s[i])return;var by=p.filter(function(j){return x.s[j];}),d=by.filter(function(j){return P[j].sex==='m'&&kids(x.h)[j];})[0]||by.filter(function(j){return kids(x.h)[j];})[0]||by[0];o.push({h:x.h,side:d&&kids(x.h)[i]?P[d].sex==='m'?'f':'m':kids(x.h)[i]?'o':'p'});});
    var w='fmop';o.sort(function(a,b){return w.indexOf(a.side)-w.indexOf(b.side);});
    return o.length?o.slice(0,2):[{h:near(i),side:'n'}];};
  var circle=function(me){
    var v={},st=[me].concat(mates(me)),s={},b={};if(!P[me])return v;
    while(st.length){var q=st.pop();if(s[q])continue;s[q]=1;if(twin[q])st.push(twin[q]);var p=pars(q);if(p.length)st=st.concat(p);else down(q,b);}
    Object.keys(b).forEach(function(i){v[i]=1;mates(i).forEach(function(j){v[j]=1;if(twin[j])v[twin[j]]=1;});});return v;};
  return {homes:homes,top:top,name:name,many:many,born:best,chats:chats,room:room,rooms:rooms,size:size,kids:kids,all:all,circle:circle};
}
var SYNCORE=(function(){
  var SKIP={id:1,x:1,dx:1,gx:1,__proto__:null};
  var STRUCT={padd:1,pdel:1,'f+':1,'f-':1};
  function js(v){return v===undefined?'u':JSON.stringify(v);}
  function copy(v){return v===undefined?v:JSON.parse(JSON.stringify(v));}
  function byId(a){var m=new Map();(a||[]).forEach(function(o){m.set(o.id,o);});return m;}
  function okId(s){return typeof s==='string'&&/^[\w-]{1,40}$/.test(s);}
  function okKey(k){return typeof k==='string'&&/^[A-Za-z]\w{0,30}$/.test(k)&&k!=='constructor'&&k!=='prototype'&&!SKIP[k];}
  function okVal(k,v){if((k==='photo'||k==='photoSrc')&&v!=null)return typeof v==='string'&&/^data:image\//.test(v)&&!/["<>]/.test(v);
    if(k==='gen')return typeof v==='number'&&isFinite(v);if(k==='sex')return v==='m'||v==='f';if(k==='ghostOf')return v==null||okId(v);
    if(k==='photoEd')return v==null||typeof v==='object';return v==null||typeof v==='string'||typeof v==='number'||typeof v==='boolean';}
  function cleanPerson(p){var q={id:p.id};Object.keys(p).forEach(function(k){if(okKey(k)&&okVal(k,p[k]))q[k]=copy(p[k]);});if(typeof p.x==='number')q.x=p.x;if(typeof q.gen!=='number')q.gen=1;return q;}
  function diff(a,b){
    var ops=[],A=byId(a.people),B=byId(b.people),FA=byId(a.families),FB=byId(b.families);
    B.forEach(function(p,id){var o=A.get(id);if(!o){ops.push({t:'padd',p:copy(p)});return;}
      var keys={};Object.keys(o).concat(Object.keys(p)).forEach(function(k){keys[k]=1;});
      Object.keys(keys).forEach(function(k){if(!SKIP[k]&&js(o[k])!==js(p[k]))ops.push({t:'p',id:id,k:k,v:p[k]===undefined?null:copy(p[k]),gone:p[k]===undefined});});});
    var fids={};FA.forEach(function(_,i){fids[i]=1;});FB.forEach(function(_,i){fids[i]=1;});
    Object.keys(fids).forEach(function(f){['parents','children'].forEach(function(side){
      var x=(FA.get(f)||{})[side]||[],y=(FB.get(f)||{})[side]||[];
      y.forEach(function(p){if(x.indexOf(p)<0)ops.push({t:'f+',f:f,side:side,p:p});});
      x.forEach(function(p){if(y.indexOf(p)<0)ops.push({t:'f-',f:f,side:side,p:p});});});});
    A.forEach(function(_,id){if(!B.has(id))ops.push({t:'pdel',id:id});});
    if(js(a.title)!==js(b.title))ops.push({t:'title',v:String(b.title||'')});
    var ga=a.geo||{},gb=b.geo||{},gk={};Object.keys(ga).concat(Object.keys(gb)).forEach(function(k){gk[k]=1;});
    Object.keys(gk).forEach(function(k){if(js(ga[k])!==js(gb[k]))ops.push({t:'geo',k:k,v:gb[k]===undefined?null:copy(gb[k])});});
    return ops;
  }
  function apply(T,ops){
    var touched=false;
    ops.forEach(function(o){
      var p,f;
      if(o.t==='padd'){if(o.p&&okId(o.p.id)&&!T.people.some(function(q){return q.id===o.p.id;}))T.people.push(cleanPerson(o.p));}
      else if(o.t==='pdel'){T.people=T.people.filter(function(q){return q.id!==o.id;});T.families.forEach(function(g){g.parents=g.parents.filter(function(i){return i!==o.id;});g.children=g.children.filter(function(i){return i!==o.id;});});touched=true;}
      else if(o.t==='p'){p=T.people.find(function(q){return q.id===o.id;});if(p&&okKey(o.k)){if(o.gone)delete p[o.k];else if(okVal(o.k,o.v))p[o.k]=copy(o.v);}}
      else if(o.t==='f+'){if(!okId(o.f)||!(o.side==='parents'||o.side==='children')||!T.people.some(function(q){return q.id===o.p;}))return;
        f=T.families.find(function(g){return g.id===o.f;});if(!f){f={id:o.f,parents:[],children:[]};T.families.push(f);}
        if(f[o.side].indexOf(o.p)<0)f[o.side].push(o.p);touched=true;}
      else if(o.t==='f-'){f=T.families.find(function(g){return g.id===o.f;});if(f&&(o.side==='parents'||o.side==='children'))f[o.side]=f[o.side].filter(function(i){return i!==o.p;});touched=true;}
      else if(o.t==='title')T.title=String(o.v).slice(0,200);
      else if(o.t==='geo'){T.geo=T.geo||{};var k=String(o.k);if(k==='__proto__')return;if(o.v==null)delete T.geo[k];else T.geo[k]=copy(o.v);}
      else if(o.t==='lay'&&o.v){T.people.forEach(function(q){var x=o.v.x&&o.v.x[q.id];if(typeof x==='number'){q.x=x;delete q.dx;delete q.gx;}});['dec','splits','seps'].forEach(function(k){if(o.v[k]!==undefined)T[k]=copy(o.v[k]);});}
    });
    if(touched)T.families=T.families.filter(function(g){return g.parents.length+g.children.length>1;});
    return T;
  }
  /* the part of a tree that is left when nothing above the people in «cuts» is taken */
  function part(T,cuts){
    var R=copy(T);['ego','egoGen','splits','seps','dec','arranged'].forEach(function(k){delete R[k];});
    var own={};R.people.forEach(function(p){own[p.id]=p.ghostOf||p.id;});
    var cut=function(i){return cuts.indexOf(i)>=0||cuts.indexOf(own[i])>=0;};
    R.families.forEach(function(f){f.children=f.children.filter(function(i){return !cut(i);});});
    var near={},link=function(a,b){(near[a]||(near[a]=[])).push(b);(near[b]||(near[b]=[])).push(a);};
    R.families.forEach(function(f){var m=f.parents.concat(f.children);m.forEach(function(i){link(m[0],i);});});
    R.people.forEach(function(p){if(p.ghostOf)link(p.id,p.ghostOf);});
    var seen={},todo=cuts.slice(0,1);
    while(todo.length){var i=todo.pop();if(seen[i])continue;seen[i]=1;(near[i]||[]).forEach(function(k){if(!seen[k])todo.push(k);});}
    R.people=R.people.filter(function(p){return seen[p.id];});
    R.families=R.families.filter(function(f){return f.parents.concat(f.children).every(function(i){return seen[i];})&&f.parents.length+f.children.length>1;});
    if(R.geo){   // places only the others lived in stay behind
      var low=function(s){return String(s||'').toLowerCase().replace(/ё/g,'е');},txt=low(R.people.map(function(p){return [p.live,p.bplace,p.dplace,p.grave].join(' ; ');}).join(' ; '));
      Object.keys(R.geo).forEach(function(k){if(txt.indexOf(low(k))<0)delete R.geo[k];});}
    return R;
  }
  /* Changes of a part (A before, B after), said in the terms of the whole tree W.
     al remembers who and which family of the part is somebody the whole tree already had. */
  function carry(W,A,B,ops,al,held){
    var a=byId(A.people),b=byId(B.people),fa=byId(A.families),fb=byId(B.families),w=byId(W.people),out=[];
    var P=function(i){return al.p[i]||i;},F=function(i){return al.f[i]||i;},taken={};
    b.forEach(function(_,i){taken[P(i)]=1;});a.forEach(function(_,i){taken[P(i)]=1;});
    var wf=function(i){return W.families.filter(function(f){return f.id===i;})[0];},up=function(i){return W.families.filter(function(f){return f.children.indexOf(i)>=0;})[0];};
    var more=true,fresh=function(i){return b.has(i)&&!a.has(i)&&!al.p[i]&&!w.has(i);};
    while(more){   // new parents for somebody whose parents the whole tree already knows, and so on upwards
      more=false;
      fb.forEach(function(f){
        if(!al.f[f.id]&&!wf(f.id)){var g=f.children.map(function(c){return up(P(c));}).filter(Boolean)[0];if(g&&!fb.has(g.id)){al.f[f.id]=g.id;more=true;}}
        var G=al.f[f.id]?wf(al.f[f.id]):f.children.length&&wf(f.id);if(!G)return;
        ['parents','children'].forEach(function(side){f[side].forEach(function(i){
          if(!fresh(i)||G[side].indexOf(P(i))>=0)return;
          var n=b.get(i),m=G[side].filter(function(k){var p=w.get(k);return p&&!taken[k]&&p.sex===n.sex&&(side==='parents'||(n.first&&p.first===n.first));})[0];
          if(m){al.p[i]=m;taken[m]=1;more=true;}});});
      });
    }
    var rest=function(i){return W.families.some(function(f){return f.parents.concat(f.children).indexOf(i)>=0&&f.parents.concat(f.children).some(function(k){return !taken[k];});});},stay={};
    ops.forEach(function(o){if(o.t==='pdel'&&w.has(P(o.id))&&(al.p[o.id]||held&&held[P(o.id)]||rest(P(o.id))))stay[o.id]=1;});
    ops.forEach(function(o){
      var p,k;
      if(o.t==='padd'){
        if(!al.p[o.p.id]){if(!w.has(o.p.id)){p=copy(o.p);if(p.ghostOf)p.ghostOf=P(p.ghostOf);out.push({t:'padd',p:p});}
          else{p=w.get(o.p.id);for(k in o.p)if(!SKIP[k]&&js(p[k])!==js(o.p[k]))out.push({t:'p',id:p.id,k:k,v:copy(o.p[k]),gone:false});}return;}   // came back: the card is still here
        p=w.get(al.p[o.p.id]);if(p)for(k in o.p)if(!SKIP[k]&&k!=='gen'&&k!=='sex'&&(p[k]===undefined||p[k]===null||p[k]===''))if(o.p[k]!==''&&o.p[k]!=null)out.push({t:'p',id:p.id,k:k,v:copy(o.p[k]),gone:false});
      }else if(o.t==='p'){
        p=w.get(P(o.id));if(!p||o.k==='gen'&&al.p[o.id])return;
        if(al.p[o.id]){var had=(a.get(o.id)||{})[o.k],now=p[o.k];if(!(now===undefined||now===null||now==='')&&js(now)!==js(had))return;}
        if(js(p[o.k])===js(o.gone?undefined:o.v))return;
        out.push({t:'p',id:P(o.id),k:o.k,v:copy(o.v),gone:o.gone});
      }else if(o.t==='pdel'){if(w.has(P(o.id))&&!stay[o.id])out.push({t:'pdel',id:P(o.id)});}
      else if(o.t==='f+'){p=wf(F(o.f));if(!p||p[o.side].indexOf(P(o.p))<0)out.push({t:'f+',f:F(o.f),side:o.side,p:P(o.p)});}
      else if(o.t==='f-'){p=wf(F(o.f));if(!p||p[o.side].indexOf(P(o.p))<0||stay[o.p]||al.p[o.p])return;
        if(!fb.has(o.f)&&p.parents.concat(p.children).some(function(i){return !taken[i];}))return;   // the family ended there, but here it has others
        out.push({t:'f-',f:p.id,side:o.side,p:P(o.p)});}
      else out.push(copy(o));
    });
    return out;
  }
  return {diff:diff,apply:apply,copy:copy,STRUCT:STRUCT,part:part,carry:carry};
})();
