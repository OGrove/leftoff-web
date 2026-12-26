"use strict";
/* =====================================================================
   Left Off extras: Undo, backups & export/import, Ctrl+F search,
   welcome-back recap, save-your-place prompt, wax-seal stamp,
   repeating cards (daily / weekly / custom days).
   ===================================================================== */
const xfs=require('fs'),xpath=require('path');

/* ---------------- Undo (never blocks: a small bar you can ignore) ---------------- */
const undoStack=[];let undoTimer=null;
function snapshot(){return JSON.stringify({games:state.games,cards:state.cards,todos:state.todos});}
function pushUndo(label){undoStack.push({label,snap:snapshot()});if(undoStack.length>30)undoStack.shift();showUndoBar(label);}
function undo(){const u=undoStack.pop();if(!u){toast('Nothing to undo');return;}
  const s=JSON.parse(u.snap);state.games=s.games;state.cards=s.cards;state.todos=s.todos;
  save();renderBoard();renderTodos();renderNow();hideUndoBar();toast('Undone: '+u.label);}
function showUndoBar(label){const b=$('#undoBar');if(!b)return;b.querySelector('.ul').textContent=label;b.classList.add('show');
  clearTimeout(undoTimer);undoTimer=setTimeout(hideUndoBar,7000);}
function hideUndoBar(){const b=$('#undoBar');if(b)b.classList.remove('show');}
$('#undoBtn').onclick=e=>{e.stopPropagation();undo();};
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'){
    const t=e.target;if(t&&t.matches&&t.matches('input[type=text],textarea'))return; // let fields undo their own typing
    e.preventDefault();undo();}});

/* image cleanup: snips are only removed once nothing (including Undo history) points at them */
async function tbgGcImages(){
  try{const used=new Set();
    const add=c=>{(c.images||[]).forEach(i=>used.add(i));(c.items||[]).forEach(it=>(it.images||[]).forEach(i=>used.add(i)));};
    state.cards.forEach(add);state.games.forEach(g=>{if(g.cover)used.add(g.cover);});
    undoStack.forEach(u=>{(u.snap.match(/"i[a-z0-9]{8,}"/g)||[]).forEach(m=>used.add(m.slice(1,-1)));});
    const keys=await idb('images','readonly',s=>s.getAllKeys());const recent=Date.now()-10*60000;
    for(const id of keys||[]){if(used.has(id))continue;const t=parseInt(String(id).slice(1,-5),36);if(t>recent)continue;
      await delImage(id);if(typeof cloudDropImage==='function')cloudDropImage(id);
      const u=thumbCache.get(id);if(u){URL.revokeObjectURL(u);thumbCache.delete(id);}}}catch(e){}}
setInterval(tbgGcImages,15*60000);

/* ---------------- Backups, export, import ---------------- */
let userDir=null;
async function backupDir(){if(!userDir)userDir=await ipcRenderer.invoke('get-userdata');const d=xpath.join(userDir,'backups');xfs.mkdirSync(d,{recursive:true});return d;}
async function dailyBackup(force){
  try{const d=await backupDir();const day=new Date().toISOString().slice(0,10);const f=xpath.join(d,`left-off-${day}.json`);
    if(!force&&xfs.existsSync(f))return;
    xfs.writeFileSync(f,JSON.stringify({app:'Left Off',kind:'backup',at:new Date().toISOString(),state}));
    const all=xfs.readdirSync(d).filter(n=>/^left-off-\d{4}-\d\d-\d\d\.json$/.test(n)).sort();
    while(all.length>14){xfs.unlinkSync(xpath.join(d,all.shift()));}
    renderDataUI();}catch(e){}}
setInterval(()=>dailyBackup(false),60*60000);
const b64=async blob=>Buffer.from(await blob.arrayBuffer()).toString('base64');
async function exportAll(){
  const f=await ipcRenderer.invoke('save-dialog',{title:'Export Left Off data',defaultPath:`Left Off export ${new Date().toISOString().slice(0,10)}.json`});
  if(!f)return;
  const keys=await idb('images','readonly',s=>s.getAllKeys());const images=[];
  for(const id of keys||[]){const r=await idb('images','readonly',s=>s.get(id));if(r)images.push({id,w:r.w,h:r.h,full:await b64(r.full),thumb:await b64(r.thumb)});}
  xfs.writeFileSync(f,JSON.stringify({app:'Left Off',kind:'export',v:1,at:new Date().toISOString(),state,images}));
  toast('Exported '+state.cards.length+' cards');}
let pendingImport=null;
async function importAll(){const b=$('#impBtn');
  if(pendingImport){const d=pendingImport;pendingImport=null;await applyImport(d);return;}
  const f=await ipcRenderer.invoke('open-dialog',{title:'Import Left Off data or a backup',defaultPath:await backupDir()});
  if(!f)return;let data;
  try{data=JSON.parse(xfs.readFileSync(f,'utf8'));}catch(e){toast('That file could not be read');return;}
  if(!data||!data.state||!Array.isArray(data.state.cards)){toast('Not a Left Off file');return;}
  pendingImport=data;b.textContent='Click again to replace your data with “'+xpath.basename(f)+'”';
  setTimeout(()=>{if(pendingImport===data){pendingImport=null;b.textContent='Import / restore…';}},8000);}
async function applyImport(data){
  await dailyBackup(true); // safety copy of what you have now
  for(const im of data.images||[]){try{await putImage({id:im.id,w:im.w,h:im.h,full:new Blob([Buffer.from(im.full,'base64')],{type:'image/webp'}),thumb:new Blob([Buffer.from(im.thumb,'base64')],{type:'image/webp'})});}catch(e){}}
  Object.keys(state).forEach(k=>delete state[k]);Object.assign(state,data.state); // so the save-on-reload keeps the imported data
  flushSave();location.reload();}
function renderDataUI(){const el=$('#backupInfo');if(!el||!userDir)return;
  try{const d=xpath.join(userDir,'backups');const n=xfs.existsSync(d)?xfs.readdirSync(d).filter(x=>x.endsWith('.json')).length:0;
    el.textContent=`Automatic daily backup · ${n} kept (last 14 days)`;}catch(e){}}
$('#expBtn').onclick=exportAll;
$('#impBtn').onclick=importAll;
$('#bkOpen').onclick=async()=>ipcRenderer.send('open-path',await backupDir());

/* ---------------- Ctrl+F search ---------------- */
function openSearch(){if(document.body.classList.contains('searching')){$('#searchIn').focus();return;}
  document.body.classList.add('searching');$('#searchOv').classList.add('show');interactive(true);const i=$('#searchIn');i.value='';renderSearch('');setTimeout(()=>i.focus(),30);}
function closeSearch(){document.body.classList.remove('searching');$('#searchOv').classList.remove('show');$('#searchIn').blur();interactive(curTab!=='clock');}
function hit(text,q){return text&&text.toLowerCase().includes(q);}
function snippet(text,q){const i=text.toLowerCase().indexOf(q);const a=Math.max(0,i-24);return (a?'…':'')+text.slice(a,i+q.length+40)+(i+q.length+40<text.length?'…':'');}
function renderSearch(q){const box=$('#searchRes');box.textContent='';q=q.trim().toLowerCase();$('#searchOv').classList.toggle('empty',!q);
  if(q.length<2){box.innerHTML='<div class="sr-empty">Type to search cards, steps, notes, links and lists</div>';return;}
  const res=[];const gname=id=>(state.games.find(g=>g.id===id)||{}).name||'';
  state.cards.forEach(c=>{
    const where=`${gname(c.gameId)} · ${colName(c.col)}`;
    if(hit(c.title,q))res.push({kind:'Card',text:c.title,where,go:{c}});
    if(hit(c.note,q))res.push({kind:"Where I'm at",text:snippet(c.note,q),where:where+' · '+c.title,go:{c}});
    (c.links||[]).forEach(L=>{if(hit(L.title,q)||hit(L.url,q))res.push({kind:'Link',text:L.title||L.url,where:where+' · '+c.title,go:{c}});});
    items(c).forEach(it=>{
      if(hit(it.text,q))res.push({kind:'Step',text:it.text,where:where+' · '+c.title,go:{c,it}});
      if(hit(it.notes,q))res.push({kind:'Step note',text:snippet(it.notes,q),where:where+' · '+it.text,go:{c,it}});
      (it.links||[]).forEach(L=>{if(hit(L.title,q)||hit(L.url,q))res.push({kind:'Link',text:L.title||L.url,where:where+' · '+it.text,go:{c,it}});});});});
  state.todos.forEach(t=>{if(hit(t.text,q))res.push({kind:'Checklist',text:t.text,where:'Clock tab',go:{tab:'clock'}});});
  state.alarms.forEach(a=>{if(hit(a.label,q)||hit(a.notes,q))res.push({kind:'Alarm',text:a.label+(a.notes?' — '+a.notes:''),where:'Alarms',go:{tab:'alarms'}});});
  if(!res.length){box.innerHTML='<div class="sr-empty">No matches</div>';return;}
  res.slice(0,60).forEach(r=>{const d=document.createElement('button');d.className='sr';
    d.innerHTML='<span class="sr-k"></span><span class="sr-t"></span><span class="sr-w"></span>';
    d.querySelector('.sr-k').textContent=r.kind;d.querySelector('.sr-t').textContent=r.text;d.querySelector('.sr-w').textContent=r.where;
    d.onclick=()=>jumpTo(r.go);box.appendChild(d);});}
function jumpTo(go){closeSearch();
  if(go.tab){show(go.tab);return;}
  const c=go.c;state.currentGame=c.gameId;state.boardCol=c.col;openCard=c.id;if(go.it){openItems.add(go.it.id);activeItem=go.it.id;}
  show('board');renderBoard();
  setTimeout(()=>{const el=$('.bcard.open');if(el)el.scrollIntoView({block:'start',behavior:'smooth'});},60);}
$('#searchIn').oninput=e=>renderSearch(e.target.value);
$('#searchIn').onkeydown=e=>{if(e.key==='Escape')closeSearch();if(e.key==='Enter'){const f=$('#searchRes .sr');if(f)f.click();}};
$('#searchOv').addEventListener('pointerdown',e=>{if(e.target.id==='searchOv')closeSearch();});
$('#searchBtn').onmousedown=e=>e.preventDefault(); // keep focus in the box so the click toggles cleanly
$('#searchBtn').onclick=()=>document.body.classList.contains('searching')?closeSearch():openSearch();
$('#searchIn').addEventListener('blur',()=>setTimeout(()=>{const i=$('#searchIn');
  if(document.body.classList.contains('searching')&&!i.value.trim()&&document.activeElement!==i)closeSearch();},120));
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();openSearch();}
  else if(e.key==='Escape'&&$('#searchOv').classList.contains('show'))closeSearch();});

/* ---------------- Welcome-back recap: "Left off 3 days ago" ---------------- */
const RECAP_GAP=4*3600000;const recapSeen={};const recapDismissed=new Set();
function daysAgoText(t){const d=Date.now()-t;const days=Math.floor(d/86400000);
  if(days>=2)return days+' days ago';if(days===1)return 'yesterday';const h=Math.floor(d/3600000);if(h<1)return 'just now';return h+(h===1?' hour ago':' hours ago');}
function renderRecap(g){const box=$('#recap');if(!box)return;box.textContent='';box.style.display='none';if(!g)return;
  if(!(g.id in recapSeen))recapSeen[g.id]=g.updated||0;            // activity as it was when you came back
  if((g.updated||0)>recapSeen[g.id]+60000)recapDismissed.add(g.id);  // you've already picked it back up
  const forced=typeof recapForce!=='undefined'&&recapForce.has(g.id);   // game just started, or the left-off chip was clicked
  const last=(g.leftOff&&g.leftOff.at)||recapSeen[g.id];
  if(!forced&&(!recapSeen[g.id]||Date.now()-recapSeen[g.id]<RECAP_GAP||recapDismissed.has(g.id)))return;
  const c=(typeof leftOffCard==='function'&&leftOffCard(g))||state.cards.filter(x=>x.gameId===g.id&&x.col==='todo').sort((a,b)=>b.updated-a.updated)[0];
  box.style.display='';box.style.setProperty('--gc',g.color||'var(--accent)');
  const pr=c?progress(c):null;
  box.innerHTML=`<div class="rc-top"><span class="rc-k">Welcome back</span><button class="icon-btn rc-x" title="Dismiss">✕</button></div>
    <div class="rc-when">Left off <b></b></div>${g.leftOff&&!g.leftOff.cid&&g.leftOff.text?'<div class="rc-where rc-free"><span>📝</span><span class="rc-ft"></span></div>':''}
    ${c?`<div class="rc-card"></div>${c.note?'<div class="rc-where"><span>📍</span><span class="rc-wt"></span></div>':''}${pr&&pr.next?'<div class="rc-next"><button class="rc-tick" title="Mark this step done">✓</button><span>Next: <b></b></span></div>':''}<div class="rc-links"></div>
    <button class="btn rc-go">Continue →</button>`:'<div class="rc-card">No card in Now — pick one to start.</div>'}`;
  box.querySelector('.rc-when b').textContent=last?daysAgoText(last):'last time';
  if(box.querySelector('.rc-ft'))box.querySelector('.rc-ft').textContent=g.leftOff.text;
  if(g.cover){const im=document.createElement('img');im.className='rc-cover';setThumb(im,g.cover);box.prepend(im);}
  if(c){box.querySelector('.rc-card').textContent=c.title;
    if(c.note)box.querySelector('.rc-wt').textContent=c.note;
    if(pr&&pr.next){box.querySelector('.rc-next b').textContent=pr.next.text;
      box.querySelector('.rc-tick').onclick=()=>{if(typeof pushUndo==='function')pushUndo('Step checked');pr.next.done=true;touch(c);
        if(typeof recapForce!=='undefined')recapForce.add(g.id);save();renderBoard();toast('✓ '+pr.next.text);};}
    const links=[...(pr&&pr.next?(pr.next.links||[]):[]),...(c.links||[])].slice(0,2);links.forEach(L=>box.querySelector('.rc-links').appendChild(linkChip(L)));
    box.querySelector('.rc-go').onclick=()=>{recapDismissed.add(g.id);if(typeof recapForce!=='undefined')recapForce.delete(g.id);state.boardCol=c.col;openCard=c.id;if(pr&&pr.next){openItems.add(pr.next.id);activeItem=pr.next.id;}renderBoard();};}
  box.querySelector('.rc-x').onclick=()=>{recapDismissed.add(g.id);if(typeof recapForce!=='undefined')recapForce.delete(g.id);renderBoard();};}

/* ---------------- Save your place ---------------- */
let placeThen=null;
let placeGameId=null;   // set when a game closes, so the prompt uses that game without switching the board
function placeGame(){return (placeGameId&&state.games.find(x=>x.id===placeGameId))||curGame();}
function placeCard(){const g=placeGame();if(!g)return null;
  if(placeGameId)return (typeof leftOffCard==='function'&&leftOffCard(g))||state.cards.find(c=>c.gameId===g.id&&c.col==='now')||null;
  return (openCard&&state.cards.find(c=>c.id===openCard&&c.gameId===g.id))||state.cards.find(c=>c.gameId===g.id&&c.col==='now')||null;}
const PLACE_NOTE='__note';let placeWasCompact=false;   // "just a note": saved on the game, no card touched
function savePlacePrompt(reason,then){
  const c=placeCard(),g0=placeGame();
  if(state.askPlace===false||!g0||(!c&&reason!=='game')){placeGameId=null;then&&then();return;}
  placeThen=then||null;const ov=$('#placeOv');const g=g0;
  ov.querySelector('.pl-sub').textContent=c?`${g.name} · ${c.title}`:g.name;
  ov.querySelector('.pl-why').textContent=reason==='game'?g.name+' closed':reason==='quit'?'Before you go':reason==='timer'?'Timer’s done':'Quick note before you minimize';
  ov.querySelector('.pl-h').textContent=reason==='game'?'📍 Where did you leave off?':'📍 Save your place?';
  // which card: everything in Now (plus the open card), the likely one first
  const opts=c?[c,...state.cards.filter(x=>x.gameId===g.id&&x.col==='now'&&x!==c)]:[];
  const sel=$('#placeCard');sel.textContent='';opts.forEach(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=x.title;sel.appendChild(o);});
  const on=document.createElement('option');on.value=PLACE_NOTE;on.textContent='📝 Just a note (no card)';sel.appendChild(on);
  sel.style.display='';
  const i=$('#placeIn'),ph0=i.dataset.ph||(i.dataset.ph=i.placeholder);
  const mapName=typeof gw2LastMap!=='undefined'&&gw2LastMap&&g&&typeof isGw2Game==='function'&&isGw2Game(g)?gw2LastMap:'';
  const pick=v=>{ov.dataset.cid=v;const sub=ov.querySelector('.pl-sub');
    if(v===PLACE_NOTE){const lo=g.leftOff&&!g.leftOff.cid?g.leftOff.text:'';i.value=lo||'';i.placeholder=mapName?'e.g. Hero points around '+mapName:'Anything — what you were doing, where you were';sub.textContent=g.name+' · note';}
    else{const x=state.cards.find(y=>y.id===v);i.value=x&&x.note||'';i.placeholder=ph0;sub.textContent=`${g.name} · ${x?x.title:''}`;}};
  sel.onchange=()=>{pick(sel.value);i.focus();};
  // collapsed widget: open it up for the question, fold it back afterwards
  placeWasCompact=document.body.classList.contains('compact');if(placeWasCompact)ipcRenderer.send('toggle-compact');
  sel.value=c?c.id:PLACE_NOTE;pick(sel.value);ov.classList.add('show');interactive(true);ipcRenderer.send('set-front',true,'Where did you leave off? prompt');
  setTimeout(()=>{i.focus();i.select();},40);}
function closePlace(saveIt){const ov=$('#placeOv');if(!ov.classList.contains('show'))return;
  if(saveIt){const v=$('#placeIn').value.trim();
    if(ov.dataset.cid===PLACE_NOTE){const g=placeGame();
      if(g&&v){g.leftOff={cid:null,text:v,at:Date.now()};g.updated=Date.now();flushSave();renderBoard();if(typeof updateChip==='function')updateChip();toast('📍 Note saved');}}
    const c=state.cards.find(x=>x.id===ov.dataset.cid);
    if(c){const g=state.games.find(x=>x.id===c.gameId);
      if(v!==c.note){c.note=v;touch(c);}
      if(g&&v)g.leftOff={cid:c.id,text:v,at:Date.now()};
      flushSave();renderBoard();if(typeof updateChip==='function')updateChip();toast('📍 Place saved');}}
  ov.classList.remove('show');ipcRenderer.send('set-front',false);interactive(curTab!=='clock');
  placeGameId=null;if(placeWasCompact){placeWasCompact=false;ipcRenderer.send('toggle-compact');}const t=placeThen;placeThen=null;if(t)t();}
$('#placeSave').onclick=()=>closePlace(true);$('#placeSkip').onclick=()=>closePlace(false);
$('#placeIn').onkeydown=e=>{if(e.key==='Enter')closePlace(true);if(e.key==='Escape')closePlace(false);};
ipcRenderer.on('request-quit',()=>savePlacePrompt('quit',()=>{flushSave();ipcRenderer.send('quit-now');}));

/* ---------------- Wax-seal stamp on completion ---------------- */
function stampSeal(){
  if(state.celebrate===false)return;
  if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const s=$('#stamp');s.classList.remove('go');void s.offsetWidth;s.classList.add('go');}

/* ---------------- Repeating cards ---------------- */
const WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function boundaryOn(day,rep){const [h,m]=(rep.time||'00:00').split(':').map(Number);const d=new Date(day);d.setHours(h,m,0,0);return d;}
function dayOk(d,rep){return rep.type==='daily'||(rep.type==='weekly'&&d.getDay()===+rep.day)||(rep.type==='custom'&&rep.days&&rep.days[d.getDay()]);}
function lastBoundary(rep,now=new Date()){for(let i=0;i<8;i++){const day=new Date(now);day.setDate(now.getDate()-i);const b=boundaryOn(day,rep);if(b<=now&&dayOk(b,rep))return b.getTime();}return 0;}
function nextBoundary(rep,now=new Date()){for(let i=0;i<9;i++){const day=new Date(now);day.setDate(now.getDate()+i);const b=boundaryOn(day,rep);if(b>now&&dayOk(b,rep))return b;}return null;}
function checkRepeats(){let n=0;const names=[];
  state.cards.forEach(c=>{const r=c.repeat;if(!r||!r.type||c.col==='archive')return;
    if(r.type==='custom'&&!(r.days||[]).some(Boolean))return;
    const b=lastBoundary(r);if(!b||b<=(r.last||0))return;
    r.last=b;items(c).forEach(it=>it.done=false);c.col=r.to||'todo';touch(c);n++;names.push(c.title);
    if(r.notify&&Date.now()-b<3*3600e3&&typeof nudge==='function'&&!document.documentElement.classList.contains('android')&&!document.body.classList.contains('android')){
      const its=items(c);setTimeout(()=>nudge(c.title+' is back in '+(c.col==='now'?'Now':'To do'),its.length?its.length+' step'+(its.length>1?'s':'')+'\n'+its.slice(0,4).map(i=>'• '+i.text).join('\n'):'',{card:c.id}),300);}});
  if(n){save();renderBoard();toast('🔁 Reset: '+names.slice(0,2).join(', ')+(n>2?` +${n-2}`:''));}}
/* a heads-up before a repeating card resets, only while it isn't finished (repeat.remind = minutes before) */
function checkReminders(){const now=Date.now();
  state.cards.forEach(c=>{const r=c.repeat;if(!r||!r.type||!(r.remind>0)||c.col==='done'||c.col==='archive')return;
    const nb=nextBoundary(r);if(!nb)return;const end=nb.getTime(),start=end-r.remind*60000;if(now<start||now>=end)return;
    const k='lo_rem_'+c.id;let seen='';try{seen=localStorage.getItem(k)||'';}catch(e){}if(seen===String(end))return;
    try{localStorage.setItem(k,String(end));}catch(e){}
    const its=items(c),left=its.filter(i=>!i.done);if(its.length&&!left.length)return;
    const mins=Math.max(1,Math.ceil((end-now)/60000));
    (typeof nudge==='function'?(t,b,l)=>nudge(t,b,l):(t,b,l)=>fireRing(state.clock24?nowHM():to12(nowHM()),t,state.defaultAlarmSound,b,l))(`${c.title} resets in ${mins} min`,left.length?left.length+' step'+(left.length>1?'s':'')+' left:\n'+left.slice(0,4).map(i=>'• '+i.text).join('\n'):'',{card:c.id});});}
function parseTypedTime(v,pm,h24){v=String(v).trim().toLowerCase();const suf=/p/.test(v)?'p':/a/.test(v)?'a':'';
  const d=v.replace(/[^0-9]/g,'');if(!d||d.length>4)return null;
  let h,m;if(d.length<=2){h=+d;m=0;}else{h=+d.slice(0,d.length-2);m=+d.slice(-2);}
  if(m>59)return null;
  if(h>=1&&h<=12&&(suf||!h24)){const isPm=suf?suf==='p':pm;h=(h%12)+(isPm?12:0);}
  else if(suf||h>23)return null;   // 0–23 with no a/p is read as 24-hour (1430 → 2:30 PM)
  return `${pad(h)}:${pad(m)}`;}
function repLabel(r){if(!r||!r.type)return '';const t=state.clock24?r.time:to12(r.time||'00:00');
  if(r.type==='daily')return 'Daily at '+t;if(r.type==='weekly')return WD[+r.day]+'s at '+t;
  const ds=WD.filter((_,i)=>(r.days||[])[i]);return (ds.length?ds.join(' '):'Pick days')+' at '+t;}
function renderRepeat(c,box){if(!box)return;const r=c.repeat||{type:''};
  const nb=r.type?nextBoundary(r):null;
  box.innerHTML=`<div class="csec csec-rep"><div class="csec-h">🔁 Repeats ${r.type?`<span class="rep-next"></span>`:''}</div>
    <div class="rep-row"><select class="rep-type"><option value="">Never</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="custom">Custom days</option></select>
      <input type="text" class="rep-time" inputmode="numeric" maxlength="7" placeholder="9:00" title="Type the time, like 255 for 2:55"><button class="rep-ap" type="button" title="AM or PM"></button><select class="rep-to" title="Goes back to"><option value="todo">→ To do</option><option value="now">→ Now</option></select></div>
    <div class="rep-row rep-notify-row"><span>🔔 Notify me when it comes back</span><label class="switch"><input type="checkbox" class="rep-notify"><span class="slider"></span></label></div>
    <div class="rep-row rep-rem-row"><select class="rep-rem" title="Ring before the reset if the card isn't finished"><option value="0">No reminder</option><option value="15">Remind 15 min before</option><option value="30">Remind 30 min before</option><option value="60">Remind 1 hour before</option></select></div>
    <div class="rep-row rep-week"></div>
    <div class="rep-hint">At reset, every step is unchecked and the card moves back. "Notify" sends a notification at that moment; a reminder before the reset goes off only if the card isn't done yet.</div></div>`;
  const T=box.querySelector('.rep-type'),tm=box.querySelector('.rep-time'),to=box.querySelector('.rep-to'),wk=box.querySelector('.rep-week');
  const ap=box.querySelector('.rep-ap');T.value=r.type||'';to.value=r.to||'todo';tm.disabled=to.disabled=ap.disabled=!r.type;
  const rem=box.querySelector('.rep-rem');rem.value=String([15,30,60].includes(+r.remind)?+r.remind:0);if(!r.type)box.querySelector('.rep-rem-row').remove();else rem.onchange=()=>upd({remind:+rem.value});
  const nt=box.querySelector('.rep-notify');if(!r.type)box.querySelector('.rep-notify-row').remove();else{nt.checked=!!r.notify;nt.onchange=()=>upd({notify:nt.checked});}
  const cur=r.time||'09:00';let [ch,cm]=cur.split(':').map(Number);
  function showTime(){if(state.clock24){tm.value=`${pad(ch)}:${pad(cm)}`;ap.style.display='none';}
    else{tm.value=`${ch%12||12}:${pad(cm)}`;ap.textContent=ch>=12?'PM':'AM';}}
  showTime();
  if(r.type&&nb){const tm2=new Date();tm2.setDate(tm2.getDate()+1);var dayTxt=nb.toDateString()===new Date().toDateString()?'today':nb.toDateString()===tm2.toDateString()?'tomorrow':WD[nb.getDay()];}
  if(r.type&&nb)box.querySelector('.rep-next').textContent='· next '+dayTxt+' '+(state.clock24?`${pad(nb.getHours())}:${pad(nb.getMinutes())}`:to12(`${pad(nb.getHours())}:${pad(nb.getMinutes())}`));
  if(r.type==='weekly'){const s=document.createElement('select');WD.forEach((d,i)=>{const o=document.createElement('option');o.value=i;o.textContent='on '+d;s.appendChild(o);});
    s.value=r.day??2;s.onchange=()=>upd({day:+s.value});wk.appendChild(s);}
  if(r.type==='custom'){const days=r.days||[false,false,false,false,false,false,false];
    WD.forEach((d,i)=>{const b=document.createElement('button');b.textContent=d.slice(0,2);b.className='rep-d'+(days[i]?' on':'');
      b.onclick=()=>{const nd=[...days];nd[i]=!nd[i];upd({days:nd});};wk.appendChild(b);});}
  if(!r.type)wk.remove();
  function upd(ch){const nr={...(c.repeat||{}),...ch};
    if(!nr.type){delete c.repeat;}else{nr.time=nr.time||'09:00';nr.to=nr.to||'todo';if(nr.type==='weekly'&&nr.day==null)nr.day=new Date().getDay();
      if(nr.type==='custom'&&!nr.days)nr.days=[false,false,false,false,false,false,false];
      nr.last=lastBoundary(nr)||Date.now();c.repeat=nr;}  // start counting from now: no instant reset
    touch(c);save();renderBoard();}
  T.onchange=()=>upd({type:T.value});
  // type the whole time: 255 → 2:55, 1030 → 10:30, 9 → 9:00, 255p → 2:55 PM; the AM/PM button keeps its choice
  tm.onfocus=()=>setTimeout(()=>tm.select(),0);
  tm.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();tm.blur();}else if(e.key==='Escape'){showTime();tm.blur();}};
  tm.onchange=()=>{const t=parseTypedTime(tm.value,ch>=12,state.clock24);if(!t){showTime();return;}upd({time:t});};
  ap.onclick=()=>{upd({time:`${pad((ch+12)%24)}:${pad(cm)}`});};to.onchange=()=>upd({to:to.value});}

/* ---------------- settings toggles + start-up ---------------- */
if(state.askPlace===undefined)state.askPlace=true;
if(state.celebrate===undefined)state.celebrate=true;
$('#askPlace').checked=state.askPlace;$('#askPlace').onchange=e=>{state.askPlace=e.target.checked;save();};
$('#celebrate').checked=state.celebrate;$('#celebrate').onchange=e=>{state.celebrate=e.target.checked;save();if(e.target.checked)stampSeal();};
function extrasInit(){checkRepeats();dailyBackup(false).then(renderDataUI);setTimeout(tbgGcImages,60000);}

// ---- top strip: mini clock + game when scrolled ----
function tsUpdate(){const d=new Date();let h=d.getHours(),ap='';const m=String(d.getMinutes()).padStart(2,'0');
  if(!state.clock24){ap=h>=12?'PM':'AM';h=h%12||12;}
  const c=document.getElementById('tsClock');if(c)c.innerHTML=(state.clock24?String(h).padStart(2,'0'):h)+':'+m+(ap?'<small>'+ap+'</small>':'');
  const g=(state.games||[]).find(x=>x.id===state.currentGame);const t=document.getElementById('tsGame');
  if(t)t.textContent=(typeof curTab!=='undefined'&&curTab==='board'&&g)?'· '+g.name:'';}
(function(){const sc=document.querySelector('main .scroll');if(!sc)return;
  let raf=0;const on=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;const t=sc.scrollTop,p=Math.min(Math.max(t/60,0),1);
    const b=document.body.style;b.setProperty('--sp',p.toFixed(3));b.setProperty('--st',Math.min(t,60).toFixed(1));
    document.body.classList.toggle('scrolled',t>36);tsUpdate();});};
  sc.addEventListener('scroll',on,{passive:true});document.querySelectorAll('.nav button').forEach(b=>b.addEventListener('click',()=>setTimeout(on,0)));
  setInterval(tsUpdate,10000);on();})();
