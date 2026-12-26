"use strict";
/* =====================================================================
   Game boards — one Kanban board per game (To do / Now / Done)
   Cards hold a title, a "left off at" note, pasted snips, and links.
   Snips live in IndexedDB ('images' store) as a compressed full image + thumbnail.
   ===================================================================== */
const COLS=[['todo','To do'],['now','Now'],['done','Done'],['archive','Archive']];
const GSTAT=[['playing','Active'],['backlog','Backlog'],['paused','Paused'],['finished','Finished']];
if(!Array.isArray(state.games))state.games=[];
if(!Array.isArray(state.cards))state.cards=[];
if(!state.boardCol)state.boardCol='now';
let openCard=null;          // id of the expanded card
let gamePanel=null;         // null | 'new' | 'edit'
let armed=null;             // two-click delete confirmation key
const openItems=new Set();  // expanded checklist steps (this PC only)
let activeItem=null;        // step that Ctrl+V attaches to
let focusAfter=null;        // selector to focus after the next render
const thumbCache=new Map(); // image id -> object URL

const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const colName=k=>(COLS.find(c=>c[0]===k)||['',''])[1];
function curGame(){let g=state.games.find(g=>g.id===state.currentGame);
  if(!g&&state.games.length){g=state.games[0];state.currentGame=g.id;}return g||null;}
function ensureGame(){if(!state.games.length){const g={id:uid(),name:'General',status:'playing',updated:Date.now()};
  state.games.push(g);state.currentGame=g.id;save();}return curGame();}
function touch(c){c.updated=Date.now();const g=state.games.find(g=>g.id===c.gameId);if(g)g.updated=c.updated;}
function ago(t){const s=(Date.now()-t)/1000;if(s<60)return 'just now';if(s<3600)return Math.floor(s/60)+'m ago';
  if(s<86400)return Math.floor(s/3600)+'h ago';if(s<86400*14)return Math.floor(s/86400)+'d ago';return Math.floor(s/604800)+'w ago';}
function syncGames(){ipcRenderer.send('games-sync',{games:state.games.map(g=>({id:g.id,name:g.name,status:g.status})),
  current:state.currentGame,accent:state.accent,
  onAccent:typeof onColor==='function'?onColor(state.accent):null,
  cards:state.cards.filter(c=>c.col!=='done').map(c=>({id:c.id,gameId:c.gameId,title:c.title,items:items(c).filter(i=>!i.done).map(i=>({id:i.id,text:i.text}))})),
  theme:(()=>{const t=typeof curTheme==='function'?curTheme():null;return t?{bg:t.bg,text:t.text,muted:t.muted,border:t.border,panel2:t.panel2,menu:t.menu,steps:t.steps}:null;})()});}
function arm(key,btn,label){if(armed===key){armed=null;return true;}armed=key;btn.textContent=label;
  setTimeout(()=>{if(armed===key){armed=null;renderBoard();}},2500);return false;}

/* ---------- image storage ---------- */
function idb(store,mode,fn){return new Promise((res,rej)=>{const t=db.transaction(store,mode);const r=fn(t.objectStore(store));
  t.oncomplete=()=>res(r?r.result:undefined);t.onerror=()=>rej(t.error);});}
const putImage=rec=>idb('images','readwrite',s=>s.put(rec));
const delImage=id=>idb('images','readwrite',s=>s.delete(id));
async function getImage(id){const r=await idb('images','readonly',s=>s.get(id));
  return r||(typeof cloudGetImage==='function'?await cloudGetImage(id):null);} // pull snips added on another PC
async function encode(bmp,max,q){const sc=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const w=Math.max(1,Math.round(bmp.width*sc)),h=Math.max(1,Math.round(bmp.height*sc));
  const c=new OffscreenCanvas(w,h);const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(bmp,0,0,w,h);
  return {blob:await c.convertToBlob({type:'image/webp',quality:q}),w,h};}
async function storeImage(blob){const bmp=await createImageBitmap(blob);
  const full=await encode(bmp,2560,0.9),th=await encode(bmp,360,0.75);bmp.close&&bmp.close();
  const id='i'+uid();const rec={id,full:full.blob,thumb:th.blob,w:full.w,h:full.h};await putImage(rec);
  if(typeof cloudPutImage==='function')cloudPutImage(rec);return id;}
async function thumbURL(id){if(thumbCache.has(id))return thumbCache.get(id);const r=await getImage(id);if(!r)return '';
  const u=URL.createObjectURL(r.thumb);thumbCache.set(id,u);return u;}
function setThumb(img,id){thumbURL(id).then(u=>{if(u)img.src=u;});}
async function dropImage(id){return; // deferred: unreferenced snips are removed later by tbgGcImages(), so Undo can restore them
  try{await delImage(id);}catch(e){}if(typeof cloudDropImage==='function')cloudDropImage(id);const u=thumbCache.get(id);if(u){URL.revokeObjectURL(u);thumbCache.delete(id);}}
async function viewImage(id){const r=await getImage(id);if(!r)return;
  ipcRenderer.send('open-image',{buf:new Uint8Array(await r.full.arrayBuffer()),w:r.w,h:r.h});}

/* ---------- links ---------- */
const isUrl=s=>/^https?:\/\/\S+$/i.test((s||'').trim());
function parseYT(url){try{const u=new URL(url);const h=u.hostname.replace(/^(www|m|music)\./,'');let id=null;
  if(h==='youtu.be')id=u.pathname.slice(1).split('/')[0];
  else if(h==='youtube.com'){if(u.pathname==='/watch')id=u.searchParams.get('v');
    else{const m=u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{6,})/);if(m)id=m[2];}}
  if(!id)return null;const t=u.searchParams.get('t')||u.searchParams.get('start')||'';let sec=0;
  if(/^\d+s?$/.test(t))sec=parseInt(t,10);
  else{const m=t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);if(m)sec=(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0);}
  return {id,t:sec};}catch(e){return null;}}
const fmtT=s=>s>=3600?`${Math.floor(s/3600)}:${pad(Math.floor(s%3600/60))}:${pad(s%60)}`:`${Math.floor(s/60)}:${pad(s%60)}`;
async function addLink(card,url,target){url=url.trim();let host;try{host=new URL(url).hostname.replace(/^www\./,'');}catch(e){toast('Not a valid link');return;}
  target=target||card;target.links=target.links||[];
  const yt=parseYT(url);const L={id:uid(),url,title:'',site:yt?'YouTube':host,yt:yt?yt.id:null,t:yt?yt.t:0};
  target.links.push(L);touch(card);save();renderBoard();
  try{const m=await ipcRenderer.invoke('link-meta',url);
    if(m){if(m.title)L.title=m.title;if(m.site)L.site=m.site;
      if(target===card&&card.autoTitle&&m.title){card.title=m.title;card.autoTitle=false;}
      if(target!==card&&target.autoTitle&&m.title){target.text=m.title;target.autoTitle=false;}
      touch(card);save();renderBoard(true);}}catch(e){}
  if(typeof maybeAutoRecipe==='function')maybeAutoRecipe(card,target,L);}
const items=c=>(c.items||(c.items=[]));
const progress=c=>{const it=items(c);return {done:it.filter(i=>i.done).length,total:it.length,next:it.find(i=>!i.done)};};
const openUrl=u=>ipcRenderer.send('open-url',u);

/* ---------- cards ---------- */
function newCard(title,col,gameId){const g=(gameId&&state.games.find(x=>x.id===gameId))||ensureGame();
  const c={id:uid(),gameId:g.id,title:title||'Untitled',col:col||'todo',note:'',images:[],links:[],created:Date.now(),updated:Date.now()};
  state.cards.push(c);touch(c);save();return c;}
async function deleteCard(c,quiet){if(!quiet&&typeof pushUndo==='function')pushUndo('Card deleted');for(const id of c.images)await dropImage(id);for(const it of items(c))for(const id of (it.images||[]))await dropImage(id);state.cards=state.cards.filter(x=>x.id!==c.id);
  if(openCard===c.id)openCard=null;save();renderBoard();}
function moveCard(c,col,quiet){if(c.col===col)return;
  if(!quiet&&typeof pushUndo==='function')pushUndo('Moved to '+colName(col));
  const wasDone=c.col==='done';c.col=col;touch(c);
  if(col==='done'&&!wasDone&&typeof stampSeal==='function')stampSeal();
  // keep Done ordered by completion; others append to the end
  state.cards=state.cards.filter(x=>x!==c);state.cards.push(c);save();renderBoard();}
async function attachFiles(files){const imgs=[...files].filter(f=>f.type.startsWith('image/'));if(!imgs.length)return false;
  let card=openCard&&state.cards.find(c=>c.id===openCard);
  const step=card&&stepTarget(card);
  if(step){step.images=step.images||[];for(const f of imgs){try{step.images.push(await storeImage(f));}catch(e){toast('Could not read image');}}
    touch(card);save();renderBoard();toast('Snip attached to step');return true;}
  if(!card){const inp=$('#cardInput');const t=inp.value.trim();inp.value='';
    card=newCard(t||('Snip '+new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})),state.boardCol);openCard=card.id;}
  for(const f of imgs){try{card.images.push(await storeImage(f));}catch(e){toast('Could not read image');}}
  touch(card);save();renderBoard();toast(imgs.length>1?`${imgs.length} snips attached`:'Snip attached');return true;}

/* ---------- rendering ---------- */
function gameOptions(sel){const byStat={};state.games.forEach(g=>(byStat[g.status]=byStat[g.status]||[]).push(g));
  let h='';GSTAT.forEach(([k,l])=>{const arr=(byStat[k]||[]).sort((a,b)=>b.updated-a.updated);if(!arr.length)return;
    h+=`<optgroup label="${l}">`+arr.map(g=>`<option value="${g.id}" ${g.id===sel?'selected':''}>${esc(g.name)}</option>`).join('')+'</optgroup>';});
  return h;}
function linkChip(L){const a=document.createElement('span');a.className='lchip';a.dataset.lid=L.id;a.title=L.url;
  a.innerHTML=`<span class="li">${L.yt?'▶':'🔗'}</span><span class="lt"></span>${L.t?`<span class="lts">${fmtT(L.t)}</span>`:''}`;
  a.querySelector('.lt').textContent=L.title||L.site;a.onclick=e=>{e.stopPropagation();openUrl(L.url);};return a;}

function renderBoard(soft){
  // a background update (link title arrived) must not steal focus from something you're typing in
  const ae=document.activeElement;
  if(soft&&ae&&ae.matches&&ae.matches('#view-board input')){patchText();return;}
  const g=curGame();
  // header
  const sel=$('#gameSel');sel.innerHTML=(g?gameOptions(g.id):'<option value="">No projects yet</option>')+'<option value="__new">＋ New project…</option>';
  sel.onchange=()=>{if(sel.value==='__new'){gamePanel='new';renderBoard();setTimeout(()=>{const i=$('#gpName');i&&i.focus();},0);return;}
    state.currentGame=sel.value;openCard=null;gamePanel=null;save();renderBoard();};
  $('#gameMenuBtn').onclick=()=>{gamePanel=gamePanel?null:(g?'edit':'new');renderBoard();};
  renderGamePanel(g);
  // column tabs
  const cards=g?state.cards.filter(c=>c.gameId===g.id):[];
  const tabs=$('#bCols');tabs.innerHTML='';
  COLS.forEach(([k,l])=>{const n=cards.filter(c=>c.col===k).length;const b=document.createElement('button');
    b.className='bcol'+(state.boardCol===k?' active':'');b.dataset.col=k;b.innerHTML=`${l}<span class="n">${n}</span>`;
    b.onclick=()=>{state.boardCol=k;openCard=null;save();renderBoard();};
    b.ondragover=e=>{if(e.dataTransfer.types.includes('text/card')){e.preventDefault();b.classList.add('drop');}};
    b.ondragleave=()=>b.classList.remove('drop');
    b.ondrop=e=>{e.preventDefault();e.stopPropagation();b.classList.remove('drop');$('#widget').classList.remove('dragoff');
      const c=state.cards.find(x=>x.id===e.dataTransfer.getData('text/card'));if(c){moveCard(c,k);toast('Moved to '+l);}};
    tabs.appendChild(b);});
  // cards
  const list=$('#bCards');list.textContent='';
  let shown=cards.filter(c=>c.col===state.boardCol);
  if(state.boardCol==='done'||state.boardCol==='archive')shown=shown.slice().reverse();
  if(!g)list.innerHTML='<div class="empty">Pick ＋ New project… above to start a board.</div>';
  else if(!shown.length)list.innerHTML=`<div class="empty">Nothing in ${colName(state.boardCol)}.<br>Type below, or Ctrl+V a snip or link.</div>`;
  // Someday: one-time To do cards untouched for 30 days fold into a quiet group at the bottom; opening one brings it back
  const SOMEDAY_MS=30*864e5;let someday=[];
  if(g&&state.boardCol==='todo'){someday=shown.filter(c=>!isRep(c)&&Date.now()-(c.updated||c.created||0)>SOMEDAY_MS);
    if(someday.length)shown=shown.filter(c=>!someday.includes(c));}
  // repeating vs one-time: To do / Now show one-time first, Done shows repeating first (when they come back); Archive isn't split
  if(g&&state.boardCol!=='archive'&&shown.some(isRep)){
    const groups=[['one','One-time',shown.filter(c=>!isRep(c))],['rep','Repeating',shown.filter(isRep)]];
    if(state.boardCol==='done')groups.reverse();
    state.folds=state.folds||{};
    groups.forEach(([k,label,cs])=>{if(!cs.length)return;const key=state.boardCol+':'+k,folded=!!state.folds[key];
      const h=document.createElement('button');h.className='bsec'+(folded?' folded':'');h.setAttribute('aria-expanded',String(!folded));
      h.innerHTML=`<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>${k==='rep'?REP_ICON:''}<span>${label}</span><span class="n">${cs.length}</span><span class="ln"></span>`;
      h.onclick=()=>{state.folds[key]=!folded;save();renderBoard();};list.appendChild(h);
      if(!folded)cs.forEach(c=>list.appendChild(cardEl(c)));});
  } else shown.forEach(c=>list.appendChild(cardEl(c)));
  if(someday.length){state.folds=state.folds||{};const key='todo:someday',folded=state.folds[key]!==false;
    const h=document.createElement('button');h.className='bsec someday'+(folded?' folded':'');h.setAttribute('aria-expanded',String(!folded));
    h.title='Cards you haven\'t touched in 30 days. Open one and it comes back up.';
    h.innerHTML=`<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg><span>Someday</span><span class="n">${someday.length}</span><span class="ln"></span>`;
    h.onclick=()=>{state.folds[key]=!folded;save();renderBoard();};list.appendChild(h);
    if(!folded)someday.forEach(c=>{const el=cardEl(c);el.classList.add('is-someday');
      el.addEventListener('click',()=>{if(openCard!==c.id){touch(c);save();}},true);list.appendChild(el);});}
  // a gentle note (no limit) when Now gets crowded; dismissing it holds until Now grows again
  if(g&&state.boardCol==='now'&&shown.length>3){state.nowNote=state.nowNote||{};
    if((state.nowNote[g.id]||0)<shown.length){const n=document.createElement('div');n.className='now-note';
      n.innerHTML=`<span>You have <b>${shown.length}</b> things in <span class="tab-ref">Now</span>. Fewer at once makes it easier to see where you left off. Move a few back to <button class="tab-ref go" title="Open the To do tab">To do</button> to streamline focus.</span><button class="icon-btn nn-x" title="Got it">✕</button>`;
      n.querySelector('.tab-ref.go').onclick=()=>{state.boardCol='todo';openCard=null;save();renderBoard();};
      n.querySelector('.nn-x').onclick=()=>{state.nowNote[g.id]=shown.length;save();renderBoard();};list.prepend(n);}}
  // footer
  const foot=$('#bFoot');foot.textContent='';
  if(g&&state.boardCol==='done'&&shown.length){const b=document.createElement('button');b.className='btn ghost';b.textContent=`🗄 Archive all ${shown.some(isRep)?'one-time':'done'} (${shown.filter(c=>!isRep(c)).length})`;
    b.title='Repeating cards stay in Done until their reset';
    b.onclick=()=>{const list=shown.filter(c=>!c.repeat||!c.repeat.type);if(!list.length){toast('Only repeating cards here');return;}
      if(typeof pushUndo==='function')pushUndo('Archived '+list.length);list.forEach(c=>{c.col='archive';touch(c);});save();renderBoard();};foot.appendChild(b);}
  if(g&&state.boardCol==='archive'&&shown.length){const b=document.createElement('button');b.className='btn ghost';b.textContent=`Delete archived (${shown.length})`;
    b.onclick=async()=>{if(typeof pushUndo==='function')pushUndo('Deleted '+shown.length+' archived');for(const c of shown)await deleteCard(c,true);toast('Archive cleared');};foot.appendChild(b);}
  const chip=$('#gameChip');if(chip){chip.textContent='';chip.style.background=g&&g.color?g.color:'var(--accent)';chip.style.display=g?'':'none';
    if(g&&g.cover){const im=document.createElement('img');setThumb(im,g.cover);chip.appendChild(im);}}
  if(typeof renderRecap==='function')renderRecap(g);
  if(typeof renderHere==='function')renderHere();
  if(typeof renderTrail==='function')renderTrail(g);
  if(typeof renderUpcoming==='function')renderUpcoming();
  if(typeof updateChip==='function')updateChip();
  syncGames();renderNow();
  if(focusAfter){const f=$(focusAfter);focusAfter=null;if(f)f.focus();}
}

function renderGamePanel(g){const p=$('#gamePanel');p.textContent='';p.style.display=gamePanel?'':'none';if(!gamePanel)return;
  if(gamePanel==='new'){p.innerHTML=`<div class="todo-add"><input id="gpName" type="text" placeholder="Project name" maxlength="80"><button class="btn" id="gpCreate">Create</button></div>`;
    const go=()=>{const v=$('#gpName').value.trim();if(!v)return;const ng={id:uid(),name:v,status:'playing',updated:Date.now()};
      state.games.push(ng);state.currentGame=ng.id;gamePanel=null;openCard=null;state.boardCol='now';save();renderBoard();toast('Board created');};
    $('#gpCreate').onclick=go;$('#gpName').onkeydown=e=>{if(e.key==='Enter')go();if(e.key==='Escape'){gamePanel=null;renderBoard();}};return;}
  p.innerHTML=`<div class="todo-add"><input id="gpName" type="text" maxlength="80"></div><div class="gstat"></div>
    <div class="gp-row"><span>Color</span><div class="gp-colors"></div></div>
    <div class="gp-row"><span>Cover</span><div class="gp-cover"></div></div>
    <div class="gp-foot"><button class="btn ghost" id="gpDone">Done</button><button class="btn danger" id="gpDel">Delete project</button></div>`;
  const nm=$('#gpName');nm.value=g.name;nm.onchange=()=>{const v=nm.value.trim();if(v){g.name=v;save();renderBoard();}};
  const st=p.querySelector('.gstat');GSTAT.forEach(([k,l])=>{const b=document.createElement('button');b.textContent=l;b.className=g.status===k?'on':'';
    b.onclick=()=>{g.status=k;save();renderBoard();};st.appendChild(b);});
  const GC=['#6c8cff','#4ade80','#f87171','#fbbf24','#f472b6','#22d3ee','#a78bfa','#c8372d','#8b5a2b',''];
  const gc=p.querySelector('.gp-colors');GC.forEach(col=>{const i=document.createElement('button');i.className='gp-sw'+((g.color||'')===col?' on':'');
    i.style.background=col||'transparent';i.title=col?'':'No color';if(!col)i.textContent='∅';i.onclick=()=>{g.color=col;save();renderBoard();};gc.appendChild(i);});
  const cv=p.querySelector('.gp-cover');
  if(g.cover){const im=document.createElement('img');setThumb(im,g.cover);cv.appendChild(im);const rm=document.createElement('button');rm.className='btn ghost';rm.textContent='Remove';
    rm.onclick=()=>{g.cover=null;save();renderBoard();};cv.appendChild(rm);}
  const pick=document.createElement('button');pick.className='btn ghost';pick.textContent=g.cover?'Replace…':'Choose image…';
  const inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.hidden=true;
  inp.onchange=async()=>{if(inp.files[0]){g.cover=await storeImage(inp.files[0]);save();renderBoard();toast('Box art set');}};
  pick.onclick=()=>inp.click();cv.append(pick,inp);
  const hint=document.createElement('span');hint.className='gp-hint';hint.textContent='or Ctrl+V a snip';cv.appendChild(hint);
  if(typeof privacyRow==='function')privacyRow(g,p);
  if(typeof shareRow==='function')shareRow(g,p);
  if(typeof gameProgramRow==='function')gameProgramRow(g,p);
  if(typeof gw2KeyRow==='function')gw2KeyRow(g,p);
  if(typeof masteryRow==='function')masteryRow(g,p);
  $('#gpDone').onclick=()=>{gamePanel=null;renderBoard();};
  const del=$('#gpDel');del.onclick=async()=>{if(typeof pushUndo==='function')pushUndo('Project deleted');
    for(const c of state.cards.filter(c=>c.gameId===g.id))await deleteCard(c,true);
    state.games=state.games.filter(x=>x.id!==g.id);state.currentGame=state.games[0]?state.games[0].id:null;gamePanel=null;save();renderBoard();toast('Game deleted');};}

// shared by mouse drag-and-drop and touch press-and-hold (touchdrag.js). `after` = drop below the target as shown on screen
function reorderCard(dragId,targetId,after){const d=state.cards.find(x=>x.id===dragId),c=state.cards.find(x=>x.id===targetId);if(!d||!c||d===c)return;
  if(typeof pushUndo==='function')pushUndo('Card moved');
  const rev=c.col==='done'||c.col==='archive';d.col=c.col;touch(d);   // Done/Archive are shown newest-first (reversed)
  state.cards=state.cards.filter(x=>x!==d);const i=state.cards.indexOf(c);
  const before=rev?after:!after;state.cards.splice(before?i:i+1,0,d);save();renderBoard();}
function reorderStep(cardId,stepId,targetId,after){const c=state.cards.find(x=>x.id===cardId);if(!c||stepId===targetId)return;
  const arr=items(c),mv=arr.find(x=>x.id===stepId),tg=arr.find(x=>x.id===targetId);if(!mv||!tg)return;
  if(typeof pushUndo==='function')pushUndo('Step moved');
  c.items=arr.filter(x=>x!==mv);const i=c.items.indexOf(tg);c.items.splice(after?i+1:i,0,mv);touch(c);save();renderBoard();}
function moveCardTo(cardId,col){const c=state.cards.find(x=>x.id===cardId);const l=(COLS.find(x=>x[0]===col)||[])[1];if(c&&c.col!==col){moveCard(c,col);toast('Moved to '+l);}}

/* ---- step-note preview ---- */
const notesEditing=new Set();   // steps whose notes are open in the text box (notes with codes otherwise show chips)
const notesOpen=new Set((()=>{try{return JSON.parse(localStorage.getItem('lo_notes_open')||'[]');}catch(e){return [];}})());
function saveNotesOpen(){try{localStorage.setItem('lo_notes_open',JSON.stringify([...notesOpen].slice(-200)));}catch(e){}}
const CODE_RE=/\[&[A-Za-z0-9+/=]+\]/g;
function notePreview(it){
  const box=document.createElement('div');box.className='ck-preview';
  const lines=(it.notes||'').split('\n').map(x=>x.trim());
  const firstTwo=lines.filter(Boolean).slice(0,2);
  const codeLines=lines.filter(l=>/\[&[A-Za-z0-9+/=]+\]/.test(l)&&!firstTwo.includes(l));
  const addLine=(t,cls)=>{const d=document.createElement('div');d.className=cls;
    let last=0;t.replace(CODE_RE,(m,i)=>{if(i>last)d.appendChild(document.createTextNode(t.slice(last,i)));
      const ch=document.createElement('button');ch.className='wp-code';ch.textContent=m;ch.title='Copy for the game chat';
      ch.onclick=e=>{e.stopPropagation();try{navigator.clipboard.writeText(m);}catch(er){}toast('Copied '+m);};d.appendChild(ch);last=i+m.length;return m;});
    if(last<t.length)d.appendChild(document.createTextNode(t.slice(last)));box.appendChild(d);};
  firstTwo.forEach(l=>addLine(l,'ckp-line'));
  codeLines.forEach(l=>addLine(l,'ckp-line ckp-code'));
  const more=document.createElement('button');more.className='ck-more';more.textContent='Show all ▾';
  const open=()=>{notesOpen.add(it.id);saveNotesOpen();renderBoard();};
  more.onclick=e=>{e.stopPropagation();open();};box.onclick=open;box.appendChild(more);
  return box;}

const REP_ICON='<svg class="rep-ic" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';
const lowerHalf=(el,e)=>{const r=el.getBoundingClientRect();return e.clientY>r.top+r.height/2;};
const isRep=c=>!!(c.repeat&&c.repeat.type);
function fmtClock(d){return state.clock24?String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'):d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});}
// "Daily · resets 9:00 AM" on To do/Now; "Back in To do tomorrow, 9:00 AM" / "in 4h 12m" on Done
function resetText(c){const r=c.repeat;const nb=typeof nextBoundary==='function'?nextBoundary(r):null;
  const WDs=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  if(c.col!=='done'){const kind=r.type==='daily'?'Daily':r.type==='weekly'?'Weekly':(WDs.filter((_,i)=>(r.days||[])[i]).join(' ')||'Custom');
    return kind+' · resets '+(nb?(r.type==='daily'?'':WDs[nb.getDay()]+' ')+fmtClock(nb):'—');}
  const dest=r.to==='now'?'Now':'To do';if(!nb)return 'Back in '+dest+' soon';
  const ms=nb-Date.now(),tm=new Date();tm.setDate(tm.getDate()+1);
  let when;if(ms<12*3600000){const h=Math.floor(ms/3600000),m=Math.max(1,Math.round(ms%3600000/60000));when='in '+(h?h+'h ':'')+m+'m';}
  else if(nb.toDateString()===new Date().toDateString())when='today, '+fmtClock(nb);
  else if(nb.toDateString()===tm.toDateString())when='tomorrow, '+fmtClock(nb);else when=WDs[nb.getDay()]+', '+fmtClock(nb);
  return 'Back in '+dest+' '+when;}

function cardEl(c){const open=openCard===c.id;const el=document.createElement('div');el.className='bcard'+(open?' open':'');el.dataset.id=c.id;
  el.draggable=!open;el.ondragstart=e=>{e.dataTransfer.setData('text/card',c.id);e.dataTransfer.effectAllowed='move';el.classList.add('dragging');};
  el.ondragend=()=>el.classList.remove('dragging');
  // lower half of a card = drop below it (so a card can go after the last one)
  el.ondragover=e=>{if(e.dataTransfer.types.includes('text/card')){e.preventDefault();const a=lowerHalf(el,e);el.classList.toggle('dropafter',a);el.classList.toggle('dropbefore',!a);}};
  el.ondragleave=()=>el.classList.remove('dropbefore','dropafter');
  el.ondrop=e=>{e.preventDefault();e.stopPropagation();el.classList.remove('dropbefore','dropafter');$('#widget').classList.remove('dragoff');
    reorderCard(e.dataTransfer.getData('text/card'),c.id,lowerHalf(el,e));};
  el.dataset.cid=c.id;
  const top=document.createElement('div');top.className='bc-top';
  top.innerHTML=`<span class="bc-title"></span><span class="bc-ago">Left off ${ago(c.updated)}</span>`;top.querySelector('.bc-title').textContent=c.title;
  top.onclick=()=>{openCard=open?null:c.id;armed=null;renderBoard();};el.appendChild(top);
  if(!open){
    if(c.note){const n=document.createElement('div');n.className='bc-note';n.textContent='↳ '+c.note;n.onclick=top.onclick;el.appendChild(n);}
    const nx=nextLine(c);if(nx){nx.onclick=top.onclick;el.appendChild(nx);}
    if(isRep(c)){const r=document.createElement('div');r.className='bc-reset'+(c.col==='done'?' back':'');r.innerHTML=REP_ICON;
      r.appendChild(document.createTextNode(resetText(c)));r.onclick=top.onclick;el.appendChild(r);}
    if(c.images.length||c.links.length){const m=document.createElement('div');m.className='bc-media';
      c.images.slice(0,3).forEach(id=>{const i=document.createElement('img');i.className='bthumb';setThumb(i,id);i.title='Open snip';i.onclick=e=>{e.stopPropagation();viewImage(id);};m.appendChild(i);});
      if(c.images.length>3){const s=document.createElement('span');s.className='more';s.textContent='+'+(c.images.length-3);m.appendChild(s);}
      c.links.slice(0,2).forEach(L=>m.appendChild(linkChip(L)));
      if(c.links.length>2){const s=document.createElement('span');s.className='more';s.textContent='+'+(c.links.length-2)+' links';m.appendChild(s);}
      el.appendChild(m);}
    return el;}
  // ---- expanded editor ----
  const ed=document.createElement('div');ed.className='bc-edit';
  const pr=progress(c);
  ed.innerHTML=`<input class="bc-titlein" type="text" maxlength="200" placeholder="Card title">
    <div class="csec csec-where"><div class="csec-h">📍 Where I'm at</div>
      <input class="bc-notein" type="text" maxlength="300" placeholder="e.g. talked to blacksmith, need 3 iron"></div>
    <div class="csec csec-steps"><div class="csec-h">☑ Steps${pr.total?` <span class="prog">${pr.done}/${pr.total}</span>`:''}</div>
      <div class="ck-list"></div>
      <input class="ck-add" type="text" maxlength="200" placeholder="Add a step… (or paste a link)"></div>
    <div class="csec csec-refs"><div class="csec-h">🔗 Card references</div>
      <div class="slot-imgs"></div><div class="slot-links"></div>
      <input class="bc-linkin" type="text" placeholder="Paste a link and press Enter"></div>
    <div class="bc-rep-box"></div>
    <div class="bc-hint">Ctrl+V a snip — goes to the open step, otherwise the card · click a snip to view it full size</div>
    <div class="bc-actions"></div>`;
  renderSteps(c,ed.querySelector('.ck-list'));
  const mini=(sel,empty,label,focusSel)=>{const sec=ed.querySelector(sel);if(!empty||openMini.has(c.id+sel))return;
    sec.classList.add('mini');const h=sec.querySelector('.csec-h');h.dataset.full=h.textContent;h.textContent='+ '+label;h.title='Add';
    h.onclick=()=>{openMini.add(c.id+sel);sec.classList.remove('mini');h.textContent=h.dataset.full;h.onclick=null;const f=sec.querySelector(focusSel);if(f)f.focus();};};
  mini('.csec-where',!c.note,'Where I\'m at','.bc-notein');
  mini('.csec-refs',!c.images.length&&!c.links.length,'Card references','.bc-linkin');
  const ca=ed.querySelector('.ck-add');
  ca.onkeydown=e=>{if(e.key!=='Enter'||!ca.value.trim())return;const v=ca.value.trim();
    const it={id:uid(),text:v,done:false,links:[],images:[]};items(c).push(it);touch(c);save();focusAfter='.bcard.open .ck-add';
    if(isUrl(v)){it.text='Link';it.autoTitle=true;addLink(c,v,it);}else renderBoard();};
  const ti=ed.querySelector('.bc-titlein');ti.value=c.title;ti.onchange=()=>{const v=ti.value.trim();if(v){c.title=v;c.autoTitle=false;touch(c);save();renderBoard(true);}};
  const ni=ed.querySelector('.bc-notein');ni.value=c.note;ni.oninput=()=>{c.note=ni.value;touch(c);save();};
  ed.querySelector('.slot-imgs').replaceWith(imgGrid(c,c));
  ed.querySelector('.slot-links').replaceWith(linkRows(c,c));
  const li=ed.querySelector('.bc-linkin');li.onkeydown=e=>{if(e.key==='Enter'&&li.value.trim()){addLink(c,li.value);li.value='';}};
  const act=ed.querySelector('.bc-actions');
  COLS.forEach(([k,l])=>{if(k===c.col)return;const b=document.createElement('button');b.className='btn ghost';
    b.textContent=(k==='done'?'✓ ':k==='archive'?'🗄 ':'→ ')+l;b.onclick=()=>{moveCard(c,k);openCard=null;renderBoard();toast('Moved to '+l);};act.appendChild(b);});
  // move this card to another project (consolidating boards)
  const others=state.games.filter(x=>x.id!==c.gameId&&x.status!=='archived');
  if(others.length){const mv=document.createElement('select');mv.className='bc-move';mv.title='Move this card to another project';
    mv.innerHTML='<option value="">Move to project…</option>'+others.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
    mv.onchange=()=>{const to=state.games.find(x=>x.id===mv.value);if(!to)return;
      if(typeof pushUndo==='function')pushUndo('Card moved');
      c.gameId=to.id;touch(c);openCard=null;save();renderBoard();toast('Moved to '+to.name);
      if(to.privacy==='device'&&typeof privacyChanged==='function')privacyChanged(to);};
    act.appendChild(mv);}
  const del=document.createElement('button');del.className='btn danger';del.textContent='Delete';
  // calm: a quiet Delete that asks for a second tap (Undo still works either way)
  del.onclick=()=>{if(state.calm&&!arm('del'+c.id,del,'Tap again to delete')){del.classList.add('armed');return;}deleteCard(c);};act.appendChild(del);
  if(typeof renderRepeat==='function')renderRepeat(c,ed.querySelector('.bc-rep-box'));
  el.appendChild(ed);return el;}

/* ---------- checklist steps inside a card ---------- */
function stepTarget(card){if(!activeItem||!openItems.has(activeItem))return null;return items(card).find(i=>i.id===activeItem)||null;}
function nextLine(c){const p=progress(c);if(!p.total)return null;const d=document.createElement('div');d.className='bc-next';
  if(p.next)d.innerHTML=`<span class="prog">${p.done}/${p.total}</span><span class="nx">☐ Next: <b></b></span>`;
  else d.innerHTML=`<span class="prog all">✓ ${p.total}/${p.total}</span><span class="nx">All steps done</span>`;
  if(p.next){const b=d.querySelector('b');if(typeof fillCodes==='function')fillCodes(b,p.next.text);else b.textContent=p.next.text;}return d;}
function linkRows(owner,card){const box=document.createElement('div');box.className='bc-links';
  (owner.links||[]).forEach(L=>{const r=document.createElement('div');r.className='blink';r.dataset.lid=L.id;
    r.innerHTML=(L.yt?`<img class="ytthumb" src="https://i.ytimg.com/vi/${encodeURIComponent(L.yt)}/mqdefault.jpg">`:`<span class="licon">🔗</span>`)+
      `<div class="lmeta"><div class="lt"></div><div class="ls"></div></div><button class="icon-btn" title="Remove link">✕</button>`;
    r.querySelector('.lt').textContent=L.title||L.url;r.querySelector('.ls').textContent=L.site+(L.t?' · starts at '+fmtT(L.t):'');
    r.onclick=()=>openUrl(L.url);
    if(L.yt&&typeof getRecipe==='function'&&L.recipe!=='done'){const busy=typeof recipeBusy!=='undefined'&&recipeBusy.has(L.id);
      const rb=document.createElement('button');rb.className='rcp-btn';rb.disabled=busy;
      rb.textContent=busy?'Looking…':L.recipe==='wanted'?'Claude will look':'Get recipe';
      rb.title=L.recipe==='wanted'?'Nothing in the description. A daily Claude task will add a similar recipe (clearly labelled). Tap to try the description again.':'Read the recipe from the video description (or the creator\'s site) into '+(owner===card?'steps':'this step\'s notes');
      rb.onclick=e=>{e.stopPropagation();L.recipe=null;getRecipe(card,owner,L);};
      r.insertBefore(rb,r.querySelector('.icon-btn'));}
    r.querySelector('.icon-btn').onclick=e=>{e.stopPropagation();owner.links=owner.links.filter(z=>z.id!==L.id);touch(card);save();renderBoard();};
    box.appendChild(r);});return box;}
function imgGrid(owner,card){const g=document.createElement('div');g.className='bc-imgs';
  (owner.images||[]).forEach(id=>{const w=document.createElement('div');w.className='bimg';const i=document.createElement('img');setThumb(i,id);i.onclick=()=>viewImage(id);
    const x=document.createElement('button');x.className='icon-btn';x.textContent='✕';x.title='Remove snip';
    x.onclick=async()=>{owner.images=owner.images.filter(z=>z!==id);await dropImage(id);touch(card);save();renderBoard();};w.append(i,x);g.appendChild(w);});return g;}
function renderSteps(c,list){
  items(c).forEach(it=>{const open=openItems.has(it.id);const nL=(it.links||[]).length,nI=(it.images||[]).length;
    const w=document.createElement('div');w.className='ck'+(it.done?' done':'')+(open?' open':'');
    w.innerHTML=`<div class="ck-row"><span class="ck-grip" draggable="true" title="Drag to reorder">⋮⋮</span><span class="cb" title="Mark done">${it.done?'✓':''}</span><span class="ck-txt" title="Click to expand · double-click to rename"></span>
      <span class="ck-badge">${[(it.notes||'').trim()?'📝':'',nL?'🔗'+nL:'',nI?'🖼'+nI:''].filter(Boolean).join(' ')}</span><button class="ck-tog" title="Show references">${open?'▾':'▸'}</button><button class="icon-btn ck-del" title="Delete step">✕</button></div>`;
    const txt=w.querySelector('.ck-txt');if(typeof fillCodes==='function')fillCodes(txt,it.text);else txt.textContent=it.text;
    const toggle=()=>{if(open){openItems.delete(it.id);if(activeItem===it.id)activeItem=null;}else{openItems.add(it.id);activeItem=it.id;}renderBoard();};
    w.querySelector('.cb').onclick=()=>{if(typeof pushUndo==='function')pushUndo(it.done?'Step unchecked':'Step checked');it.done=!it.done;touch(c);save();renderBoard();};
    const grip=w.querySelector('.ck-grip');
    grip.ondragstart=e=>{e.stopPropagation();e.dataTransfer.setData('text/step',c.id+'|'+it.id);e.dataTransfer.effectAllowed='move';w.classList.add('dragging');};
    grip.ondragend=()=>w.classList.remove('dragging');
    w.ondragover=e=>{if(e.dataTransfer.types.includes('text/step')){e.preventDefault();e.stopPropagation();const a=lowerHalf(w,e);w.classList.toggle('dropafter',a);w.classList.toggle('dropbefore',!a);}};
    w.ondragleave=()=>w.classList.remove('dropbefore','dropafter');
    w.ondrop=e=>{if(!e.dataTransfer.types.includes('text/step'))return;e.preventDefault();e.stopPropagation();w.classList.remove('dropbefore','dropafter');$('#widget').classList.remove('dragoff');
      const [cid,iid]=e.dataTransfer.getData('text/step').split('|');if(cid!==c.id)return;reorderStep(c.id,iid,it.id,lowerHalf(w,e));};
    w.dataset.cid=c.id;w.dataset.sid=it.id;
    w.querySelector('.ck-tog').onclick=toggle;
    // the whole header row expands/collapses (checkbox, delete and the text's own click/double-click handle themselves)
    w.querySelector('.ck-row').onclick=e=>{if(e.target.closest('.cb,.ck-del,.ck-txt,.ck-tog,.ck-edit,.ck-grip'))return;toggle();};
    let clickT=null;txt.onclick=()=>{clearTimeout(clickT);clickT=setTimeout(toggle,230);};
    txt.ondblclick=()=>{clearTimeout(clickT);const inp=document.createElement('input');inp.className='ck-edit';inp.value=it.text;inp.maxLength=200;
      txt.replaceWith(inp);inp.focus();inp.select();let fin=false;
      const commit=keep=>{if(fin)return;fin=true;const v=inp.value.trim();if(keep&&v){it.text=v;it.autoTitle=false;touch(c);save();}renderBoard();};
      inp.onkeydown=e=>{if(e.key==='Enter')commit(true);else if(e.key==='Escape')commit(false);};inp.onblur=()=>commit(true);};
    const del=w.querySelector('.ck-del');del.onclick=async()=>{if(typeof pushUndo==='function')pushUndo('Step deleted');
      for(const id of (it.images||[]))await dropImage(id);c.items=items(c).filter(x=>x.id!==it.id);openItems.delete(it.id);touch(c);save();renderBoard();};
    if(open){const b=document.createElement('div');b.className='ck-body';
      // long notes (guides) start as a short preview: first 2 lines + every line with a waypoint code
      const NL=(it.notes||'').split('\n'),long=NL.length>3||(it.notes||'').length>220;
      const hasCode=/\[&[A-Za-z0-9+/=]+\]/.test(it.notes||'');
      if(long&&!notesOpen.has(it.id)){b.appendChild(notePreview(it));}
      else if(hasCode&&!notesEditing.has(it.id)){
        // notes with waypoint codes read as text with click-to-copy chips; Edit switches to the text box
        const rd=document.createElement('div');rd.className='ck-preview ck-read';rd.title='Click to edit';
        (it.notes||'').split('\n').forEach(l=>{const d=document.createElement('div');d.className='ckp-line'+(l.trim()?'':' ckp-gap');
          if(typeof fillCodes==='function')fillCodes(d,l);else d.textContent=l;rd.appendChild(d);});
        const edit=()=>{notesEditing.add(it.id);renderBoard();setTimeout(()=>{const t=document.querySelector(`.ck-notes[data-iid="${it.id}"]`);if(t)t.focus();},30);};
        rd.onclick=e=>{if(e.target.closest('.wp-code'))return;edit();};
        const row=document.createElement('div');row.className='ck-more-row';
        const eb=document.createElement('button');eb.className='ck-more';eb.textContent='Edit notes ✎';eb.onclick=e=>{e.stopPropagation();edit();};row.appendChild(eb);
        if(long){const less=document.createElement('button');less.className='ck-more';less.textContent='Show less ▴';
          less.onclick=e=>{e.stopPropagation();notesOpen.delete(it.id);saveNotesOpen();renderBoard();};row.appendChild(less);}
        b.appendChild(rd);b.appendChild(row);}
      else{
      const nt=document.createElement('textarea');nt.dataset.iid=it.id;nt.className='ck-notes';nt.rows=2;nt.placeholder='Notes for this step…';nt.value=it.notes||'';
      const grow=()=>{nt.style.height='auto';nt.style.height=Math.min(240,nt.scrollHeight+2)+'px';};
      nt.oninput=()=>{it.notes=nt.value;touch(c);save();grow();};nt.onfocus=()=>{activeItem=it.id;};
      nt.onblur=()=>{if(notesEditing.delete(it.id)&&/\[&[A-Za-z0-9+/=]+\]/.test(it.notes||'')){setTimeout(renderBoard,0);return;}const bd=w.querySelector('.ck-badge');if(bd)bd.textContent=[(it.notes||'').trim()?'📝':'',(it.links||[]).length?'🔗'+it.links.length:'',(it.images||[]).length?'🖼'+it.images.length:''].filter(Boolean).join(' ');};
      b.appendChild(nt);requestAnimationFrame(grow);
      if(long){const less=document.createElement('button');less.className='ck-more';less.textContent='Show less ▴';
        less.onclick=()=>{notesOpen.delete(it.id);saveNotesOpen();renderBoard();};b.appendChild(less);}
      }
      b.appendChild(linkRows(it,c));b.appendChild(imgGrid(it,c));
      const li=document.createElement('input');li.className='ck-linkin';li.type='text';li.placeholder='Paste a link for this step and press Enter';li.dataset.iid=it.id;
      li.onkeydown=e=>{if(e.key==='Enter'&&li.value.trim()){addLink(c,li.value,it);li.value='';}};
      li.onfocus=()=>{activeItem=it.id;};
      const h=document.createElement('div');h.className='bc-hint';h.textContent='Ctrl+V a snip or link to attach it to this step';
      b.append(li,h);w.appendChild(b);}
    list.appendChild(w);});}

function patchText(){const upd=L=>$$(`[data-lid="${L.id}"] .lt`).forEach(e=>e.textContent=L.title||L.site);
  state.cards.forEach(c=>{c.links.forEach(upd);items(c).forEach(it=>(it.links||[]).forEach(upd));});
  renderNow();}

/* ---------- front page: one quiet row per project, filled in from what you touched last ---------- */
let pickupOpen=false;const openMini=new Set();
function pickupCard(g){const cs=state.cards.filter(c=>c.gameId===g.id&&(c.col==='now'||c.col==='todo'));
  const by=a=>a.slice().sort((x,y)=>(y.updated||0)-(x.updated||0))[0];
  return by(cs.filter(c=>c.col==='now'))||by(cs)||null;}
function pickupGo(g,c){state.currentGame=g.id;
  if(c.col==='now'&&state.calm){if(!state.trailCard)state.trailCard={};state.trailCard[g.id]=c.id;state.calmView='follow';openCard=null;}
  else{state.boardCol=c.col;openCard=c.id;if(state.calm)state.calmView='board';}
  save();show('board');if(typeof applyCalm==='function')applyCalm();renderBoard();}
function renderNow(){const p=$('#nowPanel');if(!p)return;p.textContent='';
  const cn=$('#compactNow');if(cn)cn.textContent='';
  const g0=curGame(),c0=g0&&pickupCard(g0);
  if(cn&&c0){const pr=progress(c0);cn.innerHTML=`🎮 <b></b>${pr.next?' · <span class="nx"></span>':''}`;
    cn.querySelector('b').textContent=c0.title;if(pr.next)cn.querySelector('.nx').textContent='Next: '+pr.next.text;}
  const rows=state.games.map(g=>({g,c:pickupCard(g)})).filter(r=>r.c)
    .sort((a,b)=>(b.c.updated||0)-(a.c.updated||0));
  if(!rows.length)return;
  const h=document.createElement('div');h.className='pk-head';h.innerHTML='<span>Pick up</span>';
  if(typeof guideQ==='function'){const q=guideQ('where','How this works');q.classList.add('gd-link');q.textContent='How this works';h.appendChild(q);}p.appendChild(h);
  const SHOW=4,list=pickupOpen?rows:rows.slice(0,SHOW);
  list.forEach(({g,c})=>{const pr=progress(c),r=document.createElement('div');r.className='pk-row';
    r.innerHTML='<div class="pk-top"><span class="pk-proj"></span><span class="pk-ago"></span></div><div class="pk-card"></div><div class="pk-next"></div>';
    r.querySelector('.pk-proj').textContent=g.name;
    r.querySelector('.pk-ago').textContent=ago(c.updated||Date.now());
    r.querySelector('.pk-card').textContent=c.title;
    const nx=r.querySelector('.pk-next');
    if(pr.total&&!pr.next){nx.className='pk-next pk-collect';nx.innerHTML='<span>✦ All steps done</span><button class="pk-done">Mark done</button>';
      nx.querySelector('.pk-done').onclick=e=>{e.stopPropagation();moveCard(c,'done');toast('Nice — marked done');};}
    else if(pr.next){if(typeof fillCodes==='function')fillCodes(nx,pr.next.text);else nx.textContent=pr.next.text;
      if(pr.total>1){const n=document.createElement('span');n.className='pk-prog';n.textContent=` · ${pr.done+1} of ${pr.total}`;nx.appendChild(n);}}
    else if(isRep(c)){nx.textContent=resetText(c);}
    else nx.remove();
    r.onclick=e=>{if(e.target.closest('.wp-chip,button,a'))return;pickupGo(g,c);};
    p.appendChild(r);});
  if(rows.length>SHOW){const m=document.createElement('button');m.className='pk-more';
    m.textContent=pickupOpen?'Fewer':`+${rows.length-SHOW} quiet project${rows.length-SHOW>1?'s':''}`;
    m.onclick=()=>{pickupOpen=!pickupOpen;renderNow();};p.appendChild(m);}}

/* ---------- input, paste, drop ---------- */
function addFromInput(){const inp=$('#cardInput');const v=inp.value.trim();if(!v)return;inp.value='';
  if(isUrl(v)){const c=newCard('Link',state.boardCol);c.autoTitle=true;openCard=c.id;addLink(c,v);}
  else{newCard(v,state.boardCol);renderBoard();}
  const sc=$('.scroll');sc.scrollTop=sc.scrollHeight;inp.focus();}
$('#cardInput').onkeydown=e=>{if(e.key==='Enter')addFromInput();};
$('#cardAddBtn').onclick=addFromInput;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&curTab==='board'&&openCard){openCard=null;renderBoard();}});
document.addEventListener('paste',e=>{
  if(curTab!=='board')return;const dt=e.clipboardData;if(!dt)return;
  const files=[...dt.items].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter(Boolean);
  if(files.length&&gamePanel==='edit'&&curGame()){e.preventDefault();(async()=>{const g=curGame();g.cover=await storeImage(files[0]);save();renderBoard();toast('Box art set');})();return;}
  if(files.length){e.preventDefault();attachFiles(files);return;}
  const text=(dt.getData('text/plain')||'').trim();if(!isUrl(text))return;
  const t=e.target,inField=t&&t.matches&&t.matches('input,textarea');
  const oc=openCard&&state.cards.find(c=>c.id===openCard);
  if(oc&&t&&t.classList&&t.classList.contains('ck-add')&&!t.value.trim()){e.preventDefault();
    const it={id:uid(),text:'Link',autoTitle:true,done:false,links:[],images:[]};items(oc).push(it);focusAfter='.bcard.open .ck-add';addLink(oc,text,it);return;}
  if(oc&&t&&t.classList&&t.classList.contains('ck-linkin')){e.preventDefault();const it=items(oc).find(i=>i.id===t.dataset.iid);if(it){addLink(oc,text,it);toast('Link added to step');}return;}
  if(oc&&!inField){const st=stepTarget(oc);if(st){e.preventDefault();addLink(oc,text,st);toast('Link added to step');return;}}
  if(t&&t.id==='cardInput'&&!t.value.trim()){e.preventDefault();const c=newCard('Link',state.boardCol);c.autoTitle=true;openCard=c.id;addLink(c,text);return;}
  const card=openCard&&state.cards.find(c=>c.id===openCard);
  if(card&&(!inField||t.classList.contains('bc-linkin'))){e.preventDefault();addLink(card,text);toast('Link added');}
});

/* ---------- quick capture (Right Alt + \) arrives from the main process ---------- */
ipcRenderer.on('capture-add',async(_e,d)=>{
  if(d.mode==='up'){if(typeof addUpcoming==='function')addUpcoming(d.title);return;}
  const rc=d.mode==='ref'&&state.cards.find(x=>x.id===d.cardId);
  if(rc){ // card reference: the card's own links and pictures, not a step
    if(d.png){try{(rc.images=rc.images||[]).push(await storeImage(new Blob([d.png],{type:'image/png'})));}catch(e){}}
    touch(rc);save();renderBoard();
    if(d.url)await addLink(rc,d.url);
    toast('Added to '+rc.title);return;}
  const tc=d.mode==='step'&&state.cards.find(x=>x.id===d.cardId);
  if(tc){ // attach to an existing step, or a new step on that card
    let it=d.itemId!=='__new'&&items(tc).find(i=>i.id===d.itemId);
    if(!it){it={id:uid(),text:d.title||(d.png?'Snip':'Link'),done:false,links:[],images:[]};if(!d.title&&!d.png&&d.url)it.autoTitle=true;items(tc).push(it);}
    else if(d.title){it.notes=((it.notes||'').trim()?it.notes.trimEnd()+'\n':'')+d.title;}
    if(d.png){try{(it.images=it.images||[]).push(await storeImage(new Blob([d.png],{type:'image/png'})));}catch(e){}}
    touch(tc);save();renderBoard();
    if(d.url)await addLink(tc,d.url,it);
    toast('Added to step: '+it.text);return;}
  let g=state.games.find(x=>x.id===d.gameId)||ensureGame();
  const auto=!d.title;
  const c=newCard(d.title||(d.png?'Snip '+new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'Link'),d.col||'todo',g.id);
  if(auto&&!d.png&&d.url)c.autoTitle=true;
  if(d.png){try{c.images.push(await storeImage(new Blob([d.png],{type:'image/png'})));}catch(e){}}
  touch(c);save();renderBoard();
  if(d.url)await addLink(c,d.url);
  toast('Captured to '+g.name);
});
