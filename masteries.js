"use strict";
/* =====================================================================
   Mastery points → a card, least work first.
   Finds every achievement whose reward is a mastery point for a region
   (Central Tyria by default), drops the ones you've finished, and sorts the
   rest by how much is left (objectives or count). The game doesn't say how
   long things take, so "left" is the honest stand-in: 1 of 1 goes before 12 of 15.
   Each step's notes list the objectives you still need. For a full guide on one,
   use Hunt (the binoculars) with a snip of it.
   Uses your GW2 API key (project ⋯ panel, this PC only) and the achievement
   list here.js keeps (rebuilt once if it's from before build 66).
   ===================================================================== */
const MASTERY_REGIONS = [['Tyria', 'Central Tyria'], ['Maguuma', 'Heart of Thorns'], ['Desert', 'Path of Fire'], ['Tundra', 'Icebrood Saga'],
  ['Jade', 'End of Dragons'], ['Sky', 'Secrets of the Obscure'], ['Wild', 'Janthir Wilds'], ['Magic', 'Visions of Eternity']];

async function achIndexV2() {
  let idx = await loadIdx();
  if (!idx || idx.v !== 2) { toast('Updating the achievement list (once, about 20 s)…'); idx = await buildIdx(true); }
  return idx;
}

async function masteryPointCard(region, gameId) {
  const key = gw2Key(); if (!key) { toast('Add your GW2 API key first (in this ⋯ panel)'); return; }
  const label = (MASTERY_REGIONS.find(r => r[0] === region) || [region, region])[1];
  toast('Looking for ' + label + ' mastery points…');
  let idx, prog, cats;
  try { [idx, prog, cats] = await Promise.all([achIndexV2(), gw2Progress(key, true), gw2Cats().catch(() => [])]); }
  catch (e) { toast(e.status === 401 || e.status === 403 ? 'Your API key was refused — check it in ⋯' : 'Couldn’t reach the GW2 API'); return; }
  if (!idx) { toast('Couldn’t load the achievement list'); return; }
  const catOf = {}; (cats || []).forEach(c => (c.achievements || []).forEach(a => { if (!catOf[a]) catOf[a] = c.name; }));
  const all = idx.list.filter(r => r[5]);
  const mine = all.filter(r => r[5] === region);
  if (!mine.length) { toast('No ' + label + ' mastery points found (regions in the list: ' + [...new Set(all.map(r => r[5]))].join(', ') + ')'); return; }
  const open = mine.map(r => {
    const p = prog && prog.get(r[0]); const max = r[4] || 1;
    if (p && p.done) return null;
    const cur = Math.min(max, (p && p.current) || 0);
    return { id: r[0], name: r[1], req: r[2], max, cur, left: max - cur, cat: catOf[r[0]] || '', bits: (p && p.bits) || [] };
  }).filter(Boolean).sort((a, b) => a.left - b.left || a.max - b.max || a.name.localeCompare(b.name));
  const done = mine.length - open.length;

  let c = state.cards.find(x => x.masteryPoints === region && x.gameId === gameId && x.col !== 'archive');
  const fresh = !c;
  if (!c) { c = newCard(label + ' mastery points', 'todo', gameId); c.masteryPoints = region; }
  const old = {}; items(c).forEach(it => { if (it.aid) old[it.aid] = it; });
  c.items = open.map(a => {
    const it = old[a.id] || { id: uid(), links: [], images: [] };
    Object.assign(it, {
      aid: a.id, done: false,
      text: `${a.name} — ${a.left} of ${a.max} left${a.cat && a.cat !== a.name ? ' · ' + a.cat : ''}`,
      notes: (it.notes && it.notesFilled) ? it.notes : (a.req || ''),
    });
    if (!it.links.length) it.links = [{ id: uid(), url: 'https://wiki.guildwars2.com/index.php?search=' + encodeURIComponent(a.name) + '&go=Go', title: 'Wiki: ' + a.name }];
    return it;
  });
  c.note = open.length
    ? `${open.length} mastery point${open.length === 1 ? '' : 's'} left · ${done} earned · least work first (the game doesn't share times, so it's by objectives left). Snip one with Hunt for a guide.`
    : 'Every ' + label + ' mastery point is earned. 🎉';
  touch(c); save(); openCard = c.id; state.boardCol = c.col; renderBoard();
  toast(fresh ? `${label} mastery points: ${open.length} left` : `${label} mastery points updated · ${open.length} left`);
  // fill each step's notes with the objectives still to do (a few API calls; quietly, in the background)
  for (const a of open.slice(0, 60)) {
    try {
      const d = await gw2Details(a.id); const it = items(c).find(x => x.aid === a.id); if (!it || !d.bits.length) continue;
      const left = d.bits.map((t, i) => a.bits.includes(i) ? null : '• ' + t).filter(Boolean);
      it.notes = [a.req, left.length ? 'Still to do:\n' + left.join('\n') : ''].filter(Boolean).join('\n\n'); it.notesFilled = true;
    } catch (e) {}
  }
  touch(c); save(); renderBoard();
}

// row in the GW2 project panel, under the API key
function masteryRow(g, panel) {
  if (window.__loPhone || typeof isGw2Game !== 'function' || !isGw2Game(g)) return;
  const row = document.createElement('div'); row.className = 'gp-row gp-mastery';
  row.innerHTML = '<span>Mastery points</span><div class="gp-key-box"><div class="gp-m-line"><select class="gp-m-reg"></select><button class="btn ghost gp-m-go">Make list</button></div><span class="gp-key-st">Achievements that give a mastery point, least work first</span></div>';
  const sel = row.querySelector('select');
  sel.innerHTML = MASTERY_REGIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  row.querySelector('.gp-m-go').onclick = () => { const d = panel.querySelector('.gp-foot .btn:not(.danger)'); if (d) d.click(); masteryPointCard(sel.value, g.id); };
  const foot = panel.querySelector('.gp-foot'); panel.insertBefore(row, foot);
}
