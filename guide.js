"use strict";
/* =====================================================================
   Quick guide — "If I saw this for the first time I'd be overwhelmed."
   Organized by the question you have in the moment, not by feature.
   Open it from: "How this works" on the Clock tab, Settings → Quick guide,
   or the small ? on a panel (opens straight to that part).
   ===================================================================== */
const GUIDE = [
  { id: 'where', q: 'Where was I?', a: [
    'Look at the <b>Clock</b> tab. Under the clock, <b>Pick up</b> shows each project with the card you touched last and its next step.',
    'Tap a row to jump straight in. Nothing to write — the app remembers by watching what you check off.',
    '<b>✦</b> means something to collect: every step is checked, so the card is ready to mark done.'] },
  { id: 'cards', q: 'I have something to do (with steps)', a: [
    'A <b>card</b> is one thing: a quest, a recipe, a chore list. <b>Steps</b> are its checklist.',
    'Cards live in a <b>project</b> (GW2, Home, Food…) and move through <b>To do → Now → Done → Archive</b>. Now is what you\'re doing; keep it short.',
    'With <b>Calm layout</b> on, the Board shows one step big, with <b>Then</b> listing the rest — tick any of them in any order. "See all of…" opens the whole card.',
    'Inside a card, small lines like <b>+ Where I\'m at</b> or <b>+ Card references</b> are empty sections. Tap one to use it.'] },
  { id: 'upcoming', q: 'I just heard about a plan', a: [
    'Tap the <b>⚠ Coming up</b> button at the top (on PC also <b>Right Alt + \\</b>). Type it the way you\'d say it: "Sat date with Kelli", "Thu 2pm move client", "12/20 recital".',
    'The day is read from your words. On that day a quiet line shows on the Clock tab and Board. Tap ✓ when it\'s handled.',
    'Just a month works too: "June 2027 look at smokers" comes up on June 1st and stays all month until you ✓ it.',
    'No day at all? It waits under <b>Someday</b>. Add a day later by double-clicking it.',
    '<b>♥</b> means people are involved, so you also get the heads-up <b>the day before</b>. It turns on by itself for words like Kelli, kids, birthday; tap the heart to switch it.',
    'If several things are due, the line shows the soonest one and "+N" for the rest — tap it to see them all.'] },
  { id: 'repeat', q: 'Something happens every night / week', a: [
    'Open the card → <b>Repeats</b>. Pick every day or a weekday and a time.',
    'At that time every step unchecks and the card comes back to Now. Turn on <b>Notify me when it comes back</b> for a phone or Windows notification.'] },
  { id: 'save', q: 'I found something I want to keep (link, recipe, screenshot)', a: [
    'Paste a link into <b>Add a card</b>, or onto an open card or step. On the phone you can also <b>Share → Left Off</b>.',
    'Screenshots: Ctrl+V on PC (or pick from the keyboard clipboard on the phone). They go to the open step, otherwise the card.'] },
  { id: 'old', q: 'My board is getting crowded', a: [
    'To do cards you haven\'t touched in 30 days fold into <b>Someday</b> at the bottom. Open one and it comes back up.',
    'Done cards can be archived in one tap; "Move to project…" on an open card consolidates projects.'] },
  { id: 'gw2', q: 'Guild Wars 2 extras', a: [
    'Waypoint codes show as chips — click one to copy it, then paste in game chat.',
    'PC only: <b>Guild Trek</b> (copy or snip the trek list), <b>Hunt</b> (snip achievements to get a guide), and <b>Mastery points</b> in the GW2 ⋯ panel. These need your GW2 API key in that panel.'] },
  { id: 'time', q: 'Alarms and timers', a: [
    'The <b>Timer</b> and <b>Alarms</b> tabs. Alarm history links back to the card or alarm it came from.'] },
  { id: 'sync', q: 'Does it keep everything in sync?', a: [
    'Yes — both PCs and the phone share everything through your Google Drive. Settings → Cloud sync shows this device and its version.',
    'The PC updates itself (a "Restart now" bar appears). Phone updates come as a new app download.'] }];

function buildGuide() {
  if ($('#guideOv')) return;
  const ov = document.createElement('div'); ov.className = 'ovl'; ov.id = 'guideOv';
  ov.innerHTML = `<div class="place-card guide-card"><div class="gd-h"><span>How Left Off works</span><button class="icon-btn" id="guideX" title="Close">✕</button></div>
    <div class="gd-lede">It remembers what you meant to do, and shows you the next step.</div><div class="gd-list"></div></div>`;
  const list = ov.querySelector('.gd-list');
  GUIDE.forEach(s => { const d = document.createElement('details'); d.className = 'gd-sec'; d.id = 'gd-' + s.id;
    d.innerHTML = `<summary></summary>${s.a.map(p => `<p>${p}</p>`).join('')}`; d.querySelector('summary').textContent = s.q; list.appendChild(d); });
  $('#widget').appendChild(ov);
  ov.onclick = e => { if (e.target === ov) closeGuide(); };
  $('#guideX').onclick = closeGuide;
}
function openGuide(section) {
  buildGuide(); const ov = $('#guideOv'); ov.classList.add('show'); interactive(true);
  ov.querySelectorAll('.gd-sec').forEach(d => d.open = !!section && d.id === 'gd-' + section);
  if (section) { const d = $('#gd-' + section); if (d) setTimeout(() => d.scrollIntoView({ block: 'start' }), 30); }
}
function closeGuide() { const ov = $('#guideOv'); if (ov) ov.classList.remove('show'); interactive(curTab !== 'clock'); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#guideOv') && $('#guideOv').classList.contains('show')) closeGuide(); });
// a small ? that opens the guide at one part
function guideQ(section, title) { const b = document.createElement('button'); b.className = 'gd-q'; b.textContent = '?';
  b.title = title || 'How this works'; b.onclick = e => { e.stopPropagation(); openGuide(section); }; return b; }

(() => {
  const st = $('#view-settings .settings-head');
  if (st) { const line = document.createElement('div'); line.className = 'toggle-line gd-setline';
    line.innerHTML = '<span>Quick guide <small class="set-sub">what everything does, by the question you have</small></span><button class="btn ghost">Open</button>';
    line.querySelector('button').onclick = () => openGuide(); st.after(line); }
})();
