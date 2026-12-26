"use strict";
/* =====================================================================
   GW2 chat codes ([&BIYCAAA=]) anywhere in a step's name become copy chips:
   click → copied, paste in the game chat. Waypoint codes also get their name
   ("Restoration Refuge · Dry Top"), looked up once from the GW2 API and kept
   in localStorage (lo_wp_names). Loaded before board.js so steps can use it.
   ===================================================================== */
const WP_RE = /\[&[A-Za-z0-9+/=]+\]/g;
const hasChatCode = t => /\[&[A-Za-z0-9+/=]+\]/.test(t || '');

// [&BIYCAAA=] → 646 (type 0x04 = point of interest / waypoint)
function wpId(code) {
  try { const b = atob(code.slice(2, -1)); if (b.charCodeAt(0) !== 4 || b.length < 5) return 0;
    return b.charCodeAt(1) | (b.charCodeAt(2) << 8) | (b.charCodeAt(3) << 16) | (b.charCodeAt(4) << 24); } catch (e) { return 0; }
}
let wpNames = null;
function wpCache() {
  if (wpNames) return wpNames;
  try { wpNames = JSON.parse(localStorage.getItem('lo_wp_names') || 'null'); } catch (e) {}
  return wpNames;
}
let wpLoading = null;
// one fetch of the world maps (Tyria + the Mists), keeping only point-of-interest names
function loadWpNames() {
  const c = wpCache();
  if (c && Date.now() - (c._at || 0) < 30 * 864e5) return Promise.resolve(c);
  if (wpLoading) return wpLoading;
  const api = (window.__gw2Api || 'https://api.guildwars2.com');
  wpLoading = Promise.all([[1, 1], [2, 1]].map(([cont, floor]) => fetch(`${api}/v2/continents/${cont}/floors/${floor}`).then(r => r.ok ? r.json() : null).catch(() => null)))
    .then(floors => {
      const out = { _at: Date.now() };
      floors.forEach(f => {
        if (!f || !f.regions) return;
        Object.values(f.regions).forEach(r => Object.values(r.maps || {}).forEach(m => Object.values(m.points_of_interest || {}).forEach(p => {
          if (p && p.id && p.name) out[p.id] = [p.name.replace(/\s+Waypoint$/i, ''), m.name || '', p.type === 'waypoint' ? 1 : 0];
        })));
      });
      if (Object.keys(out).length > 50) { wpNames = out; try { localStorage.setItem('lo_wp_names', JSON.stringify(out)); } catch (e) {} if (typeof renderBoard === 'function') renderBoard(); }
      return wpNames; })
    .finally(() => { wpLoading = null; });
  return wpLoading;
}
function wpLabel(code) {
  const id = wpId(code); if (!id) return '';
  const c = wpCache(); if (!c) { loadWpNames(); return ''; }
  const e = c[id]; if (!e) return '';
  return e[0] + (e[1] && e[1] !== e[0] ? ' · ' + e[1] : '');
}
function wpChip(code) {
  const ch = document.createElement('button'); ch.className = 'wp-code'; ch.textContent = code;
  const name = wpLabel(code);
  ch.title = 'Click to copy for the game chat' + (name ? ' — ' + name : '');
  ch.onclick = e => { e.stopPropagation(); e.preventDefault(); try { navigator.clipboard.writeText(code); } catch (er) {} toast('Copied ' + (name ? name.split(' · ')[0] : code) + ' — paste it in chat'); };
  ch.ondblclick = e => e.stopPropagation();   // double-click on a chip is a copy, not a rename
  return ch;
}
// fill an element with text, chat codes as chips; a step that is only a code also shows the place name
function fillCodes(el, text) {
  el.textContent = '';
  text = text || '';
  if (!hasChatCode(text)) { el.textContent = text; return el; }
  let last = 0;
  text.replace(WP_RE, (m, i) => {
    if (i > last) el.appendChild(document.createTextNode(text.slice(last, i)));
    el.appendChild(wpChip(m)); last = i + m.length; return m;
  });
  if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
  const codes = text.match(WP_RE) || [];
  const rest = text.replace(WP_RE, '').trim();
  if (codes.length === 1 && rest.length < 3) {   // the step is just a code: say where it is
    const n = wpLabel(codes[0]);
    if (n) { const s = document.createElement('span'); s.className = 'wp-name'; s.textContent = n; el.appendChild(s); }
  }
  return el;
}

// cards sent through the inbox can name places as {{wp|Place|Map}}: swapped for "Place [&code]"
// using the same world-map names (falls back to the plain name if the place isn't a known point)
function resolveWpTokens(text) {
  const s = String(text || ''); if (!s.includes('{{wp|')) return s;
  const c = wpCache();
  return s.replace(/\{\{wp\|([^|}]+)(?:\|([^}]+))?\}\}/g, (m, name, map) => {
    name = name.trim(); if (!c) return name;
    const want = name.toLowerCase().replace(/\s+waypoint$/, ''), mapN = (map || '').trim().toLowerCase();
    let best = 0, any = 0;
    for (const k in c) { if (k === '_at') continue; const e = c[k]; if (String(e[0]).toLowerCase() !== want) continue;
      if (!any) any = +k; if (mapN && String(e[1]).toLowerCase() === mapN) { best = +k; break; } }
    const id = best || any; if (!id) return name;
    return name + ' ' + '[&' + btoa(String.fromCharCode(4, id & 255, (id >> 8) & 255, (id >> 16) & 255, (id >> 24) & 255)) + ']';
  });
}
// a guide that arrived on an older build still has {{wp|…}} in it: fix those once the names are loaded
setTimeout(async () => {
  try {
    const has = c => [c.note, ...(c.items || []).flatMap(i => [i.text, i.notes])].some(t => String(t || '').includes('{{wp|'));
    const list = (state.cards || []).filter(has); if (!list.length) return;
    await loadWpNames(); if (!wpCache()) return;
    list.forEach(c => { c.note = resolveWpTokens(c.note); (c.items || []).forEach(i => { i.text = resolveWpTokens(i.text); i.notes = resolveWpTokens(i.notes); }); touch(c); });
    save(); if (typeof renderBoard === 'function') renderBoard();
  } catch (e) {}
}, 12000);
