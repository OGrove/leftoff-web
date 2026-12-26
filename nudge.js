"use strict";
/* =====================================================================
   Nudges: the quiet kind of reminder. Repeat-card heads-ups and Coming up
   use these instead of the full alarm ring.
   - A Windows notification above the taskbar clock that stays until you
     close it (main.js 'nudge'), plus one soft chime from Left Off itself
     (Windows may mute its own sound while you game).
   - Clicking it opens the card (or the Coming up list).
   - Notifications switched off, or Windows refused: a small card inside the
     widget instead, with no jump to the front.
   Alarms and the timer still ring the full way.
   ===================================================================== */
function softChime() {
  try {
    const a = ctx(), t0 = a.currentTime + 0.02;
    [[659.25, 0], [880, 0.16]].forEach(([f, d]) => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(0.16 * (state.volume ?? 0.9), t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 1.1);
      o.connect(g).connect(a.destination); o.start(t0 + d); o.stop(t0 + d + 1.2);
    });
  } catch (e) {}
}

function nudge(title, body, link) {
  softChime();
  logHistory(title + (body ? ' · ' + body.split('\n')[0] : ''), link);
  const n = { id: 'n' + Date.now() + Math.random().toString(36).slice(2, 6), title, body: (body || '').replace(/^(\d+ steps? left):/, '$1'), link: link || null };
  const phone = document.documentElement.classList.contains('android') || document.body.classList.contains('android');
  if (!phone && typeof notifOn === 'function' && notifOn()) ipcRenderer.send('nudge', n);
  else nudgeCard(n);
}

// fallback: a quiet card in the widget's corner; stays until closed
function nudgeCard(n) {
  let host = $('#nudgeHost');
  if (!host) { host = document.createElement('div'); host.id = 'nudgeHost'; $('#widget').appendChild(host); }
  const c = document.createElement('div'); c.className = 'nudge-card';
  c.innerHTML = '<span class="up-sign" aria-hidden="true"></span><div class="nd-main"><div class="nd-t"></div><div class="nd-b"></div></div><button class="nd-open">Open</button><button class="icon-btn nd-x" title="Close">✕</button>';
  c.querySelector('.nd-t').textContent = n.title;
  c.querySelector('.nd-b').textContent = (n.body || '').split('\n')[0].replace(/:\s*$/, '');
  c.querySelector('.nd-open').onclick = () => { c.remove(); openNudge(n.link); };
  c.querySelector('.nd-x').onclick = () => c.remove();
  host.appendChild(c);
  while (host.children.length > 3) host.firstChild.remove();
}

function openNudge(link) {
  if (!link) return;
  if (link.event) { if (typeof openUpcoming === 'function') openUpcoming(); return; }
  const tg = histTarget({ link, text: '' }); if (tg) openHistTarget(tg);
}
ipcRenderer.on('nudge-open', (_e, link) => openNudge(link));
ipcRenderer.on('nudge-failed', (_e, n) => nudgeCard(n));

/* Coming up gets nudges too: timed things 30 min before; all-day things at 9 AM;
   ♥ things also the evening before (6 PM). Each fires once (flags sync with the event). */
function checkUpcomingNudges() {
  if (!Array.isArray(state.events)) return;
  const now = new Date(), today = ymd(now), hm = now.getHours() * 60 + now.getMinutes();
  let changed = false;
  state.events.forEach(e => {
    if (e.done || !e.date) return;
    e.nudged = e.nudged || [];
    const off = dayOffset(e.date), fire = (key, title) => { if (e.nudged.includes(key)) return; e.nudged.push(key); changed = true; nudge(title, e.text, { event: e.id }); };
    if (off === 1 && e.heart && hm >= 18 * 60) fire('eve', 'Tomorrow' + (e.time ? ' ' + whenLabel(e).replace(/^Tomorrow /, '') : ''));
    if (off === 0) {
      if (e.time) { const [h, m] = e.time.split(':').map(Number), at = h * 60 + m; if (hm >= at - 30 && hm < at + 60) fire('soon', 'Coming up at ' + whenLabel(e).replace(/^Today /, '')); }
      else if (hm >= 9 * 60) fire('day', 'Today');
    }
  });
  if (changed) { save(); if (typeof renderUpcoming === 'function') renderUpcoming(); }
  void today;
}
setInterval(checkUpcomingNudges, 30000);
setTimeout(checkUpcomingNudges, 4000);
