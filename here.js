/* =====================================================================
   Here now (GW2, desktop): the achievements for the map you're standing on.
   • where you are: main process reads GW2's MumbleLink → 'gw2-identity' {map_id}
   • what's there: GW2 API achievement categories whose name matches the map
     (fractal maps also pull in the fractal categories); or categories you pick
   • what's left: your API key (account + progression), kept on this PC only
   • click the map name or any achievement name to copy it for the in-game search
   ===================================================================== */
let gw2Ident = null, here = null, hereBusy = false, gw2LastMap = '';   // gw2LastMap: for the exit prompt's hint
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
function gw2Key() { return lsGet('lo_gw2key', ''); }
function isGw2Game(g) { return !!g && /^gw2-64\.exe$/i.test(gameExe(g)); }
async function gw2(path, key) {
  const u = (window.__gw2Api || 'https://api.guildwars2.com') + path + (key ? (path.includes('?') ? '&' : '?') + 'access_token=' + encodeURIComponent(key) : '');
  let r = await fetch(u);
  if (r.status === 429) { await new Promise(res => setTimeout(res, 1500)); r = await fetch(u); }   // rate limit: one polite retry
  if (!r.ok) { const e = new Error('GW2 API ' + r.status); e.status = r.status; throw e; } return r.json();
}
/* ---- data, cached ---- */
async function gw2Cats() {
  const c = lsGet('lo_gw2_cats', null);
  if (c && Date.now() - c.at < 86400e3) return c.list;
  const list = (await gw2('/v2/achievements/categories?ids=all')).map(x => ({ id: x.id, name: x.name, achievements: (x.achievements || []).map(a => typeof a === 'object' ? a.id : a) }));
  lsSet('lo_gw2_cats', { at: Date.now(), list }); return list;
}
const mapCache = lsGet('lo_gw2_maps2', {});
async function gw2Map(id) {
  if (mapCache[id]) return mapCache[id];
  const m = await gw2('/v2/maps/' + id);
  mapCache[id] = { id: m.id, name: m.name, region: m.region_name || '', continent: m.continent_id, floor: m.default_floor, regionId: m.region_id };
  lsSet('lo_gw2_maps2', mapCache); return mapCache[id];
}
/* places on a map: waypoints (name, chat code, continent coords) for the pin, and place names for the achievement search */
const placeCache = lsGet('lo_gw2_places', {});
async function gw2Places(mapId) {
  if (placeCache[mapId]) return placeCache[mapId];
  const m = await gw2Map(mapId); if (m.continent == null || m.floor == null || m.regionId == null) return { wps: [], names: [] };
  const d = await gw2(`/v2/continents/${m.continent}/floors/${m.floor}/regions/${m.regionId}/maps/${mapId}`);
  const vals = o => Array.isArray(o) ? o : Object.values(o || {});
  const pois = vals(d.points_of_interest);
  const wps = pois.filter(p => p && p.type === 'waypoint' && p.chat_link && p.coord).map(p => ({ name: p.name || 'Waypoint', code: p.chat_link, x: p.coord[0], y: p.coord[1] }));
  const names = [...new Set([...pois.filter(p => p && p.type === 'landmark').map(p => p.name), ...vals(d.sectors).map(x => x && x.name),
    ...wps.map(w => w.name.replace(/\s+Waypoint$/i, ''))].filter(Boolean).map(x => String(x).replace(/<[^>]*>/g, '').trim()))];
  placeCache[mapId] = { wps, names }; lsSet('lo_gw2_places', placeCache); return placeCache[mapId];
}
async function gw2Waypoints(mapId) { return (await gw2Places(mapId)).wps; }
/* ---- the full achievement list, saved on this PC; downloaded once, updated when you ask ---- */
let achIdx = null, idxBusy = null, idxProgress = 0, idxFresh = false;   // idxFresh: downloaded since Left Off started
async function idxFile() { return xpath.join(await ipcRenderer.invoke('get-userdata'), 'gw2-achievements.json'); }
async function loadIdx() {
  if (achIdx) return achIdx;
  try { achIdx = JSON.parse(await xfs.promises.readFile(await idxFile(), 'utf8')); achIdx.ids = new Set(achIdx.list.map(r => r[0])); } catch (e) { achIdx = null; }
  return achIdx;
}
function buildIdx(quiet) {
  if (idxBusy) return idxBusy;
  idxBusy = (async () => {
    const t0 = Date.now(); idxProgress = 0; renderHere();
    const ids = await gw2('/v2/achievements'), chunks = [];
    for (let i = 0; i < ids.length; i += 200) chunks.push(ids.slice(i, i + 200));
    const list = []; let next = 0, done = 0;
    const worker = async () => { while (next < chunks.length) { const c = chunks[next++];
      const part = await gw2('/v2/achievements?ids=' + c.join(','));
      part.forEach(a => { const t = a.tiers || []; const mr = (a.rewards || []).find(r => r && r.type === 'Mastery');
        list.push([a.id, a.name || '', ((a.description || '') + ' ' + (a.requirement || '')).replace(/<[^>]*>/g, '').trim(), a.flags || [], t.length ? t[t.length - 1].count : 1, mr ? (mr.region || '?') : '']); });
      done++; idxProgress = done / chunks.length; renderHere(); } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const idx = { at: Date.now(), v: 2, list }; await xfs.promises.writeFile(await idxFile(), JSON.stringify(idx));
    idx.ids = new Set(list.map(r => r[0])); achIdx = idx; idxFresh = true;
    if (!quiet) toast('Achievement list saved · ' + list.length + ' achievements in ' + Math.max(1, Math.round((Date.now() - t0) / 1000)) + ' s');
    return idx;
  })().catch(e => { if (!quiet) toast('Couldn’t download the achievement list'); return null; }).finally(() => { idxBusy = null; });
  return idxBusy;
}
const rxEsc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function searchIdx(idx, terms) {
  const rx = terms.map(t => new RegExp('(^|[^a-z0-9])' + rxEsc(t) + '($|[^a-z0-9])'));
  return idx.list.filter(r => { const hay = (r[1] + ' ' + r[2]).toLowerCase(); return rx.some(x => x.test(hay)); })
    .map(r => ({ id: r[0], name: r[1], req: r[2], flags: r[3], max: r[4] }));
}
function searchTerms(map, places) {
  return [...new Set([map.name, ...(places.names || [])].map(x => String(x).toLowerCase().replace(/^the\s+/, '').trim()).filter(x => x.length >= 6))];
}
async function copyNearestWaypoint(mapId, mapName) {
  try {
    const [wps, pos] = await Promise.all([gw2Waypoints(mapId), ipcRenderer.invoke('gw2-pos').catch(() => null)]);
    if (wps.length) {
      const d2 = w => pos && pos.map_id === mapId ? (w.x - pos.x) ** 2 + (w.y - pos.y) ** 2 : 0;
      const best = wps.reduce((a, b) => d2(b) < d2(a) ? b : a);
      try { navigator.clipboard.writeText(best.code); } catch (e) {}
      toast('Copied ' + best.name + ' ' + best.code); return;
    }
  } catch (e) {}
  copyText(mapName);   // instances and some story maps have no waypoints
}
const achCache = lsGet('lo_gw2_ach', {});
async function gw2Ach(ids) {
  const need = ids.filter(id => !achCache[id]);
  for (let i = 0; i < need.length; i += 200) {
    const part = await gw2('/v2/achievements?ids=' + need.slice(i, i + 200).join(','));
    part.forEach(a => { const t = a.tiers || []; achCache[a.id] = { name: a.name, req: a.requirement || a.description || '', flags: a.flags || [], max: t.length ? t[t.length - 1].count : 1 }; });
  }
  if (need.length) lsSet('lo_gw2_ach', achCache);
  return ids.map(id => achCache[id] && { id, ...achCache[id] }).filter(Boolean);
}
let accCache = null;   // {at, key, map}
async function gw2Progress(key, fresh) {
  if (!key) return null;
  if (!fresh && accCache && accCache.key === key && Date.now() - accCache.at < 120e3) return accCache.map;
  const list = await gw2('/v2/account/achievements', key);
  accCache = { at: Date.now(), key, map: new Map(list.map(a => [a.id, a])) }; return accCache.map;
}
/* ---- which categories belong to a map ---- */
const nrm = s => (s || '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
function hereAlias() { return lsGet('lo_here_alias', {}); }
function catsForMap(map, cats) {
  const pick = hereAlias()[map.id];
  if (pick && pick.length) return cats.filter(c => pick.includes(c.id));
  const m = nrm(map.name);
  const hit = cats.filter(c => { const n = nrm(c.name); return n === m || (m.length >= 5 && n.length >= 5 && (n.includes(m) || m.includes(n))); });
  if (/fractal|mistlock/i.test(map.name)) cats.forEach(c => { if (/fractal/i.test(c.name) && !hit.includes(c)) hit.push(c); });
  return hit;
}
/* ---- load ---- */
async function loadHere(fresh) {
  if (!gw2Ident) { here = null; renderHere(); return; }
  const mapId = gw2Ident.map_id, key = gw2Key();
  if (!here || here.mapId !== mapId) here = { mapId, loading: true };
  hereBusy = true; renderHere();
  try {
    const [map, cats] = await Promise.all([gw2Map(mapId), gw2Cats()]); gw2LastMap = map.name;
        const mine = catsForMap(map, cats);
    let defs = [], source = 'cats', needIdx = false, idx = null;
    if (mine.length) { defs = await gw2Ach([...new Set(mine.flatMap(c => c.achievements))]); gw2Places(mapId).catch(() => {}); }
    else {   // no category of its own (core maps): search achievement text for the map and its places
      source = 'search'; const places = await gw2Places(mapId).catch(() => ({ wps: [], names: [] }));
      idx = await loadIdx();
      if (idx) { defs = searchIdx(idx, searchTerms(map, places));
        if (!idxFresh && !idxBusy) buildIdx(true).then(r => { if (r && gw2Ident && gw2Ident.map_id === mapId) loadHere(); }); }   // once per start, in the background
      else { needIdx = true; buildIdx().then(r => { if (r && gw2Ident && gw2Ident.map_id === mapId) loadHere(); else renderHere(); }); }
    }
    let prog = null, keyErr = '';
    try { prog = await gw2Progress(key, fresh); } catch (e) { keyErr = (e.status === 401 || e.status === 403) ? 'Your API key was refused — check it in ⋯' : 'Couldn’t load your progress'; }
    const items = defs.filter(d => !d.flags.some(f => /^(Daily|Weekly|Monthly)$/.test(f)) && (!d.flags.includes('Hidden') || (prog && prog.has(d.id))))
      .map(d => { const a = prog && prog.get(d.id); const max = (a && a.max) || d.max || 1;
        return { id: d.id, name: d.name, req: d.req, cur: a ? (a.current || 0) : 0, max, done: !!(a && a.done), bits: (a && a.bits) || [], locked: d.flags.includes('RequiresUnlock') && !(a && a.unlocked) }; });
    const left = items.filter(x => !x.done), ratio = x => x.max > 1 ? x.cur / x.max : 0;
    left.sort((a, b) => (isClose(b) - isClose(a)) || (ratio(b) - ratio(a)) || a.name.localeCompare(b.name));
    const stale = !!(prog && (idx || achIdx) && [...prog.keys()].some(id => !(idx || achIdx).ids.has(id)));
    if (gw2Ident && gw2Ident.map_id === mapId) here = { mapId, map, cats: mine, items, left, done: items.length - left.length, hasKey: !!prog, keyErr, at: Date.now(), source, needIdx, stale };
  } catch (e) { if (gw2Ident && gw2Ident.map_id === mapId) here = { mapId, err: 'Couldn’t reach the GW2 API' }; }
  hereBusy = false; renderHere();
}
function isClose(x) { return x.cur > 0 && x.max > 1 && x.cur / x.max >= 0.75; }
/* ---- details for one achievement: full text + each objective (bits), names looked up for items/skins/minis ---- */
let hereRow = null, hereDrag = false; const detCache = {};
const wikiUrl = name => 'https://wiki.guildwars2.com/wiki/Special:Search?search=' + encodeURIComponent(name) + '&go=Go';
async function gw2Details(id) {
  if (detCache[id]) return detCache[id];
  const [a] = await gw2('/v2/achievements?ids=' + id);
  const bits = (a && a.bits) || [], need = { Item: [], Skin: [], Minipet: [] };
  bits.forEach(b => { if (b && need[b.type] && b.id != null) need[b.type].push(b.id); });
  const names = {};
  const look = async (type, path) => { const ids = [...new Set(need[type])]; for (let i = 0; i < ids.length; i += 200) {
    try { (await gw2(path + '?ids=' + ids.slice(i, i + 200).join(','))).forEach(x => names[type + x.id] = x.name); } catch (e) {} } };
  await Promise.all([look('Item', '/v2/items'), look('Skin', '/v2/skins'), look('Minipet', '/v2/minis')]);
  const clean = t => String(t || '').replace(/<[^>]*>/g, '').trim();
  detCache[id] = { desc: clean(a && a.description), req: clean(a && a.requirement),
    bits: bits.map(b => b.type === 'Text' ? clean(b.text) : (names[b.type + b.id] || (b.type + ' #' + b.id))) };
  return detCache[id];
}
function hereDetails(x, box) {
  const d = detCache[x.id];
  if (!d) { box.textContent = 'Loading…'; gw2Details(x.id).then(() => renderHere()).catch(() => { box.textContent = 'Couldn’t load details'; }); return; }
  const txt = [d.req, d.desc && d.desc !== d.req ? d.desc : ''].filter(Boolean).join('\n\n');
  if (txt) { const p = document.createElement('div'); p.className = 'here-det-txt'; p.textContent = txt; box.appendChild(p); }
  if (d.bits.length) {
    const ul = document.createElement('div'); ul.className = 'here-bits';
    d.bits.forEach((t, i) => { const done = x.done || x.bits.includes(i); const li = document.createElement('div'); li.className = 'here-bit' + (done ? ' done' : '');
      li.textContent = (done ? '✓ ' : '○ ') + t; ul.appendChild(li); });
    const left = d.bits.filter((_, i) => !(x.done || x.bits.includes(i))).length;
    const h = document.createElement('div'); h.className = 'here-bits-h'; h.textContent = here.hasKey ? left + ' of ' + d.bits.length + ' left' : d.bits.length + ' objectives';
    box.appendChild(h); box.appendChild(ul);
  }
  const act = document.createElement('div'); act.className = 'here-det-act';
  const w = document.createElement('button'); w.className = 'btn ghost'; w.textContent = '📖 Wiki'; w.title = 'Open this achievement on the GW2 wiki'; w.onclick = () => ipcRenderer.send('open-url', wikiUrl(x.name));
  const c = document.createElement('button'); c.className = 'btn ghost'; c.textContent = '📋 Copy name'; c.onclick = () => copyText(x.name);
  act.appendChild(w); act.appendChild(c); box.appendChild(act);
}
/* ---- view ---- */
function copyText(t) { try { navigator.clipboard.writeText(t); } catch (e) {} toast('Copied “' + t + '”'); }
function renderHere() {
  const box = $('#here'); if (!box || hereDrag) return;
  const oldList = box.querySelector('.here-list'), keepScroll = oldList ? oldList.scrollTop : 0;
  const g = typeof curGame === 'function' ? curGame() : null;
  if (!gw2Ident || !here || !isGw2Game(g)) { box.style.display = 'none'; box.textContent = ''; return; }
  box.style.display = ''; box.textContent = '';
  const open = lsGet('lo_here_open', false);
  const head = document.createElement('div'); head.className = 'here-head' + (open ? '' : ' folded');
  head.title = open ? 'Hide achievements' : 'Show achievements';
  const toggle = () => { lsSet('lo_here_open', !open); renderHere(); if (!open && here.at && Date.now() - here.at > 120e3) loadHere(true); };
  head.onclick = e => { if (!e.target.closest('.here-map')) toggle(); };
  const chev = document.createElement('span'); chev.className = 'here-chev';
  chev.innerHTML = '<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  head.appendChild(chev);
  const name = here.map ? here.map.name : 'Map ' + here.mapId;
  const t = document.createElement('button'); t.className = 'here-map'; t.textContent = '📍 ' + name; t.title = 'Copy the nearest waypoint · right-click to copy “' + name + '”';
  t.onclick = e => { e.stopPropagation(); copyNearestWaypoint(here.mapId, name); };
  t.oncontextmenu = e => { e.preventDefault(); copyText(name); }; head.appendChild(t);
  const sum = document.createElement('span'); sum.className = 'here-sum';
  if (here.loading || (hereBusy && !here.items)) sum.textContent = 'Loading…';
  else if (here.err) sum.textContent = here.err;
  else if (idxBusy && here.needIdx) sum.textContent = 'Getting the achievement list… ' + Math.round(idxProgress * 100) + '%';
  else if (here.needIdx) sum.textContent = 'Achievement list not downloaded';
  else if (!here.items.length) sum.textContent = here.source === 'search' ? 'No achievements mention this map' : 'No achievements linked';
  else if (here.hasKey) { const c = here.left.filter(isClose).length; sum.textContent = here.left.length + ' left' + (c ? ' · ' + c + ' close' : ''); }
  else sum.textContent = here.items.length + ' achievements';
  head.appendChild(sum);
  box.appendChild(head);
  if (!open || !here.items) return;
  const body = document.createElement('div'); body.className = 'here-body';
  const note = t => { const n = document.createElement('div'); n.className = 'here-note'; n.textContent = t; body.appendChild(n); return n; };
  if (here.source === 'search' && !here.needIdx) note('Found by searching achievements for “' + here.map.name + '” and places on this map.');
  if (here.needIdx && !idxBusy) { const n = note('This map has no achievement category, so Left Off searches the full list. '); const b = document.createElement('button'); b.className = 'tab-ref go'; b.textContent = 'Download it';
    b.onclick = () => buildIdx().then(r => r && loadHere()); n.appendChild(b); }
  if (!here.hasKey) { const n = document.createElement('div'); n.className = 'here-note'; n.textContent = here.keyErr || 'Add your GW2 API key (⋯ next to the project name) to see what’s left.'; body.appendChild(n); }
  const rows = here.hasKey ? here.left : here.items;
  const list = document.createElement('div'); list.className = 'here-list'; list.style.maxHeight = lsGet('lo_here_h', 190) + 'px';
  const nameCount = {}; rows.forEach(x => nameCount[x.name] = (nameCount[x.name] || 0) + 1);
  rows.forEach(x => {
    const r = document.createElement('div'); r.className = 'here-row' + (isClose(x) ? ' close' : '') + (x.locked ? ' locked' : '') + (hereRow === x.id ? ' open' : '');
    const nb = document.createElement('button'); nb.className = 'here-name'; nb.title = (x.req ? x.req + '\n' : '') + 'Click for details';
    const nt = document.createElement('span'); nt.className = 'here-nt'; nt.textContent = x.name; nb.appendChild(nt);
    if (nameCount[x.name] > 1 && x.req) { const sub = document.createElement('span'); sub.className = 'here-sub'; sub.textContent = x.req; nb.appendChild(sub); }
    nb.onclick = () => { hereRow = hereRow === x.id ? null : x.id; renderHere(); }; r.appendChild(nb);
    if (here.hasKey && x.max > 1) { const p = document.createElement('span'); p.className = 'here-prog'; p.textContent = x.cur + '/' + x.max; r.appendChild(p); }
    const add = document.createElement('button'); add.className = 'icon-btn here-add'; add.textContent = '+'; add.title = 'Make a To do card for this';
    add.onclick = () => {
      if (state.cards.some(c => c.gameId === g.id && c.title === x.name && c.col !== 'archive')) { toast('Already on your board'); return; }
      const c = newCard(x.name, 'todo', g.id); c.note = (x.req || '') + (here.map ? '\nMap: ' + here.map.name : ''); save(); renderBoard(); toast('Added to To do');
    };
    r.appendChild(add); list.appendChild(r);
    if (hereRow === x.id) { const det = document.createElement('div'); det.className = 'here-det'; list.appendChild(det); hereDetails(x, det); }
  });
  if (!rows.length && here.items.length) list.innerHTML = '<div class="here-note">All done here 🎉</div>';
  body.appendChild(list); list.scrollTop = keepScroll;
  const foot = document.createElement('div'); foot.className = 'here-foot';
  if (here.hasKey && here.done) { const d = document.createElement('span'); d.textContent = here.done + ' done'; foot.appendChild(d); }
  const sel = document.createElement('select'); sel.className = 'here-cats'; sel.title = 'Which achievement categories count as this map';
  sel.innerHTML = '<option value="">Categories…</option>';
  gw2Cats().then(cats => {
    const pick = hereAlias()[here.mapId] || [];
    const ou = document.createElement('option'); ou.value = '__idx'; ou.textContent = '↻ Update achievement list' + (achIdx ? ' (saved ' + new Date(achIdx.at).toLocaleDateString() + ')' : ''); sel.appendChild(ou);
    const o0 = document.createElement('option'); o0.value = '__auto'; o0.textContent = (pick.length ? '' : '✓ ') + 'Match by map name'; sel.appendChild(o0);
    (here.cats || []).forEach(c => { const o = document.createElement('option'); o.value = 'x' + c.id; o.textContent = '✓ ' + c.name + (pick.length ? ' (remove)' : ''); sel.appendChild(o); });
    cats.filter(c => !(here.cats || []).includes(c)).slice().sort((a, b) => a.name.localeCompare(b.name))
      .forEach(c => { const o = document.createElement('option'); o.value = '+' + c.id; o.textContent = '＋ ' + c.name; sel.appendChild(o); });
  }).catch(() => {});
  sel.onchange = () => {
    const v = sel.value; if (!v) return;
    if (v === '__idx') { sel.value = ''; buildIdx().then(r => r && loadHere()); return; }
    const al = hereAlias(); let pick = al[here.mapId] || (here.cats || []).map(c => c.id);
    if (v === '__auto') pick = []; else if (v[0] === '+') pick = [...new Set(pick.concat(+v.slice(1)))]; else pick = pick.filter(id => id !== +v.slice(1));
    if (pick.length) al[here.mapId] = pick; else delete al[here.mapId]; lsSet('lo_here_alias', al); loadHere();
  };
  foot.appendChild(sel);
  const rf = document.createElement('button'); rf.className = 'icon-btn here-ref'; rf.textContent = '↻'; rf.title = 'Refresh progress'; rf.onclick = () => loadHere(true);
  foot.appendChild(rf); body.appendChild(foot); box.appendChild(body);
  // drag bar along the bottom edge: pull down for a taller list (remembered)
  const grip = document.createElement('div'); grip.className = 'here-grip'; grip.title = 'Drag to resize the list · double-click to reset';
  grip.onpointerdown = e => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation();
    const y0 = e.clientY, h0 = list.getBoundingClientRect().height; let h = h0; hereDrag = true; grip.classList.add('drag');
    const mv = m => { h = Math.max(80, Math.min(1200, Math.round(h0 + m.clientY - y0))); const l = document.querySelector('#here .here-list'); if (l) l.style.maxHeight = h + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true);
      hereDrag = false; lsSet('lo_here_h', h); renderHere(); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true);
  };
  grip.ondblclick = () => { lsSet('lo_here_h', 190); list.style.maxHeight = '190px'; };
  box.appendChild(grip);
}
/* ---- API key row in the GW2 game panel ---- */
function gw2KeyRow(g, panel) {
  if (window.__loPhone || !isGw2Game(g)) return;
  const row = document.createElement('div'); row.className = 'gp-row gp-key';
  row.innerHTML = '<span>GW2 API key</span><div class="gp-key-box"><input type="password" class="gp-key-in" placeholder="Paste key (account + progression)" spellcheck="false"><span class="gp-key-st"></span></div>';
  const inp = row.querySelector('input'), st = row.querySelector('.gp-key-st'); inp.value = gw2Key();
  const check = async () => {
    const k = inp.value.trim(); if (!k) { st.textContent = 'Stays on this PC. Make one at account.arena.net → Applications.'; return; }
    st.textContent = 'Checking…';
    try { const ti = await gw2('/v2/tokeninfo', k); const p = ti.permissions || [];
      st.textContent = p.includes('progression') ? '✓ Works (' + (ti.name || 'key') + ')' : '⚠ Needs the “progression” permission';
    } catch (e) { st.textContent = '⚠ Key refused'; }
  };
  inp.onchange = () => { lsSet('lo_gw2key', inp.value.trim()); accCache = null; check(); if (gw2Ident) loadHere(true); };
  check();
  const foot = panel.querySelector('.gp-foot'); panel.insertBefore(row, foot);
}
/* ---- wiring ---- */
ipcRenderer.on('gw2-identity', (_e, id) => {
  const was = gw2Ident && gw2Ident.map_id; gw2Ident = id || null;
  if (!gw2Ident) { here = null; renderHere(); return; }
  if (gw2Ident.map_id !== was) loadHere(true);
});
if (!window.__loPhone) setTimeout(async () => { try { const id = await ipcRenderer.invoke('gw2-identity'); if (id && !gw2Ident) { gw2Ident = id; loadHere(); } } catch (e) {} }, 1500);
