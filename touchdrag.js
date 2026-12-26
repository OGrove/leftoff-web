/* Left Off — touch reordering (phones and touchscreens).
   Press and hold a card (or a step inside an open card) ~0.4 s, feel a tick, then drag.
   Drop on another card/step to reorder, or on a column tab (To do / Now / Done / Archive) to move the card there.
   A quick swipe still scrolls. Uses reorderCard / reorderStep / moveCardTo from board.js. */
(function () {
  'use strict';
  if (!('ontouchstart' in window)) return;
  const HOLD = 400, SLOP = 10, EDGE = 70;
  let pending = null, drag = null, raf = 0;
  const scroller = () => document.querySelector('main .scroll');

  // the landing line floats above everything, so an expanded step (or any clipping) can't hide it
  let line = null;
  function showLine(r, after, kind) {
    if (!line) { line = document.createElement('div'); line.className = 'tdrop-line'; document.getElementById('widget').appendChild(line); }
    line.className = 'tdrop-line ' + kind;
    Object.assign(line.style, { display: 'block', left: r.left + 'px', width: r.width + 'px', top: (after ? r.bottom + 1 : r.top - 4) + 'px' });
  }
  function clearMarks() {
    if (line) line.style.display = 'none';
    document.querySelectorAll('.bcol.drop').forEach(x => x.classList.remove('drop'));
  }

  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || drag) return;
    const t = e.target;
    if (t.closest('input,textarea,select,a,button,.cb,.ck-del,.ck-tog,.ck-edit')) return;
    let kind = null, el = null;
    const card = t.closest('.bcard'), step = t.closest('.ck');
    if (step && card && card.classList.contains('open') && t.closest('.ck-row')) { kind = 'step'; el = step; }
    else if (card && !card.classList.contains('open')) { kind = 'card'; el = card; }
    if (!kind) return;
    const p = e.touches[0];
    pending = { kind, el, x: p.clientX, y: p.clientY, timer: setTimeout(begin, HOLD) };
  }, { passive: true });

  function begin() {
    if (!pending) return;
    const { kind, el, x, y } = pending; pending = null;
    const r = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add('tdrag-ghost'); ghost.classList.remove('dragging');
    Object.assign(ghost.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' });
    document.getElementById('widget').appendChild(ghost);
    el.classList.add('dragging');
    drag = { kind, el, ghost, dy: y - r.top, x, y, target: null };
    try { navigator.vibrate && navigator.vibrate(12); } catch (err) {}
    autoScroll();
  }

  // the item whose slot the finger is in: above the first = before it, below the last = after it
  function nearest(els, y) {
    els = els.filter(el => el !== drag.el && !el.classList.contains('tdrag-ghost'));
    if (!els.length) return null;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (y < r.bottom) return { el, r, after: y > r.top + r.height / 2 };
    }
    const el = els[els.length - 1];
    return { el, r: el.getBoundingClientRect(), after: true };
  }
  function locate(x, y) {
    clearMarks(); drag.target = null;
    const hit = document.elementFromPoint(x, y); if (!hit) return;
    if (drag.kind === 'card') {
      const tab = hit.closest('.bcol');
      if (tab) { tab.classList.add('drop'); drag.target = { col: tab.dataset.col }; return; }
      const list = document.getElementById('bCards'), lr = list.getBoundingClientRect();
      if (x < lr.left || x > lr.right || y < lr.top - 30 || y > lr.bottom + 60) return;
      const t = nearest([...list.querySelectorAll('.bcard')], y);
      if (!t) return;
      showLine(t.r, t.after, 'card');
      drag.target = { id: t.el.dataset.cid, after: t.after };
    } else {
      const card = drag.el.closest('.bcard'), cr = card && card.getBoundingClientRect();
      if (!card || x < cr.left || x > cr.right) return;
      const steps = [...card.querySelectorAll('.ck')].filter(el => el.dataset.cid === drag.el.dataset.cid);
      const first = steps[0], last = steps[steps.length - 1];
      if (!first || y < first.getBoundingClientRect().top - 40 || y > last.getBoundingClientRect().bottom + 70) return;
      const t = nearest(steps, y);
      if (!t) return;
      showLine(t.r, t.after, 'step');
      drag.target = { id: t.el.dataset.sid, after: t.after };
    }
  }

  // scroll the list when the finger nears the top or bottom edge
  function autoScroll() {
    cancelAnimationFrame(raf);
    const step = () => {
      if (!drag) return;
      const sc = scroller();
      if (sc) {
        const r = sc.getBoundingClientRect();
        let v = 0;
        if (drag.y < r.top + EDGE) v = -Math.ceil((r.top + EDGE - drag.y) / 6);
        else if (drag.y > r.bottom - EDGE) v = Math.ceil((drag.y - (r.bottom - EDGE)) / 6);
        if (v) { sc.scrollTop += v; locate(drag.x, drag.y); }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  document.addEventListener('touchmove', e => {
    const p = e.touches[0];
    if (pending) {
      if (Math.abs(p.clientX - pending.x) > SLOP || Math.abs(p.clientY - pending.y) > SLOP) { clearTimeout(pending.timer); pending = null; }
      return;
    }
    if (!drag) return;
    e.preventDefault();                       // we're dragging, not scrolling
    drag.x = p.clientX; drag.y = p.clientY;
    drag.ghost.style.top = (p.clientY - drag.dy) + 'px';
    locate(p.clientX, p.clientY);
  }, { passive: false });

  function finish(apply) {
    if (pending) { clearTimeout(pending.timer); pending = null; }
    if (!drag) return;
    const d = drag; drag = null; cancelAnimationFrame(raf);
    d.ghost.remove(); d.el.classList.remove('dragging'); clearMarks();
    // the finger lift would otherwise "click" the card open
    const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
    document.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', eat, { capture: true }), 400);
    if (!apply || !d.target) return;
    if (d.kind === 'card') {
      if (d.target.col) moveCardTo(d.el.dataset.cid, d.target.col);
      else reorderCard(d.el.dataset.cid, d.target.id, d.target.after);
    } else reorderStep(d.el.dataset.cid, d.el.dataset.sid, d.target.id, d.target.after);
  }
  document.addEventListener('touchend', () => finish(true));
  document.addEventListener('touchcancel', () => finish(false));
  // Android's long-press menu would fight the drag
  document.addEventListener('contextmenu', e => { if (drag || pending) e.preventDefault(); });
})();
