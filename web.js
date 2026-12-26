/* Left Off — browser platform (loaded after platform.js, before the app's scripts).
   - Google sign-in for sharing through Google Identity Services (a short-lived token, no secret).
   - The browser has no sync folder: personal Cloud sync is hidden; sharing is how data reaches other devices.
   - iPhone tip: Safari can clear a site's data after about a week unused, unless it's on the Home Screen. */
(function () {
  'use strict';
  const CLIENT = window.__loWebClient || '';
  const SCOPE = 'openid email https://www.googleapis.com/auth/drive';
  let tok = null, exp = 0, needConsent = false;
  try { const s = JSON.parse(sessionStorage.getItem('lo_web_tok') || 'null'); if (s && s.exp > Date.now()) { tok = s.tok; exp = s.exp; } } catch (e) {}

  // load Google's script early, so a tap on "Sign in" can open its window right away (Safari blocks late pop-ups)
  let gis = null;
  function loadGis() {
    if (gis) return gis;
    gis = new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.oauth2) return res();
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => { gis = null; rej(new Error('Google sign-in could not load. Check the connection.')); };
      document.head.appendChild(s);
    });
    return gis;
  }
  loadGis().catch(() => {});

  function request() {
    return new Promise((res, rej) => {
      if (!CLIENT) { rej(Object.assign(new Error('Web sign-in is not set up yet'), { code: 'no-client' })); return; }
      const hint = localStorage.getItem('lo_g_email') || '';
      const client = google.accounts.oauth2.initTokenClient({
        client_id: CLIENT, scope: SCOPE,
        callback: r => {
          if (r.error) { rej(Object.assign(new Error(r.error_description || r.error), { code: r.error })); return; }
          // Google lets people untick the Drive box on its consent screen; without it nothing can sync
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/drive')) {
            needConsent = true; try { google.accounts.oauth2.revoke(r.access_token, () => {}); } catch (e) {}
            rej(Object.assign(new Error('Google didn\'t give Left Off access to Drive. Tap Sign in with Google again and tick the box for Google Drive.'), { code: 'scope' })); return; }
          needConsent = false;
          tok = r.access_token; exp = Date.now() + ((+r.expires_in || 3600) - 60) * 1000;
          try { sessionStorage.setItem('lo_web_tok', JSON.stringify({ tok, exp })); } catch (e) {}
          res(tok);
        },
        error_callback: e => rej(Object.assign(new Error(e && e.type === 'popup_closed' ? 'cancelled' : (e && e.type) || 'cancelled'), { code: 'cancelled' })),
      });
      client.requestAccessToken(hint && !needConsent ? { prompt: '', login_hint: hint } : { prompt: 'consent', login_hint: hint || undefined });
    });
  }
  async function token(interactive) {
    if (tok && Date.now() < exp) return tok;
    if (!interactive) throw Object.assign(new Error('expired'), { code: 'expired' });
    if (window.google && google.accounts && google.accounts.oauth2) return request();   // no await before: keeps the tap
    await loadGis(); return request();
  }
  async function signOut() {
    try { if (tok && window.google && google.accounts) google.accounts.oauth2.revoke(tok, () => {}); } catch (e) {}
    tok = null; exp = 0; needConsent = true; try { sessionStorage.removeItem('lo_web_tok'); } catch (e) {}
  }
  window.loWebAuth = { token, signOut };

  /* ---------- page tweaks once the app is built ---------- */
  function ready() {
    document.documentElement.classList.add('web'); document.body.classList.add('web');
    // no sync folder in a browser: hide the Cloud sync box and its title
    const sb = document.querySelector('.sync-box:not(#shareBox)');
    if (sb) { const t = sb.previousElementSibling; if (t && t.classList.contains('sec-title')) t.style.display = 'none'; sb.style.display = 'none'; }
    const help = [...document.querySelectorAll('#view-settings div')].find(d => /Left Off · Quest Board/.test(d.textContent) && !d.children.length);
    if (help) help.textContent = 'Left Off · Quest Board by Blooming Grove Studios · web version (test)';
    // iPhone / iPad in Safari, not opened from the Home Screen
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    if (ios && !standalone && !localStorage.getItem('lo_a2hs_hide')) {
      const bar = document.createElement('div'); bar.className = 'web-a2hs';
      bar.innerHTML = '<span><b>Keep Left Off on this iPhone:</b> tap <b>Share</b> (□↑) → <b>Add to Home Screen</b>. Safari can clear websites you haven\'t opened in a week; Home Screen apps keep their data.</span><button aria-label="Hide">✕</button>';
      bar.querySelector('button').onclick = () => { localStorage.setItem('lo_a2hs_hide', '1'); bar.remove(); };
      document.body.appendChild(bar);
    }
    // ask the browser to keep this site's data
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
