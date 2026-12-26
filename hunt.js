"use strict";
/* =====================================================================
   Hunt (GW2 projects): snip an achievement → a guide card.
   - Snip the achievement panel (or a category page). Windows' reader gives
     each line and where it sits; lines from the left-hand category list are
     ignored. Names are matched to the full GW2 achievement list.
   - If any matched achievement gives a mastery point, only those are hunted
     (a category page full of small ones → just the mastery one). Otherwise
     the achievement whose title the snip shows.
   - The card: one step per objective you haven't done (your progress from the
     API key), each with the wiki's lines about it and any named place turned
     into a waypoint chip; a link to the wiki page for each.
   Typing a name works too (and is the only way on the phone).
   ===================================================================== */
const huntNorm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9]/g, '');

async function huntIndex() { return (typeof achIndexV2 === 'function') ? achIndexV2() : loadIdx(); }

// which achievements a snip shows
async function huntFromLines(raw) {
  const idx = await huntIndex(); if (!idx) { toast('Couldn’t load the achievement list'); return []; }
  let width = 0; const lines = [];
  raw.forEach(l => { const w = /^@W\|(\d+)/.exec(l); if (w) { width = +w[1]; return; }
    const m = /^(-?\d+)\|(-?\d+)\|(.*)$/.exec(l); lines.push(m ? { x: +m[1], y: +m[2], t: m[3] } : { x: 1e9, y: 0, t: l }); });
  // the category list sits in the left third; the achievement itself is to the right of it
  const right = lines.filter(l => !width || l.x > width * 0.33);
  const byName = new Map(); idx.list.forEach(r => { const n = huntNorm(r[1]); if (n.length >= 4 && !byName.has(n)) byName.set(n, []); if (n.length >= 4) byName.get(n).push(r); });
  const hits = []; const seen = new Set();
  right.forEach(l => { const rows = byName.get(huntNorm(l.t)); if (!rows) return;
    // a name can belong to several achievements; prefer the one with a mastery point, then the meta (most objectives)
    const r = rows.slice().sort((a, b) => (b[5] ? 1 : 0) - (a[5] ? 1 : 0) || (b[4] || 1) - (a[4] || 1))[0];
    if (!seen.has(r[0])) { seen.add(r[0]); hits.push({ r, y: l.y }); } });
  if (!hits.length) return [];
  const mastery = hits.filter(h => h.r[5]);
  if (mastery.length) return mastery.slice(0, 3).map(h => h.r);
  return [hits.sort((a, b) => a.y - b.y)[0].r];   // no mastery point in view: the title at the top
}

/* ---- the wiki page, as plain lines ---- */
async function wikiLines(title) {
  const u = 'https://wiki.guildwars2.com/api.php?action=parse&format=json&prop=wikitext&redirects=1&origin=*&page=' + encodeURIComponent(title);
  const r = await fetch(u); if (!r.ok) return [];
  const j = await r.json(); let w = (j.parse && j.parse.wikitext && j.parse.wikitext['*']) || '';
  // strip templates (repeatedly for nesting), refs, tables, files, markup
  w = w.replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  for (let i = 0; i < 6; i++) w = w.replace(/\{\{(?:[^{}]|\{(?!\{)|\}(?!\}))*\}\}/g, m => {
    // keep the readable bit of a few location templates: {{coin|..}} no, {{item icon|Name}} → Name
    const p = m.slice(2, -2).split('|'); return /^(item icon|skill icon|trait icon|ach icon|achievement icon|location)$/i.test(p[0].trim()) && p[1] ? p[1] : '';
  });
  w = w.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/\[https?:\/\/\S+\s([^\]]+)\]/g, '$1').replace(/'{2,}/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
  return w.split('\n').map(s => s.replace(/^[*#:;]+\s*/, '').trim())
    .filter(s => s && !/^\{\||^\|\}|^\|-|^!|^__|^\[\[Category/i.test(s)).map(s => s.replace(/^\|\s*/, ''));
}

// named places in a line → chat codes, using the GW2 world-map names (waypoints.js cache)
function placeChips(line, zoneHint) {
  const c = typeof wpCache === 'function' ? wpCache() : null; if (!c) return line;
  if (!placeChips.idx || placeChips.at !== c._at) {
    const m = new Map();
    for (const k in c) { if (k === '_at') continue; const [name, map, wp] = c[k]; if (!name || name.length < 5) continue;
      const n = name.toLowerCase(); if (!m.has(n)) m.set(n, []); m.get(n).push({ id: +k, map, wp }); }
    placeChips.idx = [...m.entries()].sort((a, b) => b[0].length - a[0].length); placeChips.at = c._at;
  }
  let out = line; const low = line.toLowerCase(); const used = new Set();
  for (const [n, list] of placeChips.idx) {
    const i = low.indexOf(n); if (i < 0 || used.has(i)) continue;
    const before = low[i - 1], after = low[i + n.length];
    if ((before && /[a-z0-9]/.test(before)) || (after && /[a-z0-9]/.test(after))) continue;
    const pick = list.find(p => zoneHint && (huntNorm(p.map) === huntNorm(zoneHint) || low.includes(p.map.toLowerCase()))) || list.find(p => p.wp) || list[0];
    const id = pick.id, code = '[&' + btoa(String.fromCharCode(4, id & 255, (id >> 8) & 255, (id >> 16) & 255, (id >> 24) & 255)) + ']';
    const realStart = out.toLowerCase().indexOf(n); if (realStart < 0) continue;
    out = out.slice(0, realStart + n.length) + ' ' + code + out.slice(realStart + n.length);
    used.add(i); if (used.size >= 3) break;
  }
  return out;
}
const HUNT_ZONES = () => (typeof TREK_LOCS !== 'undefined' ? [...new Set(TREK_LOCS.map(r => r[1]))] : []);
function zoneIn(text) { const t = text.toLowerCase(); return HUNT_ZONES().sort((a, b) => b.length - a.length).find(z => t.includes(z.toLowerCase())) || ''; }

// the wiki lines that talk about one objective
function linesFor(objective, lines) {
  const zone = zoneIn(objective);
  const tail = objective.split(/\s[—–-]\s|—/).pop().trim();
  const keys = [objective, tail, zone].filter(k => k && k.length >= 5).map(k => k.toLowerCase());
  const words = objective.toLowerCase().split(/[^a-z0-9']+/).filter(w => w.length >= 5);
  let hit = lines.filter(l => { const t = l.toLowerCase(); return keys.some(k => t.includes(k)); });
  if (!hit.length && words.length >= 2) hit = lines.filter(l => { const t = l.toLowerCase(); return words.filter(w => t.includes(w)).length >= 2; });
  return { zone, lines: [...new Set(hit)].slice(0, 5) };
}

async function huntCard(r, gameId) {
  const [id, name, req, , max, mreg] = r;
  toast('Hunting ' + name + '…');
  let det = null, prog = null, lines = [];
  try { det = await gw2Details(id); } catch (e) {}
  try { const k = gw2Key(); if (k) prog = (await gw2Progress(k, true)).get(id) || null; } catch (e) {}
  try { if (typeof loadWpNames === 'function') await loadWpNames(); } catch (e) {}
  try { lines = await wikiLines(name); } catch (e) {}
  const doneBits = (prog && prog.bits) || [];
  const objectives = det && det.bits.length ? det.bits.map((t, i) => ({ t, i, done: doneBits.includes(i) })) : [];
  const title = name + (mreg ? ' · mastery point' : '');
  let c = state.cards.find(x => x.huntId === id && x.gameId === gameId && x.col !== 'archive');
  const fresh = !c;
  if (!c) { c = newCard(title, 'todo', gameId); c.huntId = id; }
  const wiki = 'https://wiki.guildwars2.com/index.php?search=' + encodeURIComponent(name) + '&go=Go';
  c.links = [{ id: uid(), url: wiki, title: 'Wiki: ' + name }];
  const intro = lines.filter(l => l.length > 40).slice(0, 2);
  if (objectives.length) {
    c.items = objectives.filter(o => !o.done).map(o => {
      const f = linesFor(o.t, lines);
      return { id: uid(), text: o.t, done: false, links: [{ id: uid(), url: 'https://wiki.guildwars2.com/index.php?search=' + encodeURIComponent(o.t) + '&go=Go', title: 'Wiki: ' + o.t }], images: [],
        notes: f.lines.length ? f.lines.map(l => placeChips(l, f.zone)).join('\n') : (f.zone ? 'The wiki has no exact spot for this one — it’s somewhere in ' + f.zone + '.' : 'No location on the wiki page — see its link.') };
    });
  } else {
    // a count achievement (no named objectives): one step, with the walkthrough
    const walk = lines.filter(l => l.length > 25).slice(0, 8).map(l => placeChips(l, zoneIn(l)));
    c.items = [{ id: uid(), text: (req || name) + (max > 1 ? ` (${(prog && prog.current) || 0}/${max})` : ''), done: false, links: [], images: [], notes: walk.join('\n') }];
  }
  const left = items(c).length, total = objectives.length || 1;
  c.note = [req, `${left} of ${total} left` + (prog ? '' : ' (add your GW2 API key in ⋯ to skip the ones you’ve done)'), intro.length ? 'Wiki: ' + intro[0] : ''].filter(Boolean).join(' · ');
  touch(c); save();
  return { c, fresh };
}

/* ---- the sheet ---- */
function buildHuntSheet() {
  if ($('#huntOv')) return;
  const ov = document.createElement('div'); ov.className = 'ovl'; ov.id = 'huntOv';
  ov.innerHTML = `<div class="place-card trek-card">
    <div class="up-h">Hunt an achievement</div>
    <div class="trek-drop" id="huntDrop" tabindex="0"></div>
    <input id="huntIn" type="text" placeholder="…or type its name" autocomplete="off" spellcheck="false">
    <div class="trek-sugg" id="huntSugg"></div>
    <div class="trek-foot"><span class="trek-time" id="huntMsg"></span><button class="btn ghost" id="huntClose">Close</button></div></div>`;
  $('#widget').appendChild(ov);
  const inp = $('#huntIn');
  inp.oninput = renderHuntSugg;
  inp.onkeydown = e => { if (e.key === 'Enter') { const b = $('#huntSugg .trek-opt'); if (b) b.click(); } else if (e.key === 'Escape') closeHunt(); };
  ov.addEventListener('paste', e => { const f = [...(e.clipboardData && e.clipboardData.items || [])].find(i => i.type.startsWith('image/')); if (!f) return; e.preventDefault(); huntRead(f.getAsFile()); });
  $('#huntClose').onclick = closeHunt;
  ov.onclick = e => { if (e.target === ov) closeHunt(); };
}
function huntDropText(msg) {
  const d = $('#huntDrop'); if (!d) return;
  const phone = document.documentElement.classList.contains('android') || document.body.classList.contains('android');
  d.innerHTML = phone ? '<b>Type the achievement’s name below</b><span class="trek-sub">Reading snips works on the PC app.</span>'
    : `<span class="trek-live"></span><b>Watching for a snip</b> — snip the achievement in the game.<span class="trek-sub">${msg || 'A category page works too: only the ones that give a mastery point are hunted. Ctrl+V here works as well.'}</span>`;
}
async function renderHuntSugg() {
  const box = $('#huntSugg'); box.textContent = '';
  const q = huntNorm($('#huntIn').value); if (q.length < 3) return;
  const idx = await loadIdx(); if (!idx) return;
  const words = $('#huntIn').value.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = idx.list.filter(r => { const n = r[1].toLowerCase(); return huntNorm(r[1]).startsWith(q) || words.every(w => n.includes(w)); })
    .sort((a, b) => (b[5] ? 1 : 0) - (a[5] ? 1 : 0) || (huntNorm(b[1]).startsWith(q) ? 1 : 0) - (huntNorm(a[1]).startsWith(q) ? 1 : 0) || a[1].length - b[1].length).slice(0, 6);
  hits.forEach((r, i) => {
    const b = document.createElement('button'); b.className = 'trek-opt' + (i === 0 ? ' first' : '');
    b.innerHTML = '<span></span><small></small>'; b.firstChild.textContent = r[1]; b.lastChild.textContent = r[5] ? '★ mastery point' : '';
    b.onclick = () => huntGo([r]); box.appendChild(b);
  });
}
let huntQueue = Promise.resolve();
function huntRead(blob) { huntQueue = huntQueue.then(() => huntReadOne(blob)); return huntQueue; }
async function huntReadOne(blob) {
  huntDropText('Reading…');
  try {
    const bmp = await createImageBitmap(blob);
    const cv = document.createElement('canvas'); cv.width = bmp.width * 2; cv.height = bmp.height * 2;
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, cv.width, cv.height);
    const raw = await ipcRenderer.invoke('ocr-image', cv.toDataURL('image/png'), { pos: true });
    if (!Array.isArray(raw)) { huntDropText('Couldn’t read that snip — type the name instead.'); return; }
    const found = await huntFromLines(raw);
    if (!found.length) { huntDropText('No achievement name found in that snip — try snipping the panel with its title, or type it.'); return; }
    await huntGo(found);
  } catch (e) { huntDropText('Couldn’t read that snip — type the name instead.'); }
}
async function huntGo(rows) {
  const gid = state.currentGame; let last = null;
  for (const r of rows) { try { last = await huntCard(r, gid); } catch (e) { toast('Couldn’t build ' + r[1]); } }
  if (typeof softChime === 'function') softChime();
  if (!last) return;
  closeHunt(); openCard = last.c.id; state.boardCol = last.c.col; save(); show('board'); renderBoard();
  toast(rows.length > 1 ? `${rows.length} hunt cards ready (${rows.map(r => r[1]).join(', ')})` : `Hunt card ready · ${rows[0][1]}`);
}
let huntOpen = false;
function openHunt() { buildHuntSheet(); huntDropText(); $('#huntIn').value = ''; $('#huntSugg').textContent = ''; huntOpen = true;
  $('#huntOv').classList.add('show'); interactive(true); ipcRenderer.send('clip-watch', true); huntIndex(); if (typeof loadWpNames === 'function') loadWpNames();
  setTimeout(() => $('#huntIn').focus(), 30); }
function closeHunt() { const ov = $('#huntOv'); if (ov) ov.classList.remove('show'); huntOpen = false; ipcRenderer.send('clip-watch', false); interactive(curTab !== 'clock'); }
ipcRenderer.on('clip-image', async (_e, dataUrl) => { if (!huntOpen) return; try { huntRead(await (await fetch(dataUrl)).blob()); } catch (er) {} });

(() => {
  const b = document.createElement('button'); b.className = 'winbtn'; b.id = 'huntBtn'; b.title = 'Hunt: snip an achievement, get a guide';
  b.setAttribute('aria-label', 'Hunt an achievement');
  b.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
  b.onclick = openHunt; $('#widget').appendChild(b);
  const phone = () => document.documentElement.classList.contains('android') || document.body.classList.contains('android');
  const sync = () => b.classList.toggle('show', !phone() && typeof isGw2Project === 'function' && isGw2Project());
  sync(); setInterval(sync, 2000);
})();
