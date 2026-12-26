"use strict";
/* =====================================================================
   Calm layout (Settings → Calm layout). Per device, not synced.
   1. Follow: the Board opens on ONE next step, carved deep. The card it
      belongs to sits faintly above it; everything else waits behind
      "Show whole board".
   2. Hierarchy: in calm mode the rest of the app is re-weighted by CSS
      (body.calm) — titles and next steps loud, everything else quiet.
   ===================================================================== */
if (state.calm === undefined) state.calm = false;
if (!state.calmView) state.calmView = 'follow';          // 'follow' | 'board'
if (!state.trailCard) state.trailCard = {};               // game id -> card id you chose to follow (this device)

function applyCalm() {
  document.body.classList.toggle('calm', !!state.calm);
  document.body.classList.toggle('calm-follow', !!state.calm && state.calmView === 'follow');
}

// which card to follow: the one you picked here, else the left-off card, else the first Now card
function trailCardFor(g) {
  if (!g) return null;
  const now = state.cards.filter(c => c.gameId === g.id && c.col === 'now');
  const picked = now.find(c => c.id === state.trailCard[g.id]);
  if (picked) return picked;
  const lo = typeof leftOffCard === 'function' ? leftOffCard(g) : null;
  if (lo && lo.col === 'now' && lo.gameId === g.id) return lo;
  return now.find(c => progress(c).next) || now[0] || null;
}

function calmShowBoard(cardId, stepId) {
  state.calmView = 'board';
  if (cardId) { state.boardCol = (state.cards.find(c => c.id === cardId) || {}).col || state.boardCol; openCard = cardId; }
  if (stepId) { openItems.add(stepId); activeItem = stepId; }
  save(); applyCalm(); renderBoard();
}
function calmFollow() { state.calmView = 'follow'; openCard = null; save(); applyCalm(); renderBoard();
  const sc = $('.scroll'); if (sc) sc.scrollTop = 0; }

// a line of text with waypoint codes turned into copy chips
function codeLine(t, cls) {
  const d = document.createElement('div'); d.className = cls;
  let last = 0;
  t.replace(CODE_RE, (m, i) => {
    if (i > last) d.appendChild(document.createTextNode(t.slice(last, i)));
    const ch = document.createElement('button'); ch.className = 'wp-code'; ch.textContent = m; ch.title = 'Copy for the game chat';
    ch.onclick = e => { e.stopPropagation(); try { navigator.clipboard.writeText(m); } catch (er) {} toast('Copied ' + m); };
    d.appendChild(ch); last = i + m.length; return m;
  });
  if (last < t.length) d.appendChild(document.createTextNode(t.slice(last)));
  return d;
}
const hasCode = t => new RegExp(CODE_RE.source).test(t);

// notes: the first lines plus every line with a waypoint code; the rest behind "More"
const trailNotesOpen = new Set();
function trailNotes(it) {
  const lines = (it.notes || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (!lines.length) return null;
  const box = document.createElement('div'); box.className = 'tr-notes';
  const open = trailNotesOpen.has(it.id), cut = 4;
  const shown = open ? lines : lines.filter((t, i) => i < cut || hasCode(t));
  shown.forEach(t => box.appendChild(codeLine(t, 'tr-line')));
  const hidden = lines.length - shown.length;
  if (hidden > 0 || (open && lines.some((t, i) => i >= cut && !hasCode(t)))) {
    const b = document.createElement('button'); b.className = 'tr-quiet';
    b.textContent = open ? 'Less' : `More (${hidden})`;
    b.onclick = () => { open ? trailNotesOpen.delete(it.id) : trailNotesOpen.add(it.id); renderBoard(); };
    box.appendChild(b);
  }
  return box;
}

function trailRefs(owner) {
  const imgs = owner.images || [], links = owner.links || [];
  if (!imgs.length && !links.length) return null;
  const m = document.createElement('div'); m.className = 'tr-refs';
  imgs.slice(0, 4).forEach(id => { const i = document.createElement('img'); i.className = 'bthumb'; setThumb(i, id); i.title = 'Open snip';
    i.onclick = () => viewImage(id); m.appendChild(i); });
  links.forEach(L => m.appendChild(linkChip(L)));
  return m;
}

function trailCardPicker(g, c) {
  const now = state.cards.filter(x => x.gameId === g.id && x.col === 'now');
  const wrap = document.createElement('div'); wrap.className = 'tr-card';
  if (now.length > 1) {
    const sel = document.createElement('select'); sel.className = 'tr-cardsel'; sel.title = 'Follow a different card';
    now.forEach(x => { const o = document.createElement('option'); o.value = x.id; o.textContent = x.title; if (x.id === c.id) o.selected = true; sel.appendChild(o); });
    sel.onchange = () => { state.trailCard[g.id] = sel.value; save(); renderBoard(); };
    wrap.appendChild(sel);
  } else {
    const t = document.createElement('span'); t.className = 'tr-cardname'; t.textContent = c.title; wrap.appendChild(t);
  }
  return wrap;
}

const thenOpen = new Set();
let scrollToFollowed = false;
// whole board: tag the card you're following and mark its current step "you're here"
function markFollowed(c, nx) {
  if (!c) return;
  const el = document.querySelector(`.bcard[data-id="${CSS.escape(c.id)}"]`); if (!el) return;
  el.classList.add('following');
  const top = el.querySelector('.bc-top');
  if (top && !top.querySelector('.tr-tag')) { const t = document.createElement('span'); t.className = 'tr-tag'; t.textContent = 'following'; top.prepend(t); }
  if (nx) { const i = items(c).indexOf(nx), ck = el.querySelectorAll('.csec-steps .ck')[i]; if (ck) ck.classList.add('here'); }
  if (scrollToFollowed) { scrollToFollowed = false;
    requestAnimationFrame(() => { const h = el.querySelector('.ck.here') || el; h.scrollIntoView({ block: 'center' }); }); }
}

function renderTrail(g) {
  applyCalm();
  const box = $('#trail'); if (!box) return;
  box.textContent = '';
  if (!state.calm || !g) { box.style.display = 'none'; return; }
  box.style.display = '';

  // whole-board mode: one quiet line back to the trail
  if (state.calmView !== 'follow') {
    const c = trailCardFor(g), nx = c && progress(c).next;
    const b = document.createElement('button'); b.className = 'tr-back';
    b.title = 'Back to one step at a time';
    b.innerHTML = '<span class="tr-k">← One step</span><span class="tr-bt"></span>';
    const stepTxt = nx ? nx.text.replace(WP_RE, m => (wpLabel(m).split(' · ')[0]) || m) : '';
    b.querySelector('.tr-bt').textContent = c ? c.title + (stepTxt ? ' › ' + stepTxt : '') : 'Back to one step at a time';
    b.onclick = calmFollow; box.appendChild(b);
    markFollowed(c, nx); return;
  }

  const c = trailCardFor(g);
  const foot = () => { const f = document.createElement('div'); f.className = 'tr-foot';
    const b = document.createElement('button'); b.className = 'tr-quiet';
    b.textContent = c ? 'See all of ' + c.title : 'Show whole board';
    b.onclick = () => { if (c) { scrollToFollowed = true; calmShowBoard(c.id); } else calmShowBoard(); };
    f.appendChild(b); box.appendChild(f); };

  // nothing in Now: offer the most recent To do cards, nothing else
  if (!c) {
    const h = document.createElement('div'); h.className = 'tr-step tr-empty'; h.textContent = 'Nothing in Now.'; box.appendChild(h);
    const todo = state.cards.filter(x => x.gameId === g.id && x.col === 'todo').sort((a, b) => b.updated - a.updated).slice(0, 3);
    if (todo.length) {
      const s = document.createElement('div'); s.className = 'tr-sub'; s.textContent = 'Pick one to start:'; box.appendChild(s);
      todo.forEach(x => { const b = document.createElement('button'); b.className = 'tr-pick'; b.textContent = x.title;
        b.onclick = () => { moveCard(x, 'now', true); state.trailCard[g.id] = x.id; save(); renderBoard(); }; box.appendChild(b); });
    }
    foot(); return;
  }

  box.appendChild(trailCardPicker(g, c));
  const its = items(c), pr = progress(c), step = pr.next;

  if (step) {
    const s = document.createElement('div'); s.className = 'tr-step'; fillCodes(s, step.text);
    s.title = 'Open this step on the board to edit it';
    s.ondblclick = () => calmShowBoard(c.id, step.id);
    box.appendChild(s);
    const n = trailNotes(step); if (n) box.appendChild(n);
    const r = trailRefs(step); if (r) box.appendChild(r);

    const act = document.createElement('div'); act.className = 'tr-act';
    const done = document.createElement('button'); done.className = 'btn tr-done'; done.textContent = '✓ Done';
    done.onclick = () => {
      if (typeof pushUndo === 'function') pushUndo('Step checked');
      step.done = true; touch(c); save(); renderBoard();
      const left = progress(c); if (left.next) toast('Next: ' + left.next.text);
    };
    const count = document.createElement('span'); count.className = 'tr-count'; count.textContent = `${pr.done + 1} of ${pr.total}`;
    act.append(done, count); box.appendChild(act);

    const rest = its.slice(its.indexOf(step) + 1).filter(i => !i.done);
    if (rest.length) {
      const t = document.createElement('div'); t.className = 'tr-then';
      const h = document.createElement('div'); h.className = 'tr-then-h'; h.textContent = 'Then'; t.appendChild(h);
      const cut = 5, open = thenOpen.has(c.id), shown = open ? rest : rest.slice(0, cut);
      shown.forEach(it => {
        const r = document.createElement('div'); r.className = 'tr-then-row';
        const cb = document.createElement('button'); cb.className = 'tr-then-cb'; cb.title = 'Mark done';
        cb.onclick = () => { if (typeof pushUndo === 'function') pushUndo('Step checked'); it.done = true; touch(c); save(); renderBoard(); };
        const tx = document.createElement('span'); tx.className = 'tr-then-t'; fillCodes(tx, it.text);
        r.append(cb, tx); t.appendChild(r);
      });
      if (rest.length > cut) { const m = document.createElement('button'); m.className = 'tr-quiet';
        m.textContent = open ? 'Less' : `+${rest.length - cut} more`;
        m.onclick = () => { open ? thenOpen.delete(c.id) : thenOpen.add(c.id); renderBoard(); }; t.appendChild(m); }
      box.appendChild(t);
    }
  } else if (pr.total) {
    // every step ticked: the one thing left is finishing the card
    const s = document.createElement('div'); s.className = 'tr-step'; s.textContent = 'All steps done.'; box.appendChild(s);
    const act = document.createElement('div'); act.className = 'tr-act';
    const fin = document.createElement('button'); fin.className = 'btn tr-done'; fin.textContent = '✓ Finish card';
    fin.onclick = () => { delete state.trailCard[g.id]; moveCard(c, 'done'); toast('Card done'); };
    act.appendChild(fin); box.appendChild(act);
  } else {
    // a card with no steps yet: ask for the next one
    const s = document.createElement('div'); s.className = 'tr-step'; s.textContent = c.title; box.appendChild(s);
    const inp = document.createElement('input'); inp.className = 'tr-add'; inp.type = 'text'; inp.maxLength = 200;
    inp.placeholder = "What's the next step? Press Enter";
    inp.onkeydown = e => { if (e.key !== 'Enter' || !inp.value.trim()) return;
      items(c).push({ id: uid(), text: inp.value.trim(), done: false, links: [], images: [] }); touch(c); save(); renderBoard(); };
    box.appendChild(inp);
  }

  if (c.note) box.appendChild(codeLine('📍 ' + c.note, 'tr-where'));
  const cr = trailRefs(c); if (cr) { cr.classList.add('tr-cardrefs'); box.appendChild(cr); }
  foot();
}

/* ---- Repeats: a card that doesn't repeat gets one quiet line, not a whole form ---- */
const repOpen = new Set();
if (typeof renderRepeat === 'function') {
  const fullRepeat = renderRepeat;
  renderRepeat = function (c, box) {
    if (!box) return;
    if (!state.calm || (c.repeat && c.repeat.type) || repOpen.has(c.id)) return fullRepeat(c, box);
    box.textContent = '';
    const b = document.createElement('button'); b.className = 'tr-quiet rep-quiet'; b.textContent = '🔁 Doesn\u2019t repeat · set';
    b.title = 'Make this card repeat daily, weekly or on certain days';
    b.onclick = () => { repOpen.add(c.id); renderBoard(); };
    box.appendChild(b);
  };
}

/* ---- Settings switch ---- */
(() => {
  const t = $('#calmToggle'); if (!t) return;
  t.checked = !!state.calm;
  t.onchange = e => { state.calm = e.target.checked; if (state.calm) state.calmView = 'follow'; save(); applyCalm();
    if (typeof renderBoard === 'function' && db) renderBoard(); toast(state.calm ? 'Calm layout on' : 'Calm layout off'); };
})();
applyCalm();

/* ---- Keep on top (desktop): the switch mirrors the tray menu ---- */
(() => {
  const t = $('#pinToggle'); if (!t) return;
  try { ipcRenderer.invoke('get-pin').then(v => { t.checked = !!v; }).catch(() => {}); } catch (e) {}
  t.onchange = () => { ipcRenderer.send('set-pin', t.checked); toast(t.checked ? 'Stays on top of other windows' : 'Other windows can cover it again'); };
  ipcRenderer.on('pin-changed', (_e, v) => { t.checked = !!v; });
})();

/* ---- Act like a normal window (desktop): mirrors the tray menu ---- */
(() => {
  const t = $('#winToggle'); if (!t) return;
  try { ipcRenderer.invoke('get-winmode').then(v => { t.checked = !!v; }).catch(() => {}); } catch (e) {}
  t.onchange = () => { ipcRenderer.send('set-winmode', t.checked); toast(t.checked ? 'Now in the taskbar and Alt+Tab' : 'Back to a desktop widget'); };
  ipcRenderer.on('winmode-changed', (_e, v) => { t.checked = !!v; });
})();
