"use strict";
/* Guild Trek locations: name, zone, closest waypoint. Source: wiki.guildwars2.com/wiki/Guild_Trek (Dec 2026). */
const TREK_LOCS = [["Altar Brook Lair","Queensdale","Crossing"],["Anthem's Hold","Cursed Shore","Shipwreck Rock"],["Anya's Patch","Diessa Plateau","Nolan"],["Arctodus Haunt","Wayfarer Foothills","Vendrake's Homestead"],["Backroot Fountain","The Grove","Reckoner's"],["Badjelly Kelpbed","Snowden Drifts","Valslake"],["Bandit's Cabbage Patch","Harathi Hinterlands","Wynchona Rally Point"],["Beetlestone Mirador","Queensdale","Beetletun"],["Black Lion Root Cellar","The Grove","Reckoner's"],["Blackblade Butte","Diessa Plateau","Font of Rhand"],["Blasted Sepulchre","Diessa Plateau","Blasted Moors"],["Bluup's Comeuppance","Rata Sum","Research"],["Brandstrike Dig","Fields of Ruin","Helliot Mine"],["Briarthorn Barrier","Caledon Forest","Spiral"],["Broken Falls Courtyard","Black Citadel","Ruins of Rin"],["Broodmother Falls","Frostgorge Sound","Yak's Bend"],["Brothers' Notch","Hoelbrak","Hero's Compass"],["Burstbubble Blind","Blazeridge Steppes","Tumok's"],["Cache of the Pursued","Cursed Shore","Caer Shadowfain"],["Cademkrall Overlook","Plains of Ashford","Watchcrag Tower"],["Canyonweb Cave","Blazeridge Steppes","Brandview"],["Captain's Berth","Malchor's Leap","Lights"],["Castavall Corner","Bloodtide Coast","Castavall"],["Cathedral's Cavity","Malchor's Leap","Union"],["Cave Bear Cache","Snowden Drifts","Snowhawk Landing"],["Cave Spider Nidus","Lornar's Pass","Pinnacle Enclave"],["Claypool Bailey","Queensdale","Claypool"],["Constellation Parapet","The Grove","Reckoner's"],["Corruption's Teeth","Frostgorge Sound","Drakkar"],["Covington's Stowage","Bloodtide Coast","Laughing Gull"],["Cutthroat's Rest","Gendarran Fields","Brigantine"],["Cymbel's Glen","Fields of Ruin","Ogre Road"],["Dawngleam Pergola","The Grove","Ronan's"],["Deepmire Diver","Mount Maelstrom","Oxbow Isle"],["Defiled Delve","Kessex Hills","Darkwound"],["Delight's Balcony","Malchor's Leap","Pagga's"],["Destiny's Guildhall","Queensdale","Shaemoor"],["Dirtclaw Cleft","Iron Marches","Bloodfin Lake"],["Doefalls Court","Plains of Ashford","Ascalon City"],["Drakecleft Shelf","Fields of Ruin","Fangfury Watch"],["Drakehatch Shore","Diessa Plateau","Breachwater"],["Droknah Gate","Mount Maelstrom","Old Sledge Site"],["Drowned Plaza","Straits of Devastation","Signal Peak"],["East End Falls","Brisban Wildlands","East End"],["Eastlurk Alley","Divinity's Reach","Dwayna"],["Elise's Surprise","Harathi Hinterlands","Demetra"],["Ettinbreath Lair","Lornar's Pass","Demon's Maw"],["Fathom Five Forcefield","Straits of Devastation","Vesper Bell"],["Fawcett's Porch","Harathi Hinterlands","Arca"],["Fire Imp Pocket","Mount Maelstrom","Maelstrom's"],["Firefrog Springs","Sparkfly Fen","Flamefrog"],["Firewatch Flybridge","Iron Marches","Firewatch Encampment"],["Fisher's Crag","Metrica Province","Old Golem Factory"],["Flakk's Lapidary Nook","Rata Sum","Accountancy"],["Forager's Midden","Dredgehaunt Cliffs","Steelbrachen"],["Forbidden Shear","Malchor's Leap","Murmur"],["Foreman's Recess","Dredgehaunt Cliffs","Dociu"],["Forgotten Grotto","Blazeridge Steppes","Terra Carorunda"],["Founder's Flagon Hearth","Fields of Ruin","Kestrel"],["Freestand Scaffold","Black Citadel","Ruins of Rin"],["Frozen Antrum","Timberline Falls","White Paper"],["Gallow Canyons","Brisban Wildlands","Gallowfields"],["Gardenroot Alcove","The Grove","Reckoner's"],["Gnashar's Viewpoint","Brisban Wildlands","Wendon"],["Green Moa Paddock","Caledon Forest","Caledon Haven"],["Grenth's Pavillion","Divinity's Reach","Grenth"],["Grimsdottir's Duty","Hoelbrak","Shelter Rock"],["Guardian Overwatch","Harathi Hinterlands","Grey Gritta's"],["Hawkeye Perch","Timberline Falls","Serpent"],["Heart Speaks Notch","Fireheart Rise","Apostate"],["Heartwoods Honey Cache","Queensdale","Phinney"],["Heidi's Showpiece","Harathi Hinterlands","Seraph's Landing"],["Hermit's Roost","Fields of Ruin","Rosko's Campsite"],["Hidden Owl Distillery","Snowden Drifts","Owl"],["Holystone Sanctum","Diessa Plateau","Sanctum"],["Icewurm Trench","Frostgorge Sound","Dimotiki"],["Ideation Leap","Rata Sum","Incubation"],["Imphaunt Hallow","Caledon Forest","Wychmire"],["Irondock Viewpoint","Plains of Ashford","Duskrend Overlook"],["Isenfell Wash","Snowden Drifts","Isenfall"],["Isgarren Viewpoint","Kessex Hills","Darkwound"],["Jaguar Pride Den","Metrica Province","Muridian"],["Junker's Apex","Black Citadel","Junker's"],["Kaldar's Hot Seat","Hoelbrak","Eastern Watchpost"],["Kari's Hot Spot","Kessex Hills","Cereboth"],["Kegbrawl Watch","Hoelbrak","Hero's Compass"],["Kevach's Strongroom","Wayfarer Foothills","Lostvyrm Cave"],["Lakebottom Underpass","Queensdale","Ojon's Lumbermill"],["Lawen Grotto","Gendarran Fields","First Haven"],["Lightfoot Dock","Straits of Devastation","Thunderhead"],["Lily's Bivvy","Fireheart Rise","Icespear's"],["Lionguard Larder","Wayfarer Foothills","Twinspur Haven"],["Lychcroft Wardenship","Kessex Hills","Shadowheart Site"],["Magihedron Corner","Rata Sum","Metrical Court"],["Master Control LIN39","Metrica Province","Muridian"],["Melandru's Fount","Divinity's Reach","Melandru"],["Meltwater Cave","Timberline Falls","Scale Strand"],["Mina's Target Shoot","Divinity's Reach","Commons"],["Mistriven Shelf","Lornar's Pass","Mistriven"],["Moleberia Prison","Wayfarer Foothills","Halvaunt"],["Monument to the Ancient One","Southsun Cove","Owain's Refuge"],["Narrowkraal Crossing","Fields of Ruin","Ogre Road"],["Necrolith Landing","The Grove","Caledon"],["Orecart Hoist","Fireheart Rise","Pig Iron"],["Orvanic Sourcewaters","Sparkfly Fen","Ocean's Gullet"],["Osenfold Counterweights","Wayfarer Foothills","Osenfold"],["Overlord Lodge","Kessex Hills","Overlord's"],["Phasmatis Prospect","Plains of Ashford","Irondock Shipyard"],["Pochtecatl's Desire","Bloodtide Coast","Jelako"],["Port Authority Lost & Found","Rata Sum","Port"],["Portmatt's Promontory","Bloodtide Coast","Sorrowful"],["Provatum Carcer","Fireheart Rise","Keeper's"],["Ramview Peak","Dredgehaunt Cliffs","Travelen's"],["Raptor's Aerie","Iron Marches","Town of Cowlfang's Star"],["Raptor's Perch","Gendarran Fields","Winter Haven"],["Rata Pten Portico","Mount Maelstrom","Criterion"],["Raven Nook","Hoelbrak","Raven"],["Reef Drake Nesting Grounds","Southsun Cove","Pearl Islet"],["Restless Footings","Mount Maelstrom","Irwin Isle"],["Reverberant's Watch","Wayfarer Foothills","Darkriven"],["Risewild Green","Bloodtide Coast","Remanda"],["Rurik's View","Divinity's Reach","Rurikton"],["Saltflood Altar","Sparkfly Fen","Saltflood"],["Sandwurm Prowl","Southsun Cove","Pearl Islet"],["Scholar's Blind","Dredgehaunt Cliffs","Toran Hollow"],["Scourgejaw Watchtower","Iron Marches","Village of Scalecatch"],["Scriptorium Nook","Black Citadel","Factorium"],["Sea Scorpion's Eye","Cursed Shore","Meddler's"],["Sentinel Sink","Iron Marches","Brandwatch Encampment"],["Sepulchre Skylight","Straits of Devastation","Rally"],["Sharkhollow's Edge","Blazeridge Steppes","Twin Sisters"],["Shattered Loft","Sparkfly Fen","Fort Cadence"],["Siamoth Refuge","Sparkfly Fen","Brackwater"],["Skalecatch Butcher Shop","Iron Marches","Village of Scalecatch"],["Skalefound Cove","Fireheart Rise","Tuyere Command Post"],["Skalesplash Falls","Timberline Falls","Okarinoo"],["Skalestash Hideaway","Plains of Ashford","Greysteel Armory"],["Skelknest Borehole","Frostgorge Sound","Slough of Despond"],["Skibo Hall Dormitory","Rata Sum","Auxiliary"],["Skyshine Scratch","Harathi Hinterlands","Grey Gritta's"],["Snowden Safehouse","Snowden Drifts","Snowdrift Haven"],["Snowhowl Den","Snowden Drifts","Snowhawk Landing"],["Soggorsort Rotunda","Caledon Forest","Titan's Staircase"],["Soren Draa Rest Stop","Metrica Province","Soren Draa"],["Source of Lament","Frostgorge Sound","Skyheight Steading"],["Sparwind's Lounge","Black Citadel","Imperator's"],["Spectrehaunt Socket","Malchor's Leap","Lights"],["Steamscrap Overlook","Lornar's Pass","Lamentation"],["Steampipe Perch","Southsun Cove","Lion Point"],["Steamy Steps","Southsun Cove","Lion Point"],["Steelband's Tunnel","Blazeridge Steppes","Tumok's"],["Stentor Shelter","Straits of Devastation","Signal Peak"],["Stonebore Spiderhole","Gendarran Fields","Talajian"],["Strongpaw's Garden","Diessa Plateau","Nageling"],["Tactical Retreat","Cursed Shore","Shipwreck Rock"],["Talus Steps","Timberline Falls","Talus"],["Tarstar Copse","Fireheart Rise","Apostate"],["Tekki's Drawing Board","Brisban Wildlands","Ulta Metamagicals"],["Thaumanova Spillway","Metrica Province","Muridian"],["The Karka Klub","Southsun Cove","Pearl Islet"],["The People's Deadlock","Frostgorge Sound","Groznev"],["The Workers' Stores","Dredgehaunt Cliffs","Grey Road"],["Togatl Shore","Kessex Hills","Viathan"],["Tower of Tribulation","Dredgehaunt Cliffs","Tribulation"],["Toxal Spill","Brisban Wildlands","Dry Top Entry"],["Trader's Stash","Hoelbrak","Wolf"],["Trolltrap Pit","Lornar's Pass","Durmand Priory"],["Turai Tavern Stillroom","Divinity's Reach","Balthazar"],["Ulta Scraproom","Brisban Wildlands","Ulta Metamagicals"],["Unseen Scratch","Caledon Forest","Caledon Haven"],["Upsilon Hyperboloid","Malchor's Leap","Waste Hollows"],["Usharr's Threshold","Sparkfly Fen","Toade's Head"],["Vacant Hermitage","Blazeridge Steppes","Guardian Stone"],["Venison Hollow","Lornar's Pass","Vanjir's Stead"],["Verdance Font","Cursed Shore","Verdance"],["Vizier's Anteport","Straits of Devastation","Lone Post"],["Wassa's Terrace","Gendarran Fields","First Haven"],["Watchpoint Decimus","Plains of Ashford","Guardpoint Decimus"],["Wheelport Pub","Black Citadel","Mustering Ground"],["Whitland Sinkhole","Mount Maelstrom","Old Sledge Site"],["Widd's Folly","Caledon Forest","Mabon"],["Wikk's Gate","Timberline Falls","Valance Tutory"],["Wildflame Monitor","Metrica Province","Soren Draa"],["Winterknell Impasse","Cursed Shore","R&D"],["Wrelk's Salon","Gendarran Fields","Almuten"]];

/* =====================================================================
   Guild Trek helper (GW2 projects). The game doesn't share trek targets,
   so you bring them in two ways, and Left Off does the rest:
   - Snip: Ctrl+V a snip of the Missions tab. Windows' own text reader (offline,
     main.js 'ocr-image') reads the names; they're matched to the 185 locations.
     "Time Remaining" sets the timer. Paste as many snips as you need.
   - Type: 3–4 letters per target, pick from the suggestions.
   Then one card: steps grouped by zone, each with its waypoint chip, the timer
   started, and the card leaves Now by itself after the trek ends.
   ===================================================================== */
const trekNorm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9]/g, '');
const TREK_IDX = TREK_LOCS.map(([name, zone, wp]) => ({ name, zone, wp, n: trekNorm(name) }));

function trekLev(a, b) {   // edit distance, for OCR slips like "Stentor Sheiter"
  if (Math.abs(a.length - b.length) > 3) return 99;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// one OCR line → a location, or null
function trekMatchLine(line) {
  const n = trekNorm(line); if (n.length < 5) return null;
  let best = null, bd = 99;
  for (const L of TREK_IDX) {
    if (n === L.n || (n.includes(L.n) && L.n.length >= 6)) return L;
    const d = trekLev(n, L.n); if (d < bd) { bd = d; best = L; }
  }
  return best && bd <= Math.max(2, Math.floor(best.n.length / 6)) ? best : null;
}
function trekSuggest(q) {
  const n = trekNorm(q); if (n.length < 2) return [];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return TREK_IDX.map(L => {
    const nm = L.name.toLowerCase(), z = L.zone.toLowerCase();
    let s = 0;
    if (L.n.startsWith(n)) s = 3;
    else if (nm.split(/[\s'-]+/).some(w => w.startsWith(words[0])) && words.every(w => nm.includes(w))) s = 2;
    else if (L.n.includes(n)) s = 1.5;
    else if (words.every(w => (nm + ' ' + z).includes(w))) s = 1;
    return { L, s };
  }).filter(x => x.s).sort((a, b) => b.s - a.s || a.L.name.localeCompare(b.L.name)).slice(0, 6).map(x => x.L);
}

// waypoint name + zone → chat code, from the GW2 world-map names waypoints.js keeps
function trekCode(wp, zone) {
  const c = typeof wpCache === 'function' ? wpCache() : null; if (!c) return '';
  const want = trekNorm(wp); let hit = 0, any = 0;
  for (const k in c) { if (k === '_at') continue; const e = c[k]; if (!e[2] || trekNorm(e[0]) !== want) continue;
    if (trekNorm(e[1]) === trekNorm(zone)) { hit = +k; break; } if (!any) any = +k; }
  const id = hit || any; if (!id) return '';
  const b = String.fromCharCode(4, id & 255, (id >> 8) & 255, (id >> 16) & 255, (id >> 24) & 255);
  return '[&' + btoa(b) + ']';
}

let trekPick = [], trekSecs = 0;
const isGw2Project = () => { const g = state.games.find(x => x.id === state.currentGame); return !!g && /guild\s*wars|gw2/i.test(g.name || ''); };

function trekAdd(L) { if (!L || trekPick.includes(L)) return false; trekPick.push(L); renderTrekSheet(); return true; }

function buildTrekSheet() {
  if ($('#trekOv')) return;
  const ov = document.createElement('div'); ov.className = 'ovl'; ov.id = 'trekOv';
  ov.innerHTML = `<div class="place-card trek-card">
    <div class="up-h">Guild Trek</div>
    <div class="trek-drop" id="trekDrop" tabindex="0">📋 <b>Ctrl+V a snip</b> of the trek list <span class="trek-sub">(as many as you need — each adds what it reads)</span></div>
    <div class="trek-inrow"><input id="trekIn" type="text" placeholder="…or type 3–4 letters of a target" autocomplete="off" spellcheck="false"></div>
    <div class="trek-sugg" id="trekSugg"></div>
    <div class="trek-list" id="trekList"></div>
    <div class="trek-foot"><span class="trek-time" id="trekTime"></span>
      <button class="btn ghost" id="trekClose">Cancel</button><button class="btn" id="trekGo">Make the card</button></div></div>`;
  $('#widget').appendChild(ov);
  const inp = $('#trekIn');
  inp.oninput = () => renderTrekSugg();
  inp.onkeydown = e => {
    if (e.key === 'Enter') { const s = trekSuggest(inp.value); if (s[0] && trekAdd(s[0])) { inp.value = ''; renderTrekSugg(); } }
    else if (e.key === 'Escape') closeTrek();
  };
  ov.addEventListener('paste', trekPaste);
  $('#trekDrop').onclick = () => $('#trekDrop').focus();
  $('#trekClose').onclick = closeTrek;
  $('#trekGo').onclick = makeTrekCard;
  ov.onclick = e => { if (e.target === ov) closeTrek(); };
}
function renderTrekSugg() {
  const box = $('#trekSugg'); box.textContent = '';
  trekSuggest($('#trekIn').value).forEach((L, i) => {
    const b = document.createElement('button'); b.className = 'trek-opt' + (i === 0 ? ' first' : '') + (trekPick.includes(L) ? ' got' : '');
    b.innerHTML = '<span></span><small></small>'; b.firstChild.textContent = L.name; b.lastChild.textContent = L.zone;
    b.onclick = () => { trekAdd(L); $('#trekIn').value = ''; renderTrekSugg(); $('#trekIn').focus(); };
    box.appendChild(b);
  });
}
function renderTrekSheet() {
  const box = $('#trekList'); if (!box) return; box.textContent = '';
  if (!trekPick.length) box.innerHTML = '<div class="up-empty">No targets yet.</div>';
  trekPick.forEach(L => {
    const r = document.createElement('div'); r.className = 'trek-row';
    r.innerHTML = '<span class="tn"></span><span class="tz"></span><button class="icon-btn" title="Remove">✕</button>';
    r.querySelector('.tn').textContent = L.name; r.querySelector('.tz').textContent = L.zone;
    r.querySelector('button').onclick = () => { trekPick = trekPick.filter(x => x !== L); renderTrekSheet(); };
    box.appendChild(r);
  });
  const mins = trekSecs ? `${Math.floor(trekSecs / 60)}:${pad(trekSecs % 60)} left (from the snip)` : trekPick.length ? `timer: ${trekPick.length > 15 ? 20 : trekPick.length > 5 ? 17 : 15} min` : '';
  $('#trekTime').textContent = (trekPick.length ? trekPick.length + ' target' + (trekPick.length > 1 ? 's' : '') + ' · ' : '') + mins;
  $('#trekGo').disabled = !trekPick.length;
}

// a snip pasted with Ctrl+V
async function trekPaste(e) {
  const file = [...(e.clipboardData && e.clipboardData.items || [])].find(i => i.type.startsWith('image/'));
  if (!file) return;
  e.preventDefault();
  trekRead(file.getAsFile(), false);
}
// a snip copied while you stay in the game (clipboard watch, main.js 'clip-image')
ipcRenderer.on('clip-image', async (_e, dataUrl) => {
  if (!$('#trekOv') || !$('#trekOv').classList.contains('show')) return;
  try { trekRead(await (await fetch(dataUrl)).blob(), true); } catch (er) {}
});
let trekSnips = 0, trekQueue = Promise.resolve();
// scale it up (GW2's font reads better bigger), hand it to Windows OCR, match the lines. One at a time.
function trekRead(blob, fromWatch) { trekQueue = trekQueue.then(() => trekReadOne(blob, fromWatch)); return trekQueue; }
async function trekReadOne(blob, fromWatch) {
  const drop = $('#trekDrop'); drop.classList.add('busy');
  try {
    const bmp = await createImageBitmap(blob);
    const cv = document.createElement('canvas'); cv.width = bmp.width * 2; cv.height = bmp.height * 2;
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, cv.width, cv.height);
    const lines = await ipcRenderer.invoke('ocr-image', cv.toDataURL('image/png'));
    if (!Array.isArray(lines)) { toast(lines && lines.error ? 'Couldn’t read it: ' + lines.error : 'Couldn’t read the snip — type the names instead'); return; }
    trekSnips++;
    let added = 0;
    lines.forEach(l => {
      const t = /time\s*remaining\s*:?\s*(\d+)\s*m\D*(\d+)\s*s/i.exec(l); if (t) { trekSecs = +t[1] * 60 + +t[2]; trekSecsAt = Date.now(); }
      const L = trekMatchLine(l); if (L && trekAdd(L)) added++;
    });
    renderTrekSheet();
    // in the game you can't see the widget: a soft chime says "got it"
    if (fromWatch && added && typeof softChime === 'function') softChime();
    toast(added ? `Found ${added} target${added > 1 ? 's' : ''} — snip the next part of the list` : 'No targets found in that snip');
  } catch (er) { toast('Couldn’t read the snip — type the names instead'); if (typeof logErr === 'function') logErr('trek-ocr', er); }
  finally { drop.classList.remove('busy'); renderTrekDrop(); }
}
function renderTrekDrop() {
  const d = $('#trekDrop'); if (!d) return;
  if (document.documentElement.classList.contains('android') || document.body.classList.contains('android')) { d.innerHTML = '<b>Type the targets below</b><span class="trek-sub">Reading snips works on the PC app.</span>'; return; }
  d.innerHTML = `<span class="trek-live"></span><b>Watching for snips</b> — stay in the game: snip, scroll, snip.
    <span class="trek-sub">${trekSnips ? trekSnips + ' snip' + (trekSnips > 1 ? 's' : '') + ' read · ' : ''}each one adds what it finds (a soft chime = found). Ctrl+V here works too.</span>`;
}
let trekSecsAt = 0;

function makeTrekCard() {
  if (!trekPick.length) return;
  const d = new Date();
  const c = newCard(`Guild Trek · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} (${trekPick.length})`, 'now', state.currentGame);
  // zones with the most targets first, so one trip clears the most marks
  const byZone = {};
  trekPick.forEach(L => (byZone[L.zone] = byZone[L.zone] || []).push(L));
  const zones = Object.keys(byZone).sort((a, b) => byZone[b].length - byZone[a].length || a.localeCompare(b));
  const its = items(c);
  zones.forEach(z => byZone[z].forEach(L => {
    const code = trekCode(L.wp, L.zone);
    its.push({ id: uid(), text: `${L.name} · ${code || L.wp + ' WP'}`, done: false, notes: `${L.zone} · ${L.wp} Waypoint`,
      links: [{ id: uid(), url: 'https://wiki.guildwars2.com/index.php?search=' + encodeURIComponent(L.name) + '&go=Go', title: 'Wiki: ' + L.name }], images: [], autoTitle: false });
  }));
  // time left: what the snip said (minus the seconds since), else the trek size
  let secs = trekSecs ? Math.max(60, trekSecs - Math.round((Date.now() - trekSecsAt) / 1000)) : (trekPick.length > 15 ? 20 : trekPick.length > 5 ? 17 : 15) * 60;
  c.note = zones.map(z => `${z} ${byZone[z].length}`).join(' · ');
  c.trekEnds = Date.now() + secs * 1000;
  touch(c); save();
  try {
    $('#timerReset').click();
    $('#tH').value = 0; $('#tM').value = Math.floor(secs / 60); $('#tS').value = secs % 60;
    timerRemaining = secs; state.timerNote = 'Guild Trek'; if ($('#timerNote')) $('#timerNote').value = 'Guild Trek'; $('#timerStart').click();
  } catch (e) {}
  if (state.calm) state.trailCard[state.currentGame] = c.id;
  trekPick = []; trekSecs = 0; closeTrek(); openCard = state.calm ? null : c.id; state.boardCol = 'now'; save(); show('board'); renderBoard();
  toast(`Trek card ready · ${zones.length} zone${zones.length > 1 ? 's' : ''} · timer started`);
}

function openTrek() { buildTrekSheet(); if (typeof loadWpNames === 'function') loadWpNames(); trekSnips = 0; renderTrekDrop(); renderTrekSheet(); renderTrekSugg();
  $('#trekOv').classList.add('show'); interactive(true); ipcRenderer.send('clip-watch', true); setTimeout(() => $('#trekDrop').focus(), 30); }
function closeTrek() { const ov = $('#trekOv'); if (ov) ov.classList.remove('show'); ipcRenderer.send('clip-watch', false); interactive(curTab !== 'clock'); }

// a trek card leaves Now by itself 5 minutes after the trek ends
setInterval(() => {
  let moved = 0;
  state.cards.forEach(c => { if (c.trekEnds && c.col === 'now' && Date.now() > c.trekEnds + 5 * 60e3) { c.col = 'archive'; touch(c); moved++; } });
  if (moved) { save(); renderBoard(); }
}, 60e3);

// button: shows on GW2 projects only
(() => {
  const b = document.createElement('button'); b.className = 'winbtn'; b.id = 'trekBtn'; b.title = 'Guild Trek: snip or type the targets';
  b.setAttribute('aria-label', 'Guild Trek');
  b.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></svg>';
  b.onclick = openTrek;
  $('#widget').appendChild(b);
  const sync = () => b.classList.toggle('show', isGw2Project());
  sync(); setInterval(sync, 2000);
})();
