/* Left Off — Android platform layer.
   The desktop UI talks to Electron through require('electron').ipcRenderer and Node's fs/path/os.
   On Android there is no Electron, so this file provides the same names with phone behavior.
   Loaded in <head> before the app's own scripts. */
(function () {
  'use strict';
  document.documentElement.classList.add('android');

  /* ---------- link previews (CapacitorHttp makes fetch native, so no CORS) ---------- */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const decodeEnt = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
  async function linkMeta(url) {
    const out = { title: '', site: '' };
    let u; try { u = new URL(url); } catch (e) { return out; }
    out.site = u.hostname.replace(/^www\./, '');
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 7000);
    try {
      if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(u.hostname)) {
        const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url), { signal: ctrl.signal });
        if (r.ok) { const j = await r.json(); out.title = j.title || ''; out.site = 'YouTube' + (j.author_name ? ' · ' + j.author_name : ''); }
      } else {
        const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'text/html' } });
        if (r.ok && /html/i.test(r.headers.get('content-type') || '')) {
          const html = (await r.text()).slice(0, 500000);
          const meta = p => {
            const m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + p + '["\'][^>]*?content=(?:"([^"]*)"|\'([^\']*)\')', 'i'))
              || html.match(new RegExp('<meta[^>]+content=(?:"([^"]*)"|\'([^\']*)\')[^>]*?(?:property|name)=["\']' + p + '["\']', 'i'));
            return m ? decodeEnt(m[1] || m[2] || '').trim() : '';
          };
          const t = html.match(/<title[^>]*>([^<]*)<\/title>/i);
          out.title = meta('og:title') || (t ? decodeEnt(t[1]).trim() : '');
          const site = meta('og:site_name'); if (site) out.site = site;
        }
      }
    } catch (e) { /* offline: keep the domain */ }
    clearTimeout(to);
    out.title = out.title.replace(/\s+/g, ' ').slice(0, 200);
    return out;
  }

  /* ---------- full-screen snip viewer ---------- */
  function showImage(buf) {
    const url = URL.createObjectURL(new Blob([buf], { type: 'image/webp' }));
    const ov = document.createElement('div'); ov.className = 'm-imgview';
    ov.innerHTML = '<img alt=""><button aria-label="Close">✕</button>';
    ov.querySelector('img').src = url;
    ov.onclick = () => { URL.revokeObjectURL(url); ov.remove(); };
    document.body.appendChild(ov);
  }

  /* ---------- ipcRenderer stand-in ---------- */
  const listeners = {};
  const sendH = {
    'open-url': u => { window.location.href = u; },   // Capacitor hands external links to the browser
    'open-image': a => showImage(a.buf),
  };
  const invokeH = {
    'link-meta': linkMeta,
    'get-login': () => false,
    'is-store': () => false,
    'get-userdata': () => '/leftoff',
  };
  const ipcRenderer = {
    send(ch, arg) { const h = sendH[ch]; if (h) try { h(arg); } catch (e) { console.warn(ch, e); } },
    on(ch, fn) { (listeners[ch] = listeners[ch] || []).push(fn); },
    async invoke(ch, arg) { const h = invokeH[ch]; return h ? h(arg) : null; },
  };

  window.__loPhone = true;
  /* ---------- Node stand-ins (no file system on the phone build yet) ---------- */
  const nofile = () => { throw new Error('Not available on Android'); };
  const fs = {
    existsSync: () => false, readdirSync: () => [], writeFileSync() {}, unlinkSync() {}, mkdirSync() {},
    readFileSync: nofile, unlink(p, cb) { cb && cb(); },
    promises: { mkdir: async () => {}, writeFile: async () => {}, rename: async () => {}, readdir: async () => [], stat: async () => nofile(), readFile: async () => nofile() },
  };
  const path = {
    join: (...a) => a.join('/').replace(/\/+/g, '/'),
    basename: p => String(p).split('/').pop(),
    dirname: p => String(p).split('/').slice(0, -1).join('/') || '/',
  };
  const os = { hostname: () => window.__loWeb ? 'web' : 'phone' };   // the browser build (web/) uses this file too
  // lets the phone-only code (share.js) feed the same routines the desktop's main process feeds
  window.__loEmit = (ch, data) => (listeners[ch] || []).forEach(fn => { try { fn({}, data); } catch (e) { console.warn(ch, e); } });
  window.require = name => ({ electron: { ipcRenderer }, fs, path, os })[name];

  /* ---------- trim desktop-only settings once the page is built ---------- */
  function trim() {
    document.body.classList.add('android');
    // hidden, not removed: the app's startup code still sets values on these elements
    const gone = el => { if (el) el.style.display = 'none'; };
    const withTitle = el => { if (!el) return; const t = el.previousElementSibling; if (t && t.classList.contains('sec-title')) gone(t); gone(el); };
    const q = s => document.querySelector(s);
    gone(q('#loginToggle') && q('#loginToggle').closest('.toggle-line'));
    withTitle(q('#opacityRange')); withTitle(q('#sizeRange'));
    withTitle(q('#notifBtn') && q('#notifBtn').closest('.row'));
    ['#quitBtn', '#compactBtn', '#grip', '#lockBadge'].forEach(s => gone(q(s)));
    // phone: no Clock/Timer/Alarms (the phone's own apps do that); the column tabs become the bottom bar
    const nav = q('.nav'), cols = q('#bCols');
    if (nav && cols) { nav.parentNode.insertBefore(cols, nav); nav.style.display = 'none'; cols.classList.add('m-tabbar');
      cols.addEventListener('click', () => setTimeout(() => { try { if (curTab !== 'board') show('board'); } catch (e) {} }, 0)); }
    if (typeof window.show === 'function') {
      const orig = window.show;
      window.show = function (tab) { return orig.call(this, /^(clock|timer|alarms)$/.test(tab) ? 'board' : tab); };
      try { if (/^(clock|timer|alarms)$/.test(curTab)) show('board'); } catch (e) {}
    }
    const help = [...document.querySelectorAll('#view-settings div')].find(d => /quick-captures/.test(d.textContent) && !d.children.length);
    if (help) help.textContent = 'Left Off · Quest Board by Blooming Grove Studios.';
    // the phone is always solid
    try { state.opacity = 1; if (typeof applyTheme === 'function') applyTheme(); } catch (e) {}   // `state` is the app's global
  }
  /* Android keyboards show "Next" on text boxes, which jumps to the next box instead of sending Enter.
     Ask for a real Enter key (search box gets the search key) on every text box, including ones drawn later. */
  function enterKeys(root) {
    (root.querySelectorAll ? root.querySelectorAll('input:not([enterkeyhint])') : []).forEach(i => {
      if (!/^(text|search|url|)$/.test(i.type || 'text')) return;
      i.setAttribute('enterkeyhint', i.id === 'searchIn' ? 'search' : 'enter');
    });
  }
  function watchInputs() {
    enterKeys(document);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.tagName === 'INPUT') enterKeys(n.parentNode || document); else enterKeys(n); } })))
      .observe(document.body, { childList: true, subtree: true });
  }
  /* phone wording: the shared UI talks about Ctrl+V, snips and clicking */
  const WORDS = [
    [/Ctrl\+V a snip — goes to the open step, otherwise the card · click a snip to view it full size/g, 'Screenshots: tap any box, then pick one from your keyboard’s clipboard — it goes to the open step, otherwise the card · tap a picture to see it full size'],
    [/Ctrl\+V a snip or link to attach it to this step/g, 'Tap this step’s notes or link box, then pick a screenshot from your keyboard’s clipboard to attach it here'],
    [/or Ctrl\+V a snip or link/g, 'or paste a link or screenshot'],
    [/or Ctrl\+V a snip/g, 'or paste a screenshot'],
    [/\bsnips attached\b/g, 'pictures attached'], [/\bSnip attached\b/g, 'Screenshot attached'],
  ];
  const fix = t => { let o = t; for (const [re, to] of WORDS) o = o.replace(re, to); return o; };
  function phoneText(root) {
    if (root.nodeType === 3) { const v = fix(root.data); if (v !== root.data) root.data = v; return; }
    if (root.nodeType !== 1) return;
    if (root.placeholder) { const v = fix(root.placeholder); if (v !== root.placeholder) root.placeholder = v; }
    root.querySelectorAll('[placeholder]').forEach(el => { const v = fix(el.placeholder); if (v !== el.placeholder) el.placeholder = v; });
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (n.parentNode && /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode.tagName)) continue; const v = fix(n.data); if (v !== n.data) n.data = v; }
  }
  function watchText() {
    phoneText(document.body);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(phoneText))).observe(document.body, { childList: true, subtree: true });
  }
  const ready = () => { trim(); watchInputs(); watchText(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
  /* status-bar and gesture-bar icons: dark on light themes, light on dark themes */
  function updateBars() {
    try {
      const SB = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.SystemBars; if (!SB) return;
      const c = getComputedStyle(document.documentElement).getPropertyValue('--panel').match(/[\d.]+/g); if (!c) return;
      const lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
      SB.setStyle({ style: lum > 0.55 ? 'LIGHT' : 'DARK' });
    } catch (e) {}
  }
  window.addEventListener('load', () => {
    try { state.opacity = 1; applyTheme(); } catch (e) {}
    // re-check the bar icons whenever the theme changes
    if (typeof window.applyTheme === 'function') { const orig = window.applyTheme; window.applyTheme = function () { const r = orig.apply(this, arguments); updateBars(); return r; }; }
    updateBars();
  });
})();
