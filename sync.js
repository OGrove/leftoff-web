"use strict";
/* =====================================================================
   Cloud sync through a shared folder (e.g. Google Drive for desktop).
   - Each PC writes ONLY its own file: <folder>/pc-<name>.json  (no write conflicts)
   - Each PC reads the other PCs' files and merges item-by-item (newest edit wins,
     deletions are remembered as tombstones so they propagate).
   - Snips:  <folder>/snips/<id>.webp + <id>.thumb.webp
   - Fonts / sounds:  <folder>/assets/<id>.<ext>
   Per-PC things (window size/position, start with Windows, current board/column) never sync.
   ===================================================================== */
const sfs=require('fs'),spath=require('path'),sos=require('os');
const SYNC_COLS=['games','cards','todos','alarms','history','assetsMeta','events'];
const SYNC_SETS=['theme','themeMode','clock24','font','volume','ui','logo','accent','opacity','timerSound','defaultAlarmSound']
  .filter(k=>!(window.__loPhone&&['ui','opacity','volume'].includes(k)));   // the phone keeps its own size/opacity/volume
const SYNC_DIR_KEY='tbg_sync_dir',PC_KEY='tbg_pc';
const TOMBSTONE_DAYS=120;

let syncDir=localStorage.getItem(SYNC_DIR_KEY)||'';
let pcName=localStorage.getItem(PC_KEY);
if(!pcName){pcName=(sos.hostname()||'pc').replace(/[^\w-]/g,'').slice(0,24)+'-'+Math.random().toString(36).slice(2,6);localStorage.setItem(PC_KEY,pcName);}
const myFile=()=>spath.join(syncDir,`pc-${pcName}.json`);
const syncInfo={ok:false,err:'',last:0,pcs:0};
let snap=null,pushT=null,seen={},deferSince=0,polling=null,busy=false;

if(!Array.isArray(state.assetsMeta))state.assetsMeta=[];
if(!state._set)state._set={};
if(!state.deleted)state.deleted={};

/* ---------- change tracking: stamp what changed since the last save ---------- */
const strip=o=>{const {_u,...r}=o;return JSON.stringify(r);};
function takeSnap(){snap={sets:{}};
  SYNC_COLS.forEach(k=>{const m=new Map();(state[k]||[]).forEach(it=>{if(it&&it.id!=null)m.set(String(it.id),strip(it));});snap[k]=m;});
  SYNC_SETS.forEach(k=>snap.sets[k]=JSON.stringify(state[k]));}
function syncStamp(){
  if(!snap)takeSnap();const now=Date.now();
  SYNC_COLS.forEach(k=>{const arr=state[k]=Array.isArray(state[k])?state[k]:[];const live=new Set();
    arr.forEach(it=>{if(it.id==null)it.id='h'+now.toString(36)+Math.random().toString(36).slice(2,7);
      const id=String(it.id);live.add(id);if(!it._u||snap[k].get(id)!==strip(it))it._u=now;});
    snap[k].forEach((_,id)=>{if(!live.has(id))state.deleted[id]=now;});});
  SYNC_SETS.forEach(k=>{const v=JSON.stringify(state[k]);
    if(snap.sets[k]!==v)state._set[k]=now;else if(!state._set[k])state._set[k]=1;}); // 1 = "default, never chosen"
  const cut=now-TOMBSTONE_DAYS*864e5;for(const id in state.deleted)if(state.deleted[id]<cut)delete state.deleted[id];
  takeSnap();
}
function syncAfterSave(){if(!syncDir)return;if(!syncInfo.dirty)syncInfo.dirty=Date.now();clearTimeout(pushT);pushT=setTimeout(pushMine,1200);}
/* quiet status dot in the top strip: gray = fine; amber = changes waiting over a minute; red = a problem for over a minute */
let errSince=0;
function updateSyncDot(){const d=$('#syncDot');if(!d)return;
  if(!syncDir){d.className='sync-dot off';d.title='';return;}
  const now=Date.now();if(syncInfo.err){if(!errSince)errSince=now;}else errSince=0;
  let cls='ok',t='Synced'+(syncInfo.last?' '+agoS(syncInfo.last):'')+' · click to sync now';
  if(errSince&&now-errSince>60000){cls='bad';t='Sync problem: '+syncInfo.err+' · click to try again';}
  else if(syncInfo.dirty&&now-syncInfo.dirty>60000){cls='wait';t='Changes waiting to sync · click to sync now';}
  d.className='sync-dot '+cls;d.title=t;}
setInterval(updateSyncDot,5000);

/* ---------- privacy levels ----------
   g.privacy==='device'  🔒 This device only: the project, its cards and their pictures never leave this device.
   (no value)            ☁ My devices: synced through the sync folder, as before.
   A device-only project is left out of this device's file and published as "deleted", so the other devices
   drop their old copies (and stop writing them to the cloud). Locally it is never touched by the merge. */
const isDeviceOnly=g=>!!g&&g.privacy==='device';
function deviceOnly(){const games=new Set(),ids=new Set(),imgs=new Set();
  (state.games||[]).forEach(g=>{if(isDeviceOnly(g)){games.add(String(g.id));ids.add(String(g.id));if(g.cover)imgs.add(String(g.cover));}});
  if(games.size)(state.cards||[]).forEach(c=>{if(!games.has(String(c.gameId)))return;ids.add(String(c.id));
    (c.images||[]).forEach(i=>imgs.add(String(i)));(c.items||[]).forEach(st=>(st.images||[]).forEach(i=>imgs.add(String(i))));});
  return {games,ids,imgs};}
/* called after a project's level changes: remove its pictures from the sync folder and push right away */
function privacyChanged(g){if(!syncDir)return;
  if(isDeviceOnly(g)){const p=deviceOnly();p.imgs.forEach(id=>cloudDropImage(id));}
  else{ // back to My devices: newer than the "deleted" marks the other devices still hold, so they take it back
    const t=Date.now()+1;g._u=t;(state.cards||[]).forEach(c=>{if(String(c.gameId)===String(g.id))c._u=t;});
    localStorage.setItem(LS,JSON.stringify(state));exportAllImages();}
  clearTimeout(pushT);pushMine();}

/* project panel row: "Saved on  [☁ My devices] [🔒 This device only]" */
function privacyRow(g,p){const dev=window.__loPhone?'this phone':'this PC';
  if(g.share){const row=document.createElement('div');row.className='gp-row gp-priv';
    row.innerHTML='<span>Saved on</span><span class="gp-hint">👥 Shared through Google Drive'+(syncDir?', and on your devices':'')+'</span>';
    p.insertBefore(row,p.querySelector('.gp-foot'));return;}
  const row=document.createElement('div');row.className='gp-row gp-priv';
  row.innerHTML=`<span>Saved on</span><div class="gstat gp-priv-b"></div>`;
  const box=row.querySelector('.gp-priv-b'),note=document.createElement('div');note.className='gp-hint gp-priv-note';
  const set=v=>{if(v==='device')g.privacy='device';else delete g.privacy;g.updated=Date.now();save();privacyChanged(g);renderBoard();
    toast(v==='device'?`🔒 ${g.name} now stays on ${dev} only`:`☁ ${g.name} now syncs to your devices`);};
  let armed=false;
  [['mine','☁ My devices'],['device','🔒 This device only']].forEach(([k,l])=>{const b=document.createElement('button');b.textContent=l;
    const on=k==='device'?isDeviceOnly(g):!isDeviceOnly(g);b.className=on?'on':'';
    b.onclick=()=>{if(on)return;
      if(k==='device'&&syncDir&&!armed){armed=true;b.textContent='Tap again to confirm';
        note.textContent=`${g.name} will be removed from your other devices and the sync folder. It stays here on ${dev}.`;return;}
      set(k);};
    box.appendChild(b);});
  note.textContent=isDeviceOnly(g)?`Never leaves ${dev}: not synced, not shared. Use this for anything private (client info).`
    :(syncDir?'Synced to your other devices through your sync folder.':'Sync is off, so this stays on '+dev+' for now.');
  p.insertBefore(row,p.querySelector('.gp-foot'));p.insertBefore(note,p.querySelector('.gp-foot'));}

/* ---------- my file ---------- */
function myDoc(){const priv=deviceOnly(),now=Date.now();const cols={};
  SYNC_COLS.forEach(k=>cols[k]=priv.ids.size?(state[k]||[]).filter(it=>!(it&&priv.ids.has(String(it.id)))):(state[k]||[]));
  let deleted=state.deleted;if(priv.ids.size){deleted=Object.assign({},state.deleted);priv.ids.forEach(id=>deleted[id]=now);}
  const sets={};SYNC_SETS.forEach(k=>sets[k]={v:state[k],t:state._set[k]||1});
  return {v:1,pc:pcName,host:sos.hostname(),at:Date.now(),cols,sets,deleted};}
async function pushMine(){if(!syncDir)return;
  try{await sfs.promises.mkdir(syncDir,{recursive:true});const f=myFile(),tmp=f+'.tmp';
    await sfs.promises.writeFile(tmp,JSON.stringify(myDoc()));await sfs.promises.rename(tmp,f);
    syncInfo.ok=true;syncInfo.err='';syncInfo.last=Date.now();syncInfo.dirty=0;}
  catch(e){syncInfo.ok=false;syncInfo.err='Can\'t write to the sync folder';}
  renderSyncUI();}

/* ---------- merge ---------- */
function mergeDocs(docs){ // docs[0] is this PC
  const deleted={};docs.forEach(d=>{for(const id in (d.deleted||{}))deleted[id]=Math.max(deleted[id]||0,d.deleted[id]);});
  const out={deleted,cols:{},sets:{}};
  SYNC_COLS.forEach(k=>{const best=new Map(),order=[];
    docs.forEach(d=>((d.cols&&d.cols[k])||[]).forEach(it=>{if(!it||it.id==null)return;const id=String(it.id);
      if(deleted[id]&&deleted[id]>=(it._u||0))return;
      if(!best.has(id)){best.set(id,it);order.push(id);}else if((it._u||0)>(best.get(id)._u||0))best.set(id,it);}));
    let arr=order.map(id=>best.get(id));
    if(k==='history')arr=arr.sort((a,b)=>(b._u||0)-(a._u||0)).slice(0,50);
    out.cols[k]=arr;});
  SYNC_SETS.forEach(k=>{let pick=null;docs.forEach(d=>{const s=d.sets&&d.sets[k];if(s&&(!pick||s.t>pick.t))pick=s;});out.sets[k]=pick;});
  return out;}

/* ---------- inbox: cards dropped into <folder>/inbox/*.json (e.g. by Claude) ----------
   File: {"leftoff":"card", game, col, title, note, links:[{url,title}], steps:[{text, notes, links}]}
         or {"leftoff":"cards", cards:[ …same… ]}
   Ids come from the file name, so two devices importing the same file make the same card
   (the merge keeps one). The file is removed after import. */
const hash36=s=>{let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return h.toString(36);};
function inboxLinks(arr,base){return (Array.isArray(arr)?arr:[]).map((l,i)=>{const url=String(typeof l==='string'?l:(l&&l.url)||'').trim();
  let host='';try{host=new URL(url).hostname.replace(/^www\./,'');}catch(e){return null;}
  const yt=typeof parseYT==='function'?parseYT(url):null;
  return {id:base+'l'+i,url,title:String((l&&l.title)||''),site:yt?'YouTube':host,yt:yt?yt.id:null,t:yt?yt.t:0};}).filter(Boolean);}
const wpt=t=>typeof resolveWpTokens==='function'?resolveWpTokens(String(t||'')):String(t||'');   // {{wp|Place|Map}} → Place [&code]
function inboxCard(c,id){
  if(!c||!c.title||state.cards.some(x=>x.id===id)||state.deleted[id])return null;
  const gname=String(c.game||'General').trim(),now=Date.now();
  let g=state.games.find(x=>(x.name||'').trim().toLowerCase()===gname.toLowerCase());
  if(!g){const gid='ig'+hash36(gname.toLowerCase());g=state.games.find(x=>x.id===gid);
    if(!g){g={id:gid,name:gname,status:'playing',updated:now};state.games.push(g);}}
  const col=['todo','now','done','archive'].includes(c.col)?c.col:'todo';
  const card={id,gameId:g.id,title:String(c.title),col,note:wpt(c.note),images:[],links:inboxLinks(c.links,id),
    created:now,updated:now,autoTitle:false,
    items:(Array.isArray(c.steps)?c.steps:[]).map((st,i)=>{st=typeof st==='string'?{text:st}:(st||{});const sid=id+'s'+i;
      return {id:sid,text:wpt(st.text),done:!!st.done,links:inboxLinks(st.links,sid),images:[],notes:wpt(st.notes),autoTitle:false};})};
  state.cards.push(card);g.updated=now;return card;}
/* edits to existing cards: {"leftoff":"edit", ops:[…]} — ids come from the pc-*.json files.
   Every op is safe to apply twice (two devices may both process the file). */
function inboxGame(name){const gname=String(name||'General').trim(),now=Date.now();
  let g=state.games.find(x=>(x.name||'').trim().toLowerCase()===gname.toLowerCase());
  if(!g){const gid='ig'+hash36(gname.toLowerCase());g=state.games.find(x=>x.id===gid);
    if(!g){g={id:gid,name:gname,status:'playing',updated:now};state.games.push(g);}}
  return g;}
function inboxStep(st,sid){st=typeof st==='string'?{text:st}:(st||{});
  return {id:sid,text:wpt(st.text),done:!!st.done,links:inboxLinks(st.links,sid),images:[],notes:wpt(st.notes),autoTitle:false};}
function inboxEdits(doc,base){
  const out={applied:0,skipped:0,titles:new Set()},now=Date.now();
  const card=id=>state.cards.find(c=>c.id===id);
  const at=(items,after)=>after==='start'?0:after?Math.max(0,items.findIndex(x=>x.id===after)+1)||items.length:items.length;
  (Array.isArray(doc.ops)?doc.ops:[]).forEach((o,k)=>{
    const c=o&&card(o.card||o.id);let ok=true;
    try{switch(o&&o.op){
      case 'add_card':{const r=inboxCard(o.card||{},base+'o'+k);ok=!!r;if(r)out.titles.add(r.title);break;}
      case 'update_card':{if(!c){ok=false;break;}const st=o.set||{};
        ['title','note'].forEach(f=>{if(typeof st[f]==='string')c[f]=st[f];});
        if(['todo','now','done','archive'].includes(st.col))c.col=st.col;
        if(st.game)c.gameId=inboxGame(st.game).id;
        if(st.repeat===null)delete c.repeat;
        else if(st.repeat&&typeof st.repeat==='object')c.repeat={...(c.repeat||{}),...st.repeat,last:(c.repeat&&c.repeat.last)||now};
        break;}
      case 'delete_card':{if(!c){ok=false;break;}state.cards=state.cards.filter(x=>x!==c);out.titles.add(c.title+' (deleted)');out.applied++;return;}
      case 'add_steps':{if(!c){ok=false;break;}const add=(o.steps||[]).map((st,i)=>inboxStep(st,base+'o'+k+'s'+i)).filter(x=>!c.items.some(y=>y.id===x.id));
        c.items.splice(at(c.items,o.after),0,...add);ok=add.length>0;break;}
      case 'update_step':{const it=c&&c.items.find(x=>x.id===o.step);if(!it){ok=false;break;}const st=o.set||{};
        if(typeof st.text==='string')it.text=st.text;if(typeof st.notes==='string')it.notes=st.notes;if(typeof st.done==='boolean')it.done=st.done;break;}
      case 'delete_step':{if(!c||!c.items.some(x=>x.id===o.step)){ok=false;break;}c.items=c.items.filter(x=>x.id!==o.step);break;}
      case 'move_step':{const i=c?c.items.findIndex(x=>x.id===o.step):-1;if(i<0){ok=false;break;}const [it]=c.items.splice(i,1);c.items.splice(at(c.items,o.after),0,it);break;}
      case 'add_links':{if(!c){ok=false;break;}const tgt=o.step?c.items.find(x=>x.id===o.step):c;if(!tgt){ok=false;break;}
        const add=inboxLinks(o.links,base+'o'+k).filter(l=>!tgt.links.some(x=>x.id===l.id||x.url===l.url));tgt.links.push(...add);ok=add.length>0;break;}
      case 'set_link':{if(!c){ok=false;break;}const tgt=o.step?c.items.find(x=>x.id===o.step):c;const L=tgt&&tgt.links.find(l=>l.id===o.link||l.url===o.link);
        if(!L){ok=false;break;}const st=o.set||{};if('recipe' in st)L.recipe=st.recipe;if(typeof st.title==='string')L.title=st.title;break;}
      case 'delete_link':{if(!c){ok=false;break;}const tgt=o.step?c.items.find(x=>x.id===o.step):c;if(!tgt){ok=false;break;}
        const n=tgt.links.length;tgt.links=tgt.links.filter(l=>l.id!==o.link&&l.url!==o.link);ok=tgt.links.length<n;break;}
      case 'rename_game':{const g=state.games.find(x=>x.id===o.id||(o.from&&(x.name||'').toLowerCase()===String(o.from).toLowerCase()));
        if(!g||!o.name){ok=false;break;}g.name=String(o.name);g.updated=now;out.titles.add('project → '+g.name);out.applied++;return;}
      default:ok=false;}}catch(e){ok=false;}
    if(ok){out.applied++;if(c){c.updated=now;out.titles.add(c.title);}}else out.skipped++;});
  return out;}
let inboxBusy=false;
async function importInbox(){
  if(!syncDir||inboxBusy)return;inboxBusy=true;
  try{const dir=spath.join(syncDir,'inbox');let names;
    try{names=(await sfs.promises.readdir(dir)).filter(n=>/\.json$/i.test(n));}catch(e){return;}
    const added=[],edited=[];
    // place names in Claude's guides become waypoint codes: make sure the world-map names are loaded (8 s at most)
    if(names.length&&typeof loadWpNames==='function'){try{await Promise.race([loadWpNames(),new Promise(r=>setTimeout(r,8000))]);}catch(e){}}
    for(const n of names){const p=spath.join(dir,n);let doc;
      try{doc=JSON.parse(await sfs.promises.readFile(p,'utf8'));}catch(e){continue;}   // still downloading: next time
      const base='in'+hash36(n);
      if(doc&&doc.leftoff==='edit'){const r=inboxEdits(doc,base);if(r.applied)edited.push(...r.titles);}
      else{const list=doc&&doc.leftoff==='cards'&&Array.isArray(doc.cards)?doc.cards:[doc];
        list.forEach((c,i)=>{const r=inboxCard(c,base+(list.length>1?'x'+i:''));if(r)added.push(r);});}
      sfs.unlink(p,()=>{});}
    if(added.length||edited.length){save();if(typeof renderBoard==='function')renderBoard();
      const names2=[...added.map(c=>c.title),...edited];
      toast((added.length?'📥 New card'+(added.length>1?'s':''):'✏️ Updated')+': '+names2.slice(0,2).join(', ')+(names2.length>2?` +${names2.length-2}`:''));}
  }finally{inboxBusy=false;}}

/* ---------- read other PCs, merge, apply ---------- */
async function pollOthers(force){
  if(!syncDir||busy)return;busy=true;
  try{
    let names;try{names=await sfs.promises.readdir(syncDir);}catch(e){syncInfo.ok=false;syncInfo.err='Folder not reachable — is Google Drive running?';renderSyncUI();return;}
    const others=names.filter(n=>/^pc-.+\.json$/.test(n)&&n!==`pc-${pcName}.json`);
    syncInfo.pcs=others.length+1;
    let changed=!!force;const stats={};
    for(const n of others){try{const st=await sfs.promises.stat(spath.join(syncDir,n));stats[n]=st.mtimeMs;if(seen[n]!==st.mtimeMs)changed=true;}catch(e){}}
    await importInbox();
    if(!changed){syncInfo.ok=true;syncInfo.err='';renderSyncUI();return;}
    // don't yank the page out from under someone typing (max 20s wait)
    const ae=document.activeElement;
    if(!force&&ae&&ae.matches&&ae.matches('input[type=text],textarea')&&ae.value){if(!deferSince)deferSince=Date.now();if(Date.now()-deferSince<20000)return;}
    deferSince=0;
    const remote=[],read={};
    for(const n of others){try{remote.push(JSON.parse(await sfs.promises.readFile(spath.join(syncDir,n),'utf8')));read[n]=stats[n];}catch(e){/* half-synced file: retry next poll */}}
    syncStamp(); // flush any not-yet-stamped local edits/deletions before merging
    await applyMerged(mergeDocs([myDoc(),...remote]));
    Object.assign(seen,read);
    syncInfo.ok=true;syncInfo.err='';syncInfo.last=Date.now();renderSyncUI();
  }finally{busy=false;}
}
async function applyMerged(m){
  const before=JSON.stringify(myDoc().cols)+JSON.stringify(SYNC_SETS.map(k=>state[k]));
  // device-only items: keep this device's copy, in its old place, and never let our own "deleted" marks hide them
  const priv=deviceOnly(),keep={};
  if(priv.ids.size){priv.ids.forEach(id=>delete m.deleted[id]);
    SYNC_COLS.forEach(k=>{const arr=state[k]||[];keep[k]=[];arr.forEach((it,i)=>{if(it&&priv.ids.has(String(it.id)))keep[k].push([i,it]);});
      m.cols[k]=(m.cols[k]||[]).filter(it=>!(it&&priv.ids.has(String(it.id))));
      keep[k].forEach(([i,it])=>m.cols[k].splice(Math.min(i,m.cols[k].length),0,it));});}
  state.deleted=m.deleted;SYNC_COLS.forEach(k=>state[k]=m.cols[k]);
  SYNC_SETS.forEach(k=>{const s=m.sets[k];if(s){state[k]=s.v;state._set[k]=s.t;}});
  const after=JSON.stringify(myDoc().cols)+JSON.stringify(SYNC_SETS.map(k=>state[k]));
  takeSnap();localStorage.setItem(LS,JSON.stringify(state));
  if(before!==after){await syncAssetsIn();refreshAll();gcImages();}
  pushMine();
}
function refreshAll(){
  const r=document.documentElement.style;r.setProperty('--ui',state.ui);r.setProperty('--display-font',state.font);if(typeof applyUi==='function')applyUi();
  applyTheme();renderSwatches();
  $('#fmt24').checked=state.clock24;$('#volume').value=state.volume;$('#uiRange').value=state.ui;
  $('#logoSelect').value=state.logo;$('#accentColor').value=state.accent;$('#opacityRange').value=state.opacity;
  renderFontSelect();renderFontAssets();renderSoundAssets();renderSoundSelects();
  renderAlarms();renderTodos();renderHistory();if(typeof renderBoard==='function')renderBoard();
  tickClock(true);lastStatus='';updateStatus();
}

/* ---------- snips as files ---------- */
const snipPath=(id,thumb)=>spath.join(syncDir,'snips',id+(thumb?'.thumb':'')+'.webp');
async function cloudPutImage(rec,now){if(!syncDir||!rec)return;
  // a new paste isn't on its card yet: wait a moment, then skip it if it landed in a 🔒 device-only project
  if(!now){await new Promise(r=>setTimeout(r,5000));const cg=(state.games||[]).find(g=>g.id===state.currentGame);
    if(isDeviceOnly(cg)&&!(state.cards||[]).some(c=>[...(c.images||[]),...(c.items||[]).flatMap(st=>st.images||[])].includes(rec.id)))return;}
  if(deviceOnly().imgs.has(String(rec.id)))return;
  try{await sfs.promises.mkdir(spath.join(syncDir,'snips'),{recursive:true});
    if(!sfs.existsSync(snipPath(rec.id)))await sfs.promises.writeFile(snipPath(rec.id),new Uint8Array(await rec.full.arrayBuffer()));
    if(!sfs.existsSync(snipPath(rec.id,1)))await sfs.promises.writeFile(snipPath(rec.id,1),new Uint8Array(await rec.thumb.arrayBuffer()));}catch(e){}}
async function cloudGetImage(id){if(!syncDir)return null;
  try{const full=new Blob([await sfs.promises.readFile(snipPath(id))],{type:'image/webp'});
    let thumb;try{thumb=new Blob([await sfs.promises.readFile(snipPath(id,1))],{type:'image/webp'});}catch(e){thumb=full;}
    const bmp=await createImageBitmap(full);const rec={id,full,thumb,w:bmp.width,h:bmp.height};bmp.close&&bmp.close();
    await putImage(rec);return rec;}catch(e){return null;}}
function cloudDropImage(id){if(!syncDir)return;sfs.unlink(snipPath(id),()=>{});sfs.unlink(snipPath(id,1),()=>{});}
async function exportAllImages(){if(!syncDir)return;const skip=deviceOnly().imgs;
  const keys=await idb('images','readonly',s=>s.getAllKeys());for(const id of keys||[]){if(skip.has(String(id)))continue;const r=await idb('images','readonly',s=>s.get(id));await cloudPutImage(r,true);}}
async function gcImages(){if(typeof tbgGcImages==='function')return tbgGcImages();} // one cleaner for everything (covers, Undo history)

/* ---------- fonts & sounds as files ---------- */
const assetPath=m=>spath.join(syncDir,'assets',m.id+'.'+m.ext);
function extOf(blob,kind){const n=(blob&&blob.name)||'';const e=n.includes('.')?n.split('.').pop().toLowerCase():'';
  if(e)return e;const t=(blob&&blob.type)||'';if(t.includes('mpeg'))return 'mp3';if(t.includes('wav'))return 'wav';if(t.includes('ogg'))return 'ogg';return kind==='font'?'ttf':'bin';}
function assetAdded(id,kind,name,blob){state.assetsMeta.push({id,kind,name,ext:extOf(blob,kind)});save();cloudPutAsset(id,blob);}
function assetRemoved(id){const m=state.assetsMeta.find(x=>x.id===id);state.assetsMeta=state.assetsMeta.filter(x=>x.id!==id);save();
  if(m&&syncDir)sfs.unlink(assetPath(m),()=>{});}
async function cloudPutAsset(id,blob){if(!syncDir)return;const m=state.assetsMeta.find(x=>x.id===id);if(!m)return;
  try{await sfs.promises.mkdir(spath.join(syncDir,'assets'),{recursive:true});
    if(!sfs.existsSync(assetPath(m)))await sfs.promises.writeFile(assetPath(m),new Uint8Array(await blob.arrayBuffer()));}catch(e){}}
async function syncAssetsIn(){let ch=false;
  const want=new Set(state.assetsMeta.map(m=>m.id));
  for(const m of state.assetsMeta){if(fonts[m.id]||sounds[m.id])continue;
    try{const blob=new Blob([await sfs.promises.readFile(assetPath(m))]);await putAsset({id:m.id,kind:m.kind,name:m.name,blob});
      if(m.kind==='font')await registerFont(m.id,m.name,blob);else sounds[m.id]={name:m.name,url:URL.createObjectURL(blob)};ch=true;}catch(e){}}
  for(const id of Object.keys(fonts))if(!want.has(id)&&state.deleted[id]){await delAsset(id);delete fonts[id];ch=true;}
  for(const id of Object.keys(sounds))if(!want.has(id)&&state.deleted[id]){await delAsset(id);URL.revokeObjectURL(sounds[id].url);delete sounds[id];ch=true;}
  return ch;}
async function adoptLocalAssets(){ // assets added before sync existed
  const all=await allAssets();let ch=false;
  for(const a of all){if(!state.assetsMeta.find(m=>m.id===a.id)&&!state.deleted[a.id]){state.assetsMeta.push({id:a.id,kind:a.kind,name:a.name,ext:extOf(a.blob,a.kind)});ch=true;}}
  if(ch)save();
  if(syncDir)for(const a of all)await cloudPutAsset(a.id,a.blob);}

/* ---------- turning sync on / off ---------- */
async function enableSync(dir){setTimeout(()=>typeof checkAppUpdate==="function"&&checkAppUpdate(),5000);
  try{await sfs.promises.mkdir(dir,{recursive:true});}catch(e){toast('Can\'t create that folder');return;}
  let existing=[];try{existing=(await sfs.promises.readdir(dir)).filter(n=>/^pc-.+\.json$/.test(n)&&n!==`pc-${pcName}.json`);}catch(e){}
  syncDir=dir;localStorage.setItem(SYNC_DIR_KEY,dir);seen={};
  syncStamp();
  // first PC in the folder: its current settings become the shared ones
  if(!existing.length){const now=Date.now();SYNC_SETS.forEach(k=>state._set[k]=now);}
  localStorage.setItem(LS,JSON.stringify(state));
  toast(existing.length?'Joined sync — merging…':'Sync on');
  await pushMine();await pollOthers(true);
  await adoptLocalAssets();await exportAllImages();
  startPolling();renderSyncUI();
}
function disableSync(){syncDir='';localStorage.removeItem(SYNC_DIR_KEY);clearInterval(polling);polling=null;
  syncInfo.ok=false;syncInfo.err='';renderSyncUI();toast('Sync off — your data stays on this PC');}
function startPolling(){clearInterval(polling);   // phone: every 20s while the app is on screen (each check is a Drive call)
  if(syncDir)polling=setInterval(()=>{if(!document.hidden)pollOthers(false);},window.__loPhone?20000:4000);}

/* ---------- settings UI ---------- */
function agoS(t){const s=Math.round((Date.now()-t)/1000);return s<5?'just now':s<60?s+'s ago':Math.round(s/60)+'m ago';}
function renderSyncUI(){const st=$('#syncStatus');if(!st)return;
  if(!syncDir){st.innerHTML='<b>Off</b> — everything is stored on this PC only.';$('#syncPath').textContent='';}
  else if(syncInfo.err){st.innerHTML=`<b style="color:var(--danger)">⚠ ${esc(syncInfo.err)}</b>`;$('#syncPath').textContent=syncDir;}
  else{st.innerHTML=`<b style="color:var(--accent2)">● Syncing</b> · ${syncInfo.pcs||1} device${(syncInfo.pcs||1)>1?'s':''} · updated ${syncInfo.last?agoS(syncInfo.last):'—'}`;$('#syncPath').textContent=syncDir;}
  $('#syncDrive').style.display=syncDir?'none':'';$('#syncPick').textContent=syncDir?'Change folder…':'Choose folder…';
  $('#syncOff').style.display=syncDir?'':'none';if($('#syncNow'))$('#syncNow').style.display=syncDir?'':'none';$('#syncPc').textContent=window.__loPhone?'This phone · app v'+(window.__loVersion||'?')+(window.__loDesktopBuild?' (same as PC build '+window.__loDesktopBuild+')':''):'This PC: '+pcName+(appBuild?' · build '+appBuild:'');}
$('#syncDrive').onclick=async()=>{const d=await ipcRenderer.invoke('detect-drive');
  if(!d){toast('Google Drive not found — use Choose folder…');return;}enableSync(spath.join(d,'The Blooming Grove Sync'));};
$('#syncPick').onclick=async()=>{const d=await ipcRenderer.invoke('pick-folder');if(d)enableSync(d);};
$('#syncOff').onclick=disableSync;
/* Sync now: send this device's changes, read everyone else's, check the inbox (and, on a PC, app updates) */
let syncingNow=false;
async function syncNow(){if(!syncDir||syncingNow)return;syncingNow=true;const b=$('#syncNow');if(b){b.disabled=true;b.textContent='Syncing…';}
  try{clearTimeout(pushT);await pushMine();await pollOthers(true);if(typeof checkAppUpdate==='function')checkAppUpdate();
    updateSyncDot();toast(syncInfo.err?'⚠ '+syncInfo.err:'☁ Synced');}
  finally{syncingNow=false;if(b){b.disabled=false;b.textContent='Sync now';}renderSyncUI();}}
if($('#syncNow'))$('#syncNow').onclick=syncNow;
setInterval(()=>{if(curTab==='settings')renderSyncUI();},5000);

window.addEventListener('beforeunload',()=>{if(!syncDir)return;try{sfs.writeFileSync(myFile(),JSON.stringify(myDoc()));}catch(e){}});

/* ---------- start ---------- */
/* ---------- app updates waiting in <sync>/updates (desktop only; the main process checks and stages) ---------- */
let appBuild=0,updTimer=null;
async function checkAppUpdate(){
  if(!syncDir||window.__loPhone)return;
  let r=null;try{r=await ipcRenderer.invoke('check-update',syncDir);}catch(e){}
  const bar=$('#updBar');if(!bar||!r||!r.build)return;
  bar.querySelector('.upd-t').textContent=`⬆ Update ready (build ${r.build})${r.notes?' — '+r.notes:''}`;
  bar.classList.add('show');}
async function syncInit(){takeSnap();
  // desktop: also keep the window log in the sync folder (logs/window-<pc>.log) so it can be read from Drive
  try{if(syncDir&&!window.__loPhone)ipcRenderer.send('zlog-dir',{dir:spath.join(syncDir,'logs'),pc:pcName,build:typeof appBuild!=='undefined'?appBuild:'?'});}catch(e){}

  if(!window.__loPhone){try{appBuild=await ipcRenderer.invoke('get-build');}catch(e){}
    const b=$('#updBar');if(b){b.querySelector('.upd-go').onclick=()=>{try{flushSave();}catch(e){}ipcRenderer.send('restart-update');};
      b.querySelector('.upd-x').onclick=()=>b.classList.remove('show');}
    clearInterval(updTimer);updTimer=setInterval(checkAppUpdate,30*60e3);setTimeout(checkAppUpdate,8000);}
  renderSyncUI();
  if(syncDir){await pollOthers(true);startPolling();adoptLocalAssets();exportAllImages();}}
