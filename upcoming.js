"use strict";
/* =====================================================================
   Coming up — catch a real-life thing the moment you hear it, then get a
   quiet yield sign on the day. Not a calendar: one line in, one line out.
   - Capture: the ⏷ button in the top strip, or Right Alt + \ → "Coming up".
     Plain words: "Sat date with Kelli", "Thu 2pm move client to 3", "12/20 recital".
   - Yield: on the day, one line on the Clock tab and the Board. Things with
     people in them (♥) also show the day before. Launching a game gives the
     line a gentle glow. No popups, no walls.
   - state.events syncs like cards: {id,text,date:'YYYY-MM-DD'|null,time:'HH:MM'|null,heart,done,created}
   ===================================================================== */
if (!Array.isArray(state.events)) state.events = [];
// one-time catch-up: things saved before month-only dates worked ("June 2027") get their month now
setTimeout(() => { let ch = false; state.events.forEach(e => { if (!e.done && !e.date) { const w = parseWhen(e.text); if (w.date) { e.date = w.date; e.time = w.time; e.month = !!w.month; ch = true; } } });
  if (ch) { save(); renderUpcoming(); } }, 3000);

const UP_PEOPLE = /\b(kelli|wife|kids?|family|son|daughter|date night|anniversary|birthday)\b/i;
const WDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dayOffset = (s) => Math.round((fromYmd(s) - fromYmd(ymd(new Date()))) / 864e5);

// "Sat date with Kelli" → {date:'2026-12-19', time:null}. The words stay as written.
function parseWhen(text) {
  const t = ' ' + text.toLowerCase() + ' ';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  let date = null, time = null, m;
  if (/\b(today|tonight)\b/.test(t)) date = new Date(today);
  else if (/\b(tomorrow|tmrw|tmw)\b/.test(t)) { date = new Date(today); date.setDate(date.getDate() + 1); }
  else if (/\bthis weekend\b/.test(t)) { date = new Date(today); while (date.getDay() !== 6) date.setDate(date.getDate() + 1); }
  else if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    let y = m[3] ? +m[3] : today.getFullYear(); if (y < 100) y += 2000;
    date = new Date(y, +m[1] - 1, +m[2]); if (!m[3] && date < today) date.setFullYear(y + 1);
  } else if ((m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/))) {
    date = new Date(today.getFullYear(), MONTHS.indexOf(m[1]), +m[2]); if (date < today) date.setFullYear(date.getFullYear() + 1);
  } else if ((m = t.match(/\b(january|february|march|april|june|july|august|september|october|november|december)\b(?:\s+(\d{4}))?/)) ||
             (m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{4})\b/))) {
    // just a month ("June", "June 2027"): it waits quietly and comes up on the 1st, staying until handled
    const mi = MONTHS.indexOf(m[1].slice(0, 3)); let y = m[2] ? +m[2] : today.getFullYear();
    if (!m[2] && mi < today.getMonth()) y++;
    return { date: ymd(new Date(y, mi, 1)), time: null, month: true };
  } else if ((m = t.match(/\b(next\s+)?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|urday)?\b/))) {
    const want = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[2].slice(0, 3));
    date = new Date(today); let add = (want - today.getDay() + 7) % 7; if (m[1] && add === 0) add = 7;
    date.setDate(date.getDate() + add);
  }
  if ((m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)\b/))) {
    let h = +m[1] % 12; if (m[3][0] === 'p') h += 12; time = `${pad(h)}:${m[2] || '00'}`;
  } else if ((m = t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/))) time = `${pad(+m[1])}:${m[2]}`;
  else if ((m = t.match(/\bat\s+(\d{1,2})\b/))) { let h = +m[1]; if (h >= 1 && h <= 7) h += 12; time = `${pad(h % 24)}:00`; }
  else if (/\btonight\b/.test(t)) time = null;
  if (!date && time) { // a time with no day: today, or tomorrow if that time has passed
    date = new Date(today); const [h, mi] = time.split(':').map(Number); const at = new Date(today); at.setHours(h, mi);
    if (at < new Date()) date.setDate(date.getDate() + 1);
  }
  return { date: date ? ymd(date) : null, time };
}
// last day an event is "live": its own day, or the end of its month for month-only ones
const evEndOff = e => { if (!e.month) return dayOffset(e.date); const d = fromYmd(e.date); return dayOffset(ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))); };
function whenLabel(ev, long) {
  if (!ev.date) return 'Someday';
  if (ev.month) { const d = fromYmd(ev.date); return d.toLocaleDateString(undefined, { month: long ? 'long' : 'short' }) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); }
  const off = dayOffset(ev.date), d = fromYmd(ev.date);
  let s = off === 0 ? 'Today' : off === 1 ? 'Tomorrow' : off === -1 ? 'Yesterday'
    : off > 1 && off < 7 ? WDAYS[d.getDay()][0].toUpperCase() + WDAYS[d.getDay()].slice(1, long ? 9 : 3)
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (long && off > 1 && off < 7) s += ', ' + d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (ev.time) { const [h, mi] = ev.time.split(':').map(Number); const tt = new Date(d); tt.setHours(h, mi); s += ' ' + fmtClock(tt); }
  return s;
}

function addUpcoming(text) {
  text = (text || '').trim(); if (!text) return null;
  const w = parseWhen(text);
  const ev = { id: 'e' + uid(), text, date: w.date, time: w.time, month: !!w.month, heart: UP_PEOPLE.test(text), done: false, created: Date.now() };
  state.events.push(ev); save(); renderUpcoming();
  toast(ev.date ? 'Got it · ' + whenLabel(ev, true) : 'Got it · no day yet, tap it to add one');
  return ev;
}

// what deserves a yield sign right now: today's things; people things also the day before
function yields() {
  return state.events.filter(e => !e.done && e.date && ((dayOffset(e.date) <= 0 && evEndOff(e) >= 0 && (e.month || dayOffset(e.date) === 0)) || (e.heart && dayOffset(e.date) === 1)))
    .sort((a, b) => dayOffset(a.date) - dayOffset(b.date) || (b.heart - a.heart) || String(a.time || '99').localeCompare(String(b.time || '99')));
}
function tidyEvents() { // done or past things quietly leave after a week
  const cut = Date.now() - 7 * 864e5, before = state.events.length;
  state.events = state.events.filter(e => !(e.date && evEndOff(e) < -7) && !(e.done && (e.doneAt || 0) < cut));
  if (state.events.length !== before) save();
}

/* ---- the yield line (Clock tab + Board) ---- */
function yieldLine() {
  const ys = yields(); if (!ys.length) return null;
  const e = ys[0];
  const el = document.createElement('div'); el.className = 'up-line' + (e.heart ? ' heart' : '');
  el.innerHTML = '<span class="up-sign" aria-hidden="true"></span><span class="up-when"></span><span class="up-txt"></span><span class="up-more"></span><button class="up-ok" title="Handled">✓</button>';
  el.querySelector('.up-when').textContent = whenLabel(e);
  el.querySelector('.up-txt').textContent = e.text;
  if (ys.length > 1) el.querySelector('.up-more').textContent = '+' + (ys.length - 1);
  el.onclick = () => openUpcoming();
  el.querySelector('.up-ok').onclick = ev => { ev.stopPropagation(); e.done = true; e.doneAt = Date.now(); save(); renderUpcoming(); toast('Handled'); };
  return el;
}
function renderUpcoming() {
  for (const host of ['#nowPanel', '#here']) {
    const h = $(host); if (!h) continue;
    const old = h.parentNode.querySelector(':scope > .up-line'); if (old) old.remove();
    const el = yieldLine(); if (el) h.parentNode.insertBefore(el, h);
  }
  const b = $('#upBtn'); if (b) b.classList.toggle('dot', yields().length > 0);
  if ($('#upOv') && $('#upOv').classList.contains('show')) renderUpList();
}
function upNudge() { $$('.up-line').forEach(l => { l.classList.remove('nudge'); void l.offsetWidth; l.classList.add('nudge'); }); }

/* ---- the capture sheet: one box, a live "when" preview, and the list ---- */
function buildUpSheet() {
  if ($('#upOv')) return;
  const ov = document.createElement('div'); ov.className = 'ovl'; ov.id = 'upOv';
  ov.innerHTML = `<div class="place-card up-card">
    <div class="up-h">Coming up</div>
    <input id="upIn" type="text" maxlength="200" placeholder="e.g. Sat date with Kelli · Thu 2pm move client" spellcheck="true">
    <div class="up-pv" id="upPv"></div>
    <div class="up-list" id="upList"></div>
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn ghost" id="upClose">Close</button></div></div>`;
  $('#widget').appendChild(ov);
  if (typeof guideQ === 'function') ov.querySelector('.up-h').appendChild(guideQ('upcoming', 'How Coming up works'));
  const inp = $('#upIn');
  inp.oninput = () => { const v = inp.value.trim(), w = v ? parseWhen(v) : null;
    $('#upPv').textContent = !v ? '' : w.date ? '→ ' + whenLabel({ date: w.date, time: w.time }, true) + (UP_PEOPLE.test(v) ? '  ♥' : '') : '→ no day found (add one, like "Sat", "12/20" or "June")'; };
  inp.onkeydown = e => { if (e.key === 'Enter' && inp.value.trim()) { addUpcoming(inp.value); inp.value = ''; inp.oninput(); }
    else if (e.key === 'Escape') closeUpcoming(); };
  $('#upClose').onclick = closeUpcoming;
  ov.onclick = e => { if (e.target === ov) closeUpcoming(); };
}
function renderUpList() {
  const box = $('#upList'); if (!box) return; box.textContent = '';
  const list = state.events.filter(e => !e.done && !(e.date && evEndOff(e) < 0))
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || String(a.time || '99').localeCompare(String(b.time || '99')));
  if (!list.length) { box.innerHTML = '<div class="up-empty">Nothing coming up.</div>'; return; }
  list.forEach(e => {
    const r = document.createElement('div'); r.className = 'up-row' + (e.heart ? ' heart' : '');
    r.innerHTML = '<button class="up-heart" title="Has people in it: warn me the day before too"></button><span class="up-when"></span><span class="up-txt" title="Double-click to edit"></span><button class="icon-btn up-x" title="Remove">✕</button>';
    r.querySelector('.up-heart').textContent = e.heart ? '♥' : '♡';
    r.querySelector('.up-when').textContent = whenLabel(e);
    const tx = r.querySelector('.up-txt'); tx.textContent = e.text;
    r.querySelector('.up-heart').onclick = () => { e.heart = !e.heart; save(); renderUpcoming(); };
    r.querySelector('.up-x').onclick = () => { if (typeof pushUndo === 'function') pushUndo('Removed'); state.events = state.events.filter(x => x !== e); save(); renderUpcoming(); };
    tx.ondblclick = () => { const i = document.createElement('input'); i.type = 'text'; i.className = 'up-edit'; i.value = e.text; tx.replaceWith(i); i.focus();
      const fin = keep => { if (keep && i.value.trim()) { const w = parseWhen(i.value); e.text = i.value.trim(); if (w.date) { e.date = w.date; e.time = w.time; e.month = !!w.month; } save(); } renderUpcoming(); };
      i.onkeydown = k => { if (k.key === 'Enter') fin(true); if (k.key === 'Escape') fin(false); }; i.onblur = () => fin(true); };
    box.appendChild(r);
  });
}
function openUpcoming(prefill) { buildUpSheet(); tidyEvents(); renderUpList(); const ov = $('#upOv'); ov.classList.add('show'); interactive(true);
  const i = $('#upIn'); i.value = prefill || ''; i.oninput(); setTimeout(() => i.focus(), 30); }
function closeUpcoming() { const ov = $('#upOv'); if (ov) ov.classList.remove('show'); interactive(curTab !== 'clock'); }

/* ---- wiring ---- */
(() => {
  const b = document.createElement('button'); b.className = 'winbtn'; b.id = 'upBtn'; b.title = 'Coming up: catch it now, get a heads-up on the day';
  b.setAttribute('aria-label', 'Coming up');
  b.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M12 3 2.5 20h19z"/><path d="M12 10v4"/><path d="M12 17.2v.1"/></svg>';
  b.onclick = () => openUpcoming();
  $('#widget').appendChild(b);
})();
ipcRenderer.on('game-started', () => setTimeout(() => { renderUpcoming(); upNudge(); }, 600));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#upOv') && $('#upOv').classList.contains('show')) closeUpcoming(); });
// the day turns over while the widget sits open: re-check every few minutes
setInterval(renderUpcoming, 5 * 60000);
tidyEvents();
