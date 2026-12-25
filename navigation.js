'use strict';
// Navigation directionnelle, indépendante du lecteur et utilisable sans API TV propriétaire.
window.ZapNavigation = (function () {
  function center(rect) { return { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 }; }
  function choose(rect, candidates, direction) {
    const start = center(rect);
    const horizontal = direction === 'left' || direction === 'right';
    const reverse = direction === 'left' || direction === 'up';
    let best = null, bestScore = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i], end = center(candidate.rect);
      const along = (horizontal ? end.x - start.x : end.y - start.y) * (reverse ? -1 : 1);
      if (along < 2) continue;
      const across = Math.abs(horizontal ? end.y - start.y : end.x - start.x);
      const overlap = horizontal
        ? Math.min(rect.bottom, candidate.rect.bottom) - Math.max(rect.top, candidate.rect.top)
        : Math.min(rect.right, candidate.rect.right) - Math.max(rect.left, candidate.rect.left);
      // Les éléments du même axe sont préférés; une diagonale reste possible aux limites.
      const score = along + 2.6 * across + (overlap <= 0 ? 120 : 0);
      if (score < bestScore) { bestScore = score; best = candidate.value; }
    }
    return best;
  }
  const arrows = { ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', Left:'left', Right:'right', Up:'up', Down:'down', 37:'left', 39:'right', 38:'up', 40:'down' };
  const back = { Escape:true, Backspace:true, BrowserBack:true, GoBack:true, Back:true, 27:true, 8:true, 461:true, 10009:true };
  function focus(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); }
    try { el.scrollIntoView({ block:'nearest', inline:'nearest' }); } catch (_) { el.scrollIntoView(false); }
  }
  function attach(doc, onBack) {
    doc.addEventListener('keydown', function (event) {
      const active = doc.activeElement;
      const key = event.key && event.key !== 'Unidentified' ? event.key : event.keyCode;
      const editing = active && /^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(active.tagName);
      // Sur une saisie, conserver les touches d'édition et le clavier virtuel natifs.
      if (editing && key !== 'Escape' && key !== 27 && key !== 'BrowserBack' && key !== 'GoBack' && key !== 461 && key !== 10009) return;
      if (back[key]) {
        if (onBack()) event.preventDefault();
        return;
      }
      if (key === 13 && !editing && active && typeof active.click === 'function') { event.preventDefault(); active.click(); return; }
      const direction = arrows[key];
      if (!direction) return;
      const root = doc.querySelector('dialog[open]') || doc;
      const items = Array.from(root.querySelectorAll('button, a[href], input, select, video[controls], [tabindex="0"]'))
        .filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[hidden]') && el.getClientRects().length);
      if (!items.length) return;
      if (items.indexOf(active) === -1) {
        event.preventDefault(); focus(items[0]); return;
      }
      const target = choose(active.getBoundingClientRect(), items.filter(el => el !== active)
        .map(el => ({ value: el, rect: el.getBoundingClientRect() })), direction);
      if (target) { event.preventDefault(); focus(target); }
    });
  }
  return { choose, attach, focus };
})();
