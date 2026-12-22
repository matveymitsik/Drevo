/* ===== Семейное древо: общий доступ через ваш Google Диск =====
   1. Выберите функцию setup и нажмите «Выполнить». В журнале появится код доступа.
   2. «Начать развёртывание» → «Веб-приложение»: запуск от вашего имени, доступ — «Все».  */
var FOLDER='Семейное древо — общий доступ';
function setup(){
  var p=PropertiesService.getScriptProperties();
  if(!p.getProperty('FOLDER')){var d=DriveApp.createFolder(FOLDER);p.setProperty('FOLDER',d.getId());
    p.setProperty('TREE',d.createFile('family.drevo','{"rev":0,"layRev":0,"tree":null}').getId());
    p.setProperty('HIST',d.createFile('history.json','[]').getId());}
  Logger.log('КОД ДОСТУПА: '+secret(p,'CODE',20));
  Logger.log('КОД АДМИНИСТРАТОРА (никому не давайте): '+secret(p,'ADMIN',12));
}
function secret(p,k,n){var v=p.getProperty(k);if(!v){v=Utilities.getUuid().replace(/-/g,'').slice(0,n);p.setProperty(k,v);}return v;}
function doGet(){return ContentService.createTextOutput('Семейное древо: работает');}
function doPost(e){
  var out;
  try{out=handle(JSON.parse(e.postData.contents));}catch(err){out={err:'server',msg:String(err&&err.message||err)};}
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---- accounts: passwords are kept only as salted hashes, sessions only as hashes of their tokens ---- */
function sha(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');}
function stretch(pepper,salt,pass){var h=pepper+salt+pass;for(var i=0;i<60;i++)h=sha(salt+h);return h;}
function uuid(){return Utilities.getUuid().replace(/-/g,'');}
function accounts(props){
  var id=props.getProperty('ACC'),f;
  if(id)f=DriveApp.getFileById(id);
  else{f=DriveApp.getFolderById(props.getProperty('FOLDER')).createFile('accounts.json','{"users":[]}');props.setProperty('ACC',f.getId());}
  var A=JSON.parse(f.getBlob().getDataAsString('UTF-8'));A.save=function(){f.setContent(JSON.stringify({users:A.users}));};return A;
}
function tries(key){var c=CacheService.getScriptCache(),n=+c.get('try:'+key)||0;return {blocked:n>=8,fail:function(){c.put('try:'+key,String(n+1),900);},ok:function(){c.put('try:'+key,'0',1);}};}
function fullName(p){return [p.last,p.first,p.middle].filter(Boolean).join(' ')||'Без имени';}
function shortName(p){return [p.first,p.last].filter(Boolean).join(' ')||'Без имени';}
function session(A,u){var t=uuid()+uuid();u.tok=(u.tok||[]).slice(-7).concat(sha(t));u.seen=Date.now();A.save();return {ok:true,token:t,you:you(u)};}
function you(u){return {uid:u.id,me:u.me,name:u.name,admin:!!u.admin};}
function claims(A){var m={};A.users.forEach(function(u){if(u.me&&!u.blocked)m[u.me]={uid:u.id,name:u.name};});return m;}

/* signing in: needs the invitation code */
function enter(q,props,A,st){
  var T=st.tree,u=null,name=String(q.who||'').trim().slice(0,60);
  var kin=function(id){var a=[];T.families.forEach(function(f){if(f.children.indexOf(id)>=0)f.parents.forEach(function(i){var x=T.people.filter(function(y){return y.id===i;})[0];if(x&&x.first)a.push(x.first);});});return a.join(' и ');};
  if(q.act==='people')return {ok:true,empty:!T,count:T?T.people.filter(function(p){return !p.ghostOf;}).length:0,title:T?T.title:'',people:T?T.people.filter(function(p){return !p.ghostOf&&!p.death;}).map(function(p){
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
/* what a relative may do; the administrator may do everything else.
   Refused: only removing people or links that someone else added. */
function permit(u,A,st,ops){
  if(u.admin)return {ops:ops,denied:0};
  var meta=st.meta,cl=claims(A),mine=function(e){return !!(e&&e[2]===u.id);},other=function(id){return !!(cl[id]&&cl[id].uid!==u.id);};
  var gone={};ops.forEach(function(o){if(o.t==='pdel'&&mine((meta.p[o.id]||{})._)&&!other(o.id))gone[o.id]=1;});
  var bad=ops.map(function(o){
    if(o.t==='pdel')return !gone[o.id];
    if(o.t==='f-'){if(gone[o.p]||mine(meta.l[o.f+'|'+o.side+'|'+o.p]))return false;
      var f=st.tree.families.filter(function(y){return y.id===o.f;})[0];return !(f&&f.parents.concat(f.children).some(function(i){return gone[i];}));}
    return false;
  });
  var broken=ops.some(function(o,i){return bad[i]&&SYNCORE.STRUCT[o.t];});   // a change of links goes through whole or not at all
  var keep=ops.filter(function(o,i){return !bad[i]&&!(broken&&(SYNCORE.STRUCT[o.t]||o.t==='lay'));});
  return {ops:keep,denied:ops.length-keep.length};
}

/* ---- the administrator's tools ---- */
function copies(props){var a=[],it=DriveApp.getFolderById(props.getProperty('FOLDER')).getFiles();while(it.hasNext()){var f=it.next();if(f.getName().indexOf('копия ')===0)a.push(f);}return a.sort(function(x,y){return x.getName()<y.getName()?1:-1;});}

function handle(q){
  var props=PropertiesService.getScriptProperties(),code=props.getProperty('CODE');
  if(!code)return {err:'setup'};
  secret(props,'ADMIN',12);
  var lock=LockService.getScriptLock();lock.waitLock(25000);
  try{
    var file=DriveApp.getFileById(props.getProperty('TREE'));
    var st=JSON.parse(file.getBlob().getDataAsString('UTF-8'));
    var A=accounts(props);
    if(q.act==='people'||q.act==='login'||q.act==='signup'){if(q.code!==code)return {err:'code'};return enter(q,props,A,st);}
    var changed=false,hist=null,hf=null,histDirty=false;
    var H=function(){if(!hist){hf=DriveApp.getFileById(props.getProperty('HIST'));hist=JSON.parse(hf.getBlob().getDataAsString('UTF-8'));}return hist;};
    var save=function(){if(changed)file.setContent(JSON.stringify(st));if(hist&&histDirty)hf.setContent(JSON.stringify(slim(hist.slice(-3000))));};
    if(q.init){   // the very first upload: only into an empty store, and only with the invitation code
      if(q.code!==code)return {err:'code'};
      if(!st.tree&&q.init.people&&q.init.families){st.tree=q.init;st.rev=1;st.layRev=1;st.born=Date.now();st.meta={p:{},l:{}};changed=true;save();}
      return {ok:true,rev:st.rev,layRev:st.layRev,empty:!st.tree};
    }
    var th=q.token?sha(String(q.token)):'',u=A.users.filter(function(x){return th&&(x.tok||[]).indexOf(th)>=0;})[0];
    if(!u)return {err:'auth'};
    if(u.blocked)return {err:'blocked'};
    if(q.act==='passwd'){var tp=tries(u.id);if(tp.blocked)return {err:'wait'};if(stretch(secret(props,'PEPPER',32),u.salt,String(q.old||''))!==u.hash){tp.fail();return {err:'pass'};}
      if(String(q.pass||'').length<6)return {err:'short'};tp.ok();u.salt=uuid();u.hash=stretch(secret(props,'PEPPER',32),u.salt,String(q.pass));u.tok=[th];A.save();return {ok:true};}
    if(q.act==='logout'){u.tok=u.tok.filter(function(t){return t!==th;});A.save();return {ok:true};}
    var res={ok:true},meta=st.tree?metaOf(st,H):null;
    if(meta&&!st.metaSaved){st.metaSaved=1;changed=true;}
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
    if(q.act==='log'){
      if(q.hello){res.since=u.read||u.created||Date.now();u.read=Date.now();A.save();}
      res.log=H().slice(-300).reverse().map(line);res.you=you(u);save();return res;
    }
    if(q.claim){var t=tries('admin:'+u.id);if(t.blocked)return {err:'wait'};if(String(q.claim).trim()===props.getProperty('ADMIN')){u.admin=true;A.save();t.ok();res.claimed_admin=true;}else{t.fail();res.claimed_admin=false;}}

    if(q.act==='members'||q.act==='block'||q.act==='reset'||q.act==='revert'||q.act==='newcode'||q.act==='backups'||q.act==='restore'){
      if(!u.admin)return {err:'admin'};
      var x=A.users.filter(function(y){return y.id===q.uid;})[0];
      if(q.act==='block'&&x&&x.id!==u.id){x.blocked=!!q.on;x.tok=[];A.save();}
      if(q.act==='reset'&&x&&x.id!==u.id){x.hash='';x.tok=[];A.save();}
      if(q.act==='newcode'){code=uuid().slice(0,20);props.setProperty('CODE',code);res.invite=code;}
      if(q.act==='revert'&&x&&st.tree){
        backup(props,file,'перед отменой');
        var n=0,h=H();
        for(var i=h.length-1;i>=0;i--){var e=h[i];if(e.uid!==x.id||e.undone)continue;
          var inv=e.inv.filter(function(o){if(o.t!=='p')return true;var m=(meta.p[o.id]||{})[o.k];return !m||m[2]===x.id||m[2]===undefined;});   // someone else changed it since: theirs stays
          SYNCORE.apply(st.tree,inv);stamp(meta,inv,null);e.undone=true;n++;}
        if(n){st.rev++;st.layRev=st.rev;changed=true;histDirty=true;}res.reverted=n;
      }
      if(q.act==='restore'&&st.tree){
        var src=copies(props).filter(function(f){return f.getName()===q.copy;})[0];
        if(src){var old=JSON.parse(src.getBlob().getDataAsString('UTF-8'));
          if(old.tree){backup(props,file,'перед восстановлением');st.tree=old.tree;st.meta=meta=old.meta||{p:{},l:{}};st.born=old.born||st.born;st.rev++;st.layRev=st.rev;changed=true;
            H().push({id:uuid().slice(0,8),pid:'__title',ts:Date.now(),who:u.name,uid:u.id,name:src.getName().replace('.drevo',''),what:['restore'],inv:[],fields:false});histDirty=true;res.restored=true;}}
      }
      if(q.act==='backups')res.copies=copies(props).map(function(f){return f.getName();});
      if(q.act==='members'||q.act==='block'||q.act==='reset'||q.act==='revert'){var hh=H();res.members=A.users.map(function(y){return {uid:y.id,name:y.name,me:y.me,admin:!!y.admin,blocked:!!y.blocked,open:!y.hash,seen:y.seen||0,changes:hh.filter(function(e){return e.uid===y.id&&!e.undone;}).length};});}
    }else if(st.tree){
      var ops=(q.ops||[]).slice(0,3000),undoing=false;
      if(q.undo){var un=[].concat(q.undo).map(String);H().filter(function(e){return un.indexOf(e.id)>=0&&!e.undone&&(u.admin||e.uid===u.id);}).reverse().forEach(function(en){   // newest first
        if(!undoing){backup(props,file);st.rev++;st.layRev=st.rev;}
        SYNCORE.apply(st.tree,en.inv);stamp(meta,en.inv,null);en.undone=true;changed=true;histDirty=true;undoing=true;});}
      if(ops.length){
        var own=ownContacts(u,ops,H),ok=permit(u,A,st,own.ops);if(ok.denied||own.denied)res.denied=ok.denied+own.denied;ops=ok.ops;
        if(ops.length){
          backup(props,file);
          record(H(),st.tree,ops,u,meta);histDirty=true;
          stamp(meta,ops,u);
          SYNCORE.apply(st.tree,ops);st.rev++;changed=true;
          if(ops.some(function(o){return o.t==='lay';}))st.layRev=st.rev;
        }
      }
    }
    if(hist&&histDirty){st.by={};hist.forEach(function(e){if(!e.undone)st.by[e.uid||e.who]=e.ts;});changed=true;}   // when each person last changed something
    if(!u.seen||Date.now()-u.seen>600000){u.seen=Date.now();A.save();}
    save();
    res.rev=st.rev;res.layRev=st.layRev;res.empty=!st.tree;res.you=you(u);res.claims=claims(A);res.by=st.by||{};
    res.people=presence({uid:u.id,client:q.client,name:u.name,me:u.me,sel:q.sel,bye:q.bye});
    if(u.admin){res.invite=code;}
    if(st.tree&&(q.rev!==st.rev||res.denied)){res.tree=st.tree;res.meta=st.meta;res.born=st.born;}
    if(q.history)res.history=H().slice(-100).reverse().map(line);
    return res;
  }finally{lock.releaseLock();}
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
  return {id:e.id,pid:e.pid,ts:e.ts,who:e.who,uid:e.uid||'',name:e.name,what:e.what,d:d,links:links,undone:!!e.undone};
}
/* one line of history per person per burst of typing; keeps what is needed to take it back */
function record(H,T,ops,u,meta){
  var who=u.name;
  var groups={},order=[];
  var person=function(id){return T.people.filter(function(p){return p.id===id;})[0];};
  var added={};ops.forEach(function(o){if(o.t==='padd'&&o.p)added[o.p.id]=o.p;});
  var g=function(id){if(!groups[id]){var p=person(id)||added[id]||{};groups[id]={pid:id,name:[p.last,p.first,p.middle].filter(Boolean).join(' '),what:[],inv:[],fields:true};order.push(id);}return groups[id];};
  var became=function(x,k,v){(x.to||(x.to={}))[k]=brief(k,v);};
  var say=function(x,w){if(x.what.indexOf(w)<0)x.what.push(w);};
  var first=Object.keys(added).filter(function(id){return !person(id);})[0];   // the links that come with a new person belong to their line
  var gone=(ops.filter(function(o){return o.t==='pdel'&&person(o.id);})[0]||{}).id;   // and the links that go with a removed one, to theirs
  ops.forEach(function(o){
    var x,p;
    if(o.t==='p'){p=person(o.id);if(!p)return;x=g(o.id);say(x,o.k);became(x,o.k,o.gone?null:o.v);x.inv.push({t:'p',id:o.id,k:o.k,v:p[o.k]===undefined?null:p[o.k],gone:p[o.k]===undefined,m:(meta.p[o.id]||{})[o.k]||null});}
    else if(o.t==='padd'){if(person(o.p.id))return;x=g(o.p.id);x.fields=false;say(x,'+');x.inv.unshift({t:'pdel',id:o.p.id});}
    else if(o.t==='pdel'){p=person(o.id);if(!p)return;x=g(o.id);x.fields=false;say(x,'-');x.inv.push({t:'padd',p:p});
      T.families.forEach(function(f){if(f.parents.indexOf(o.id)>=0||f.children.indexOf(o.id)>=0)['parents','children'].forEach(function(s){f[s].forEach(function(m){x.inv.push({t:'f+',f:f.id,side:s,p:m});});});});}
    else if(o.t==='f+'||o.t==='f-'){x=g(first||gone||o.p);x.fields=false;say(x,'link');
      var f=T.families.filter(function(y){return y.id===o.f;})[0],has=!!f&&f[o.side].indexOf(o.p)>=0;
      if(o.t==='f+'&&!has)x.inv.push({t:'f-',f:o.f,side:o.side,p:o.p});if(o.t==='f-'&&has)x.inv.push({t:'f+',f:o.f,side:o.side,p:o.p});}
    else if(o.t==='title'){x=g('__title');say(x,'title');became(x,'title',o.v);x.inv.push({t:'title',v:T.title});}
    else if(o.t==='geo'){x=g('__geo');x.name=o.k;say(x,'geo');x.inv.push({t:'geo',k:o.k,v:(T.geo||{})[o.k]===undefined?null:T.geo[o.k]});}
  });
  var now=Date.now();
  order.forEach(function(id){var x=groups[id],last=null,i;
    for(i=H.length-1;i>=0&&i>H.length-8;i--)if(H[i].pid===id){last=H[i];break;}
    if(last&&x.fields&&last.fields&&!last.undone&&last.uid===u.id&&now-last.ts<300000){
      x.inv.forEach(function(v){if(!last.inv.some(function(u){return u.t===v.t&&u.k===v.k;}))last.inv.push(v);});
      x.what.forEach(function(w){say(last,w);});for(var k in x.to||{})(last.to||(last.to={}))[k]=x.to[k];last.ts=now;last.name=x.name||last.name;return;}
    x.id=Utilities.getUuid().slice(0,8);x.ts=now;x.who=who;x.uid=u.id;
    H.push(x);});
}
/* a copy of the tree from before the first change of each day (the last 30 kept), and one before anything drastic */
function backup(props,file,why){
  var day=new Date().toISOString().slice(0,10);if(!why&&props.getProperty('DAY')===day)return;
  var d=DriveApp.getFolderById(props.getProperty('FOLDER'));
  file.makeCopy('копия '+(why?day+' '+new Date().toISOString().slice(11,19).replace(/:/g,'-')+' '+why:day)+'.drevo',d);
  if(!why)props.setProperty('DAY',day);
  var all=copies(props);while(all.length>40)all.pop().setTrashed(true);
}
function presence(q){
  var c=CacheService.getScriptCache(),all={},now=Date.now();try{all=JSON.parse(c.get('pres')||'{}');}catch(e){}
  if(/^[\w-]{1,40}$/.test(q.client||''))all[q.client]={u:q.uid,name:String(q.name||'Гость').slice(0,60),me:String(q.me||'').slice(0,40),sel:String(q.sel||'').slice(0,40),t:now};
  Object.keys(all).forEach(function(k){if(now-all[k].t>30000||(q.bye&&k===q.client))delete all[k];});
  c.put('pres',JSON.stringify(all),120);
  return Object.keys(all).filter(function(k){return k!==q.client;}).map(function(k){var v=all[k];return {c:k,u:v.u||'',name:v.name,me:v.me,sel:v.sel};});
}
/* shared by the app and the Drive script: what changed between two trees, and how to apply it */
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
  return {diff:diff,apply:apply,copy:copy,STRUCT:STRUCT};
})();
