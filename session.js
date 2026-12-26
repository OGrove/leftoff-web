/* =====================================================================
   Sessions: notice when a game starts/stops (desktop), say where you left off,
   ask where you're leaving off. Pieces:
   • game program per game (g.exe, or a known default for GW2/Valheim)
   • game started → board switches to that game, the left-off chip peeks
   • game stopped → "Where did you leave off?" (card picker + note) → card.note + g.leftOff
   • the chip (bookmark, top strip) always reopens the Welcome back message
   ===================================================================== */
const KNOWN_EXE = { 'gw2': 'Gw2-64.exe', 'guild wars 2': 'Gw2-64.exe', 'valheim': 'valheim.exe' };
const recapForce = new Set();
function gameExe(g) { return (g && (g.exe || KNOWN_EXE[(g.name || '').trim().toLowerCase()])) || ''; }
function pushWatch() {
  if (window.__loPhone) return;
  ipcRenderer.send('watch-games', state.games.filter(g => g.status !== 'done' && gameExe(g)).map(g => ({ id: g.id, exe: gameExe(g) })));
}
// the card you left off on: the one you named last time, else the first card in Now
function leftOffCard(g) {
  if (!g) return null;
  const lo = g.leftOff && state.cards.find(c => c.id === g.leftOff.cid && c.col !== 'archive');
  return lo || state.cards.find(c => c.gameId === g.id && c.col === 'now') || null;
}
function leftOffText(g) {
  if (g && g.leftOff && !g.leftOff.cid && g.leftOff.text) return g.leftOff.text;   // a note with no card
  const c = leftOffCard(g); if (!c) return '';
  return (g.leftOff && g.leftOff.cid === c.id && g.leftOff.text) || c.note || c.title;
}

/* ---- chip ---- */
let peekT = null;
function updateChip() {
  const b = $('#placeBtn'); if (!b) return;
  const g = curGame(), t = leftOffText(g);
  b.title = t ? `Where you left off: ${t}` : 'Where you left off';
}
function peekChip(g) {
  const b = $('#placeBtn'), pk = $('#placePeek'); if (!b || !pk) return;
  const t = leftOffText(g); updateChip(); b.classList.add('dot');
  if (!t) return;
  pk.textContent = '📍 ' + (g.name ? g.name + ': ' : '') + t;
  pk.classList.add('show'); clearTimeout(peekT);
  peekT = setTimeout(() => pk.classList.remove('show'), 9000);
}
function openLeftOff() {
  const g = curGame(); const b = $('#placeBtn'), pk = $('#placePeek');
  b && b.classList.remove('dot'); pk && pk.classList.remove('show');
  if (!g) { show('board'); return; }
  recapForce.add(g.id); recapDismissed.delete(g.id);
  if (curTab !== 'board') show('board'); else renderBoard();
  const sc = document.querySelector('.scroll'); if (sc) sc.scrollTop = 0;
}

/* ---- game start / stop (desktop) ---- */
ipcRenderer.on('game-started', (_e, id) => {
  const g = state.games.find(x => x.id === id); if (!g) return;
  state.currentGame = id; state.boardCol = 'now'; openCard = null;
  recapForce.add(id); recapDismissed.delete(id);
  save(); if (curTab === 'board') renderBoard();
  peekChip(g);
});
ipcRenderer.on('game-stopped', (_e, id, ms) => {
  const g = state.games.find(x => x.id === id); if (!g || ms < 120000) return;   // under 2 min: a launcher hop or a crash, don't ask
  // ask about that game's cards without switching the board you're looking at
  placeGameId = id;
  if (typeof savePlacePrompt === 'function') savePlacePrompt('game');
});

/* ---- "Game program" row in the game panel ---- */
function gameProgramRow(g, panel) {
  if (window.__loPhone) return;
  const row = document.createElement('div'); row.className = 'gp-row gp-exe';
  row.innerHTML = '<span>Program to watch</span><div class="gp-exe-box"><span class="gp-exe-name"></span><button class="btn ghost gp-exe-pick">Pick…</button></div>';
  const nm = row.querySelector('.gp-exe-name'), cur = gameExe(g);
  nm.textContent = cur ? cur + (g.exe ? '' : ' (default)') : 'Not set — start the program, then Pick…';
  const pick = row.querySelector('.gp-exe-pick');
  pick.onclick = async () => {
    let list = []; try { list = await ipcRenderer.invoke('list-programs'); } catch (e) {}
    const box = row.querySelector('.gp-exe-box'); box.textContent = '';
    const sel = document.createElement('select'); sel.className = 'gp-exe-sel';
    sel.innerHTML = '<option value="">Choose the running program…</option>' + list.map(x => `<option></option>`).join('') + (g.exe ? '<option value="__none">Don’t watch a program</option>' : '');
    list.forEach((x, i) => { const o = sel.options[i + 1]; o.value = x; o.textContent = x; });
    if (!list.length) sel.options[0].textContent = 'No running programs found — start it first';
    sel.onchange = () => { if (!sel.value) return; g.exe = sel.value === '__none' ? '' : sel.value; save(); pushWatch(); renderBoard(); toast(g.exe ? 'Will notice when ' + g.exe + ' starts' : 'Detection off'); };
    box.appendChild(sel); sel.focus();
  };
  const foot = panel.querySelector('.gp-foot'); panel.insertBefore(row, foot);
}

/* ---- start ---- */
setTimeout(() => { pushWatch(); updateChip(); }, 1500);
setInterval(pushWatch, 60000);   // games or programs synced from the other PC
$('#placeBtn') && ($('#placeBtn').onclick = openLeftOff);
$('#placePeek') && ($('#placePeek').onclick = openLeftOff);
$('#syncDot') && ($('#syncDot').onclick = () => { if (typeof syncNow === 'function') syncNow(); });
