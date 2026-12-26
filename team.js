"use strict";
/* =====================================================================
   Shared projects through Google Drive (stage 1 of the multi-user plan).
   - The owner's Drive holds "Left Off Shared/<project>" (folder properties: leftoff=share, pid=<project id>).
   - Every device that can edit writes ONLY its own file there: d-<device>.json = {game, cards, deleted}.
   - Drive's own sharing does the invite email and enforces who can edit (writer) or only view (reader).
   - Merging is the same rule as personal sync: newest edit wins, deletions travel as markers.
   Safety:
   - Nothing happens until someone signs in AND shares or adds a project.
   - Only the shared project's own cards are ever touched; nothing outside it.
   - A backup is written before the first share/add on a device.
   - If a merge would remove a big part of a project, it waits and asks (accept / keep my copy).
   Pictures in shared projects are not shared yet (they stay on each device).
   ===================================================================== */
(function () {
  const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
  const FMIME = 'application/vnd.google-apps.folder';
  const web = !!window.__loWeb, phone = !!window.__loPhone && !web;
  const G = { email: localStorage.getItem('lo_g_email') || '', on: false, err: '', shares: [], busy: false, last: 0 };
  const seen = {}, myIds = {}, hidden = new Set(JSON.parse(localStorage.getItem('lo_share_hidden') || '[]'));
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const devName = () => (typeof pcName !== 'undefined' && pcName) || localStorage.getItem('tbg_pc') || 'device';
  const myFileName = () => `d-${devName()}.json`;

  /* ---------- Google sign-in ---------- */
  async function token(interactive) {
    if (web) return window.loWebAuth.token(interactive);   // browser: Google Identity Services (web/web.js)
    if (phone) {
      const p = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.DriveAuth;
      if (!p) throw Object.assign(new Error('Google sign-in not available'), { code: 'no-plugin' });
      const r = await p.token({ interactive: !!interactive }); return r.token;
    }
    const r = await ipcRenderer.invoke('g-token');
    if (r && r.token) return r.token;
    throw Object.assign(new Error(r && r.error || 'signed-out'), { code: r && r.error || 'signed-out' });
  }
  async function api(url, opt = {}, retry = true) {
    const t = await token(false);
    const f = window.CapacitorWebFetch || window.fetch;
    const r = await f(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + t } });
    if (r.status === 401 && retry) {
      if (phone) { try { const p = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.DriveAuth; if (p && p.clear) await p.clear({ token: t }); } catch (e) {} }
      return api(url, opt, false); }
    if (r.status === 401) { G.on = false; G.err = 'Google needs you to sign in again.'; }
    if (r.status === 403 && web) { try { const t2 = await r.clone().text(); if (/insufficient.*scope/i.test(t2)) { await window.loWebAuth.signOut(); G.on = false;
      throw Object.assign(new Error('Google didn\'t give Left Off access to Drive. Tap Sign in with Google again and tick the box for Google Drive.'), { code: 'scope' }); } } catch (e) { if (e.code === 'scope') throw e; } }
    if (!r.ok) { let m = ''; try { m = (await r.json()).error.message; } catch (e) {}
      throw Object.assign(new Error(`Drive ${r.status}${m ? ': ' + m : ''}`), { status: r.status }); }
    return r;
  }
  const q = s => encodeURIComponent(s);
  async function whoAmI() {
    const j = await (await api(`${API}/about?fields=${q('user(emailAddress,displayName)')}`)).json();
    G.email = (j.user && j.user.emailAddress) || ''; localStorage.setItem('lo_g_email', G.email); return G.email;
  }
  async function signIn() {
    try {
      if (web) await token(true);   // first await: keeps the tap, so Safari allows Google's sign-in window
      else if (phone) { const t0 = await token(true); try { await whoAmI(); } catch (e) { const p = Capacitor.Plugins.DriveAuth; if (p.clear) await p.clear({ token: t0 }); await token(true); } }
      else { const r = await ipcRenderer.invoke('g-signin'); if (!r || r.error) { toast(r && r.error === 'cancelled' ? 'Sign-in cancelled' : 'Sign-in failed' + (r && r.error ? ': ' + r.error : '')); return false; } }
      await whoAmI(); G.on = true; G.err = ''; toast('Signed in as ' + G.email); renderShareUI(); teamPoll(true); return true;
    } catch (e) { G.err = String(e.message || e); renderShareUI(); toast(e.code === 'scope' ? 'Tick the Google Drive box when signing in' : e.code === 'cancelled' ? 'Sign-in cancelled' : 'Sign-in failed'); return false; }
  }
  async function signOut() {
    if (web) await window.loWebAuth.signOut(); else if (!phone) await ipcRenderer.invoke('g-signout');
    G.on = false; G.email = ''; localStorage.removeItem('lo_g_email'); renderShareUI(); toast('Signed out of Google. Your boards stay as they are.');
  }
  async function checkSignedIn() {
    try {
      if (web) { /* token(false) below: works while this tab holds a token */ }
      else if (!phone) { const s = await ipcRenderer.invoke('g-status'); if (!s) { G.on = false; return false; } }
      else if (!localStorage.getItem('lo_g_email')) { G.on = false; return false; }  // phone: only after "Sign in" here once
      await token(false); if (!G.email) await whoAmI(); G.on = true; G.err = ''; return true;
    } catch (e) { G.on = false;
      G.err = web ? (localStorage.getItem('lo_g_email') ? 'Tap Sign in with Google to reconnect.' : '') : (e.code === 'expired' ? 'Google sign-in expired. Sign in again.' : ''); return false; }
  }

  /* ---------- Drive helpers ---------- */
  async function listIn(fid) {
    const r = await (await api(`${API}/files?q=${q(`'${fid}' in parents and trashed=false`)}&fields=${q('files(id,name,modifiedTime)')}&pageSize=200`)).json();
    return r.files || [];
  }
  async function readJson(id) { return (await api(`${API}/files/${id}?alt=media`)).json(); }
  async function createFolder(name, parent, props) {
    const body = { name, mimeType: FMIME, properties: props }; if (parent) body.parents = [parent];
    return (await api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  }
  async function putJson(fid, name, doc, id) {
    if (!id) id = (await (await api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, parents: [fid], mimeType: 'application/json' }) })).json()).id;
    await api(`${UP}/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc) });
    return id;
  }
  async function rootFolder() {
    const r = await (await api(`${API}/files?q=${q("properties has { key='leftoff' and value='root' } and 'me' in owners and trashed=false")}&fields=${q('files(id)')}`)).json();
    if (r.files && r.files.length) return r.files[0].id;
    return (await createFolder('Left Off Shared', null, { leftoff: 'root' })).id;
  }
  async function listShares() {
    const r = await (await api(`${API}/files?q=${q("properties has { key='leftoff' and value='share' } and trashed=false")}&fields=${q('files(id,name,ownedByMe,owners(emailAddress,displayName),capabilities(canAddChildren),properties)')}&pageSize=200`)).json();
    return (r.files || []).map(f => ({ fid: f.id, name: f.name, pid: f.properties && f.properties.pid, own: !!f.ownedByMe,
      owner: (f.owners && f.owners[0] && (f.owners[0].displayName || f.owners[0].emailAddress)) || '', ownerEmail: (f.owners && f.owners[0] && f.owners[0].emailAddress) || '',
      role: f.ownedByMe ? 'owner' : (f.capabilities && f.capabilities.canAddChildren ? 'writer' : 'reader') }));
  }
  async function members(fid) {
    const r = await (await api(`${API}/files/${fid}/permissions?fields=${q('permissions(id,emailAddress,displayName,role)')}`)).json();
    return (r.permissions || []).filter(p => p.role !== 'owner');
  }

  /* ---------- this device's file for a shared project ---------- */
  const projCards = pid => state.cards.filter(c => String(c.gameId) === pid);
  function myDoc(g) {
    const pid = String(g.id), cards = projCards(pid), cur = new Set(cards.map(c => String(c.id))), now = Date.now();
    const prev = lsGet('lo_sh_ids_' + pid, []), del = lsGet('lo_sh_del_' + pid, {});
    prev.forEach(id => { if (!cur.has(id) && !del[id]) del[id] = (state.deleted && state.deleted[id]) || now; });
    cur.forEach(id => { delete del[id]; });
    for (const id in del) if (del[id] < now - 30 * 864e5) delete del[id];
    localStorage.setItem('lo_sh_del_' + pid, JSON.stringify(del)); localStorage.setItem('lo_sh_ids_' + pid, JSON.stringify([...cur]));
    const gg = Object.assign({}, g); delete gg.share;
    return { v: 1, kind: 'leftoff-share', pid, by: G.email, pc: devName(), at: now, game: gg, cards, deleted: del };
  }
  const sig = d => JSON.stringify([d.game, d.cards, d.deleted]);

  /* ---------- merge (newest edit wins; markers for deletions) ---------- */
  function mergeInto(g, docs) {
    const pid = String(g.id), mine = myDoc(g), all = [mine, ...docs];
    const deleted = {}; all.forEach(d => { for (const id in (d.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, d.deleted[id]); });
    const best = new Map();
    all.forEach(d => (d.cards || []).forEach(c => { if (!c || c.id == null) return; const id = String(c.id);
      if (deleted[id] && deleted[id] >= (c._u || 0)) return;
      if (!best.has(id) || (c._u || 0) > (best.get(id)._u || 0)) best.set(id, c); }));
    let game = null; all.forEach(d => { if (d.game && (!game || (d.game._u || 0) > (game._u || 0))) game = d.game; });
    const local = projCards(pid), remove = local.filter(c => !best.has(String(c.id)));
    return { game, best, remove, local };
  }
  // write merged data without re-stamping it as a local edit (that would bounce between devices forever)
  function commit(removed) {
    const now = Date.now(); (removed || []).forEach(id => { if (state.deleted) state.deleted[id] = now; });
    if (typeof takeSnap === 'function') takeSnap();
    localStorage.setItem(LS, JSON.stringify(state)); if (typeof syncAfterSave === 'function') syncAfterSave();
    if (typeof renderBoard === 'function') renderBoard();
  }
  function applyMerge(g, m) {
    if (typeof flushSave === 'function') flushSave();
    const pid = String(g.id); let changed = false, removed = [];
    if (m.game && (m.game._u || 0) > (g._u || 0)) { const keep = g.share; Object.keys(g).forEach(k => { if (k !== 'id') delete g[k]; });
      Object.assign(g, m.game, { id: g.id, share: keep, privacy: 'shared' }); changed = true; }
    m.best.forEach((c, id) => {
      const i = state.cards.findIndex(x => String(x.id) === id);
      if (i < 0) { if (state.deleted && state.deleted[id] && state.deleted[id] >= (c._u || 0)) return; state.cards.push(Object.assign({}, c, { gameId: g.id })); changed = true; return; }
      const cur = state.cards[i];
      if (String(cur.gameId) !== pid && (cur._u || 0) >= (c._u || 0)) return;   // moved out of the project here, more recently
      if ((c._u || 0) > (cur._u || 0)) { state.cards[i] = Object.assign({}, c, { gameId: g.id }); changed = true; }
    });
    if (m.remove.length) { const rm = new Set(m.remove.map(c => String(c.id))); state.cards = state.cards.filter(c => !rm.has(String(c.id))); removed = [...rm]; changed = true; }
    if (changed) commit(removed);
    return changed;
  }

  /* ---------- big deletions wait for a choice ---------- */
  const held = {};
  function holdBig(g, m, who) {
    held[g.id] = m; const bar = document.createElement('div'); bar.className = 'share-hold';
    bar.innerHTML = `<span>⚠ <b></b> removed ${m.remove.length} of ${m.local.length} cards in <b></b>.</span><button class="btn">Accept the change</button><button class="btn ghost">Keep my version as a private copy</button>`;
    const b = bar.querySelectorAll('b'); b[0].textContent = who || 'Someone'; b[1].textContent = g.name;
    const [acc, keep] = bar.querySelectorAll('button');
    acc.onclick = () => { delete held[g.id]; bar.remove(); applyMerge(g, m); toast('Updated ' + g.name); };
    keep.onclick = () => { delete held[g.id]; bar.remove(); copyProject(g, m.local, ' (my copy)'); applyMerge(g, m); toast('Kept your version as a private copy'); };
    document.body.appendChild(bar);
  }
  function copyProject(g, cards, suffix) {
    const now = Date.now(), ng = Object.assign({}, g, { id: uid(), name: g.name + suffix, updated: now }); delete ng.share; delete ng.privacy; delete ng._u;
    state.games.push(ng);
    cards.forEach(c => { const nc = JSON.parse(JSON.stringify(c)); nc.id = uid(); nc.gameId = ng.id; delete nc._u;
      (nc.items || []).forEach(s => { s.id = uid(); }); state.cards.push(nc); });
    save(); if (typeof renderBoard === 'function') renderBoard(); return ng;
  }

  /* ---------- one shared project: read others, merge, write mine ---------- */
  const live = g => g.share && G.shares.find(s => s.fid === g.share.fid);
  const roleHere = g => { const s = live(g); return s ? s.role : (g.share && g.share.role) || 'reader'; };
  async function syncOne(g, force) {
    if (typeof flushSave === 'function') flushSave();   // stamp edits made in the last moments first
    const fid = g.share.fid, files = await listIn(fid), mineN = myFileName();
    const others = files.filter(f => /^d-.+\.json$/.test(f.name) && f.name !== mineN), mineF = files.find(f => f.name === mineN);
    const s = others.map(f => f.id + f.modifiedTime).join('|');
    if (held[g.id]) return;
    if (force || seen[fid] !== s) {
      const docs = []; let who = '';
      for (const f of others) { try { const d = await readJson(f.id); if (d && d.kind === 'leftoff-share') { docs.push(d); if ((d.at || 0) > 0) who = d.by || who; } } catch (e) {} }
      const m = mergeInto(g, docs);
      const ae = document.activeElement; if (!force && ae && ae.matches && ae.matches('input[type=text],textarea') && ae.value) return;  // not while typing
      if (m.remove.length >= 3 && m.remove.length >= m.local.length * 0.5) { holdBig(g, m, who); seen[fid] = s; return; }
      const ch = applyMerge(g, m);
      if (ch && !force) toast(`👥 ${g.name} updated`);
      seen[fid] = s;
    }
    if (roleHere(g) === 'reader') return;
    const doc = myDoc(g), k = sig(doc);
    if (!mineF || myIds[fid] !== k) { await putJson(fid, mineN, doc, mineF && mineF.id); myIds[fid] = k; }
  }

  /* ---------- poll: every minute while open ---------- */
  async function teamPoll(force) {
    if (G.busy) return; if (!G.on && !(await checkSignedIn())) { renderShareUI(); return; }
    G.busy = true; G.err = '';
    try {
      G.shares = await listShares();
      for (const g of state.games.filter(x => x.share && x.share.fid)) {
        if (!G.shares.some(s => s.fid === g.share.fid)) continue;   // access removed: keep the local copy, stop syncing
        try { await syncOne(g, force); } catch (e) { G.err = `${g.name}: ` + String(e.message || e); }
      }
      const fresh = G.shares.filter(s => !s.own && !hidden.has(s.fid) && !state.games.some(g => g.share && g.share.fid === s.fid));
      fresh.forEach(s => { if (!seen['inv' + s.fid]) { seen['inv' + s.fid] = 1; toast(`👥 ${s.owner} shared "${s.name}" with you · see Settings → Sharing`); } });
      G.last = Date.now();
    } catch (e) { if (e.code === 'expired' || e.code === 'signed-out') { G.on = false; G.err = 'Google sign-in timed out. Tap Sign in with Google.'; } else G.err = String(e.message || e); }
    finally { G.busy = false; renderShareUI(); }
  }
  setInterval(() => { if (!document.hidden && (G.on || state.games.some(g => g.share))) teamPoll(false); }, 60e3);
  setTimeout(() => { checkSignedIn().then(ok => { if (ok) teamPoll(true); else renderShareUI(); }); }, 6000);

  /* ---------- share / add / leave ---------- */
  async function backupOnce() { if (localStorage.getItem('lo_share_backup')) return;
    try { if (typeof dailyBackup === 'function') await dailyBackup(true); } catch (e) {} localStorage.setItem('lo_share_backup', '1'); }
  async function shareProject(g, email, role) {
    email = String(email || '').trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Type an email address'); return false; }
    if (g.privacy === 'device') { toast('🔒 This project stays on this device. Change "Saved on" first.'); return false; }
    await backupOnce();
    if (!g.share) {
      const root = await rootFolder(), f = await createFolder(g.name, root, { leftoff: 'share', pid: String(g.id) });
      g.share = { fid: f.id, role: 'owner', owner: G.email }; g.privacy = 'shared'; save(); await syncOne(g, true);
    }
    const msg = `${G.email} shared "${g.name}" with you in Left Off. Open Left Off (or https://ogrove.github.io/leftoff-web/ in a browser), sign in with this Google account under Settings → Sharing, and tap Add.`;
    await api(`${API}/files/${g.share.fid}/permissions?sendNotificationEmail=true&emailMessage=${q(msg)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'user', role: role === 'reader' ? 'reader' : 'writer', emailAddress: email }) });
    toast(`👥 Shared "${g.name}" with ${email}`); renderBoard(); return true;
  }
  async function addShare(s, copy) {
    await backupOnce();
    const files = await listIn(s.fid), docs = [];
    for (const f of files.filter(f => /^d-.+\.json$/.test(f.name))) { try { const d = await readJson(f.id); if (d && d.kind === 'leftoff-share') docs.push(d); } catch (e) {} }
    if (!docs.length) { toast('Nothing in that project yet. Try again in a minute.'); return; }
    let game = null; docs.forEach(d => { if (d.game && (!game || (d.game._u || 0) > (game._u || 0))) game = d.game; });
    const cardsBy = new Map(), del = {};
    docs.forEach(d => { for (const id in (d.deleted || {})) del[id] = Math.max(del[id] || 0, d.deleted[id]); });
    docs.forEach(d => (d.cards || []).forEach(c => { const id = String(c.id); if (del[id] && del[id] >= (c._u || 0)) return;
      if (!cardsBy.has(id) || (c._u || 0) > (cardsBy.get(id)._u || 0)) cardsBy.set(id, c); }));
    const cards = [...cardsBy.values()];
    if (copy) { copyProject(Object.assign({}, game, { name: s.name }), cards, ''); hidden.add(s.fid); localStorage.setItem('lo_share_hidden', JSON.stringify([...hidden])); toast(`Copied "${s.name}" into your projects`); renderShareUI(); return; }
    if (state.games.some(g => String(g.id) === String(game.id))) { toast('You already have this project'); return; }
    const g = Object.assign({}, game, { privacy: 'shared', share: { fid: s.fid, role: s.role, owner: s.ownerEmail } });
    state.games.push(g); cards.forEach(c => state.cards.push(Object.assign({}, c, { gameId: g.id })));
    localStorage.setItem('lo_sh_ids_' + g.id, JSON.stringify(cards.map(c => String(c.id))));
    state.currentGame = g.id; commit([]); renderShareUI();
    toast(`👥 Added "${s.name}"` + (s.role === 'reader' ? ' (view only)' : ''));
  }
  function leaveShare(g) {   // keep the last version as a private project
    if (g.share) { hidden.add(g.share.fid); localStorage.setItem('lo_share_hidden', JSON.stringify([...hidden])); }
    delete g.share; delete g.privacy; g.updated = Date.now(); save(); renderBoard(); renderShareUI(); toast(`"${g.name}" is now a private copy`);
  }
  function hideInvite(s) { hidden.add(s.fid); localStorage.setItem('lo_share_hidden', JSON.stringify([...hidden])); renderShareUI(); }

  /* ---------- project panel row: Share ---------- */
  function shareRow(g, p) {
    const row = document.createElement('div'); row.className = 'gp-row gp-share'; row.innerHTML = '<span>Share</span><div class="gp-share-b"></div>';
    const box = row.querySelector('.gp-share-b'), foot = p.querySelector('.gp-foot');
    if (g.privacy === 'device') { box.innerHTML = '<span class="gp-hint">🔒 Stays on this device, so it can\'t be shared.</span>'; p.insertBefore(row, foot); return; }
    if (!G.on) { const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = 'Sign in with Google to share'; b.onclick = signIn; box.appendChild(b); p.insertBefore(row, foot); return; }
    const lv = live(g), mineOwn = !g.share || (lv ? lv.own : g.share.role === 'owner');
    if (g.share && G.shares.length && !lv) { box.innerHTML = `<span class="gp-hint">👥 Shared by ${esc(g.share.owner || 'you')}. The Google account signed in here (${esc(G.email)}) doesn't have access, so it isn't syncing on this device.</span>`; p.insertBefore(row, foot); return; }
    if (mineOwn) {
      box.innerHTML = '<div class="gp-share-line"><input type="email" class="gp-share-in" placeholder="Their email"><select class="gp-share-role"><option value="writer">Can edit</option><option value="reader">Can view</option></select><button class="btn gp-share-go">Share</button></div><div class="gp-share-list"></div>';
      const inp = box.querySelector('.gp-share-in'), go = box.querySelector('.gp-share-go');
      const doit = async () => { go.disabled = true; go.textContent = 'Sharing…'; try { if (await shareProject(g, inp.value, box.querySelector('.gp-share-role').value)) inp.value = ''; }
        catch (e) { toast('Couldn\'t share: ' + (e.message || e)); } finally { go.disabled = false; go.textContent = 'Share'; } };
      go.onclick = doit; inp.onkeydown = e => { if (e.key === 'Enter') doit(); };
      if (g.share) { const list = box.querySelector('.gp-share-list'); list.textContent = 'Loading who has access…';
        members(g.share.fid).then(ms => { list.textContent = ''; if (!ms.length) { list.textContent = 'Not shared with anyone yet.'; return; }
          ms.forEach(mb => { const r = document.createElement('div'); r.className = 'gp-share-m';
            r.innerHTML = `<span></span><small>${mb.role === 'reader' ? 'can view' : 'can edit'}</small><button class="gp-share-x" title="Remove access">✕</button>`;
            r.querySelector('span').textContent = mb.displayName || mb.emailAddress;
            r.querySelector('button').onclick = async () => { try { await api(`${API}/files/${g.share.fid}/permissions/${mb.id}`, { method: 'DELETE' }); r.remove(); toast('Access removed. They keep their last copy.'); } catch (e) { toast('Couldn\'t remove: ' + e.message); } };
            list.appendChild(r); }); }).catch(() => { list.textContent = ''; });
      }
    } else {
      box.innerHTML = `<span class="gp-hint">👥 Shared by ${esc((lv && lv.owner) || g.share.owner || 'someone')} · ${roleHere(g) === 'reader' ? 'view only (your changes stay on this device)' : 'you can edit'}</span> <button class="btn ghost gp-share-leave">Leave (keep a private copy)</button>`;
      box.querySelector('.gp-share-leave').onclick = () => leaveShare(g);
    }
    p.insertBefore(row, foot);
  }

  /* ---------- Settings → Sharing ---------- */
  function renderShareUI() {
    const el = document.getElementById('shareBox'); if (!el) return;
    const inv = G.shares.filter(s => !s.own && !hidden.has(s.fid) && !state.games.some(g => g.share && g.share.fid === s.fid));
    const mine = state.games.filter(g => g.share);
    let h = '';
    if (!G.on) h += `<div>${G.err ? '<b style="color:var(--danger)">' + esc(G.err) + '</b><br>' : ''}Sign in with Google to share projects with people you choose, or open projects shared with you. Your boards don't change when you sign in.</div><div class="row" style="justify-content:flex-start;margin-top:8px"><button class="btn" id="shareSignIn">Sign in with Google</button></div>`;
    else h += `<div><b style="color:var(--accent2)">● Signed in</b> as ${esc(G.email)}${G.last ? ' · checked ' + agoS(G.last) : ''}${G.err ? '<br><small style="color:var(--danger)">' + esc(G.err) + '</small>' : ''}</div>`;
    if (inv.length) h += '<div class="share-sub">Shared with you</div>' + inv.map((s, i) => `<div class="share-inv" data-i="${i}"><span><b>${esc(s.name)}</b> · from ${esc(s.owner)}${s.role === 'reader' ? ' · view only' : ''}</span><button class="btn share-add">Add</button><button class="btn ghost share-copy">Make a copy</button><button class="btn ghost share-hide" title="Hide">✕</button></div>`).join('');
    if (mine.length) h += '<div class="share-sub">Shared projects</div>' + mine.map(g => { const lv = live(g);
      const who = !G.on || !G.shares.length ? (g.share.role === 'owner' ? 'yours' : 'from ' + esc(g.share.owner || ''))
        : !lv ? 'no access for ' + esc(G.email) + ' · not syncing here' : lv.own ? 'yours' : 'from ' + esc(lv.owner) + (lv.role === 'reader' ? ' · view only' : ' · can edit');
      return `<div class="share-p">👥 ${esc(g.name)} <small>${who}</small></div>`; }).join('');
    if (G.on) h += `<div class="row" style="justify-content:flex-start;margin-top:8px"><button class="btn" id="shareNow">Check now</button>${phone ? '' : '<button class="btn ghost" id="shareSignOut">Sign out of Google</button>'}</div>`;
    h += '<div class="sync-pc">Share a project from its ⋯ menu. Pictures aren\'t shared yet.</div>';
    el.innerHTML = h;
    const by = id => document.getElementById(id);
    if (by('shareSignIn')) by('shareSignIn').onclick = signIn;
    if (by('shareSignOut')) by('shareSignOut').onclick = signOut;
    if (by('shareNow')) by('shareNow').onclick = () => teamPoll(true);
    el.querySelectorAll('.share-inv').forEach(r => { const s = inv[+r.dataset.i];
      r.querySelector('.share-add').onclick = () => addShare(s, false).catch(e => toast('Couldn\'t add: ' + e.message));
      r.querySelector('.share-copy').onclick = () => addShare(s, true).catch(e => toast('Couldn\'t copy: ' + e.message));
      r.querySelector('.share-hide').onclick = () => hideInvite(s); });
  }

  window.shareRow = shareRow; window.renderShareUI = renderShareUI; window.teamPoll = teamPoll;
  window.__team = { mergeInto, applyMerge, myDoc, G, shareProject, addShare, syncOne, listShares, leaveShare, held };   // for tests
})();
