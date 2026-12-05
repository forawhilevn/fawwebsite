/* Home hero slider: auto-advance every 3s with cross-fade, arrows, dots, swipe. Works with Barba (delegated + one global tick). */
(function () {
  var last = 0, startX = null, startY = null, touchRoot = null;

  // there can be two sliders (desktop + mobile banners); only the one that is visible runs
  function slider() {
    var all = document.querySelectorAll('[data-hero-slider]');
    for (var i = 0; i < all.length; i++) { if (all[i].offsetWidth > 0) return all[i]; }
    return all[0] || null;
  }
  function own(e) { return e.target.closest ? e.target.closest('[data-hero-slider]') : null; }
  function slides(root) { return Array.prototype.slice.call(root.querySelectorAll('[data-hero-slide]')); }

  function go(root, n) {
    var list = slides(root);
    if (list.length < 2) return;
    var cur = list.findIndex(function (s) { return s.classList.contains('is-active'); });
    n = (n + list.length) % list.length;
    if (n === cur) return;
    list.forEach(function (s, i) {
      s.classList.toggle('is-active', i === n);
      if (i === n) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-hero-dot]'), function (d, i) { d.classList.toggle('is-active', i === n); });
    last = Date.now();
  }
  function current(root) {
    return slides(root).findIndex(function (s) { return s.classList.contains('is-active'); });
  }

  document.addEventListener('click', function (e) {
    var root = own(e);
    if (!root) return;
    var step = e.target.closest('[data-hero-step]');
    if (step) { go(root, current(root) + Number(step.getAttribute('data-hero-step'))); return; }
    var dot = e.target.closest('[data-hero-dot]');
    if (dot) go(root, Number(dot.getAttribute('data-hero-dot')));
  });

  document.addEventListener('touchstart', function (e) {
    var root = own(e);
    if (!root) { startX = null; return; }
    touchRoot = root;
    startX = e.touches[0].clientX; startY = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    var root = touchRoot;
    if (!root || startX === null) return;
    var dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
    startX = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) go(root, current(root) + (dx < 0 ? 1 : -1));
  }, { passive: true });

  // one timer for the whole session; the countdown (data-interval, 5s) restarts after every change (auto or manual)
  setInterval(function () {
    var root = slider();
    if (!root || document.hidden) return;
    if (document.documentElement.classList.contains('intro-running')) { last = Date.now(); return; } // wait for the intro video
    var interval = Number(root.getAttribute('data-interval')) || 5000;
    if (!last) last = Date.now();
    if (Date.now() - last >= interval) go(root, current(root) + 1);
  }, 250);
})();

/* Home: "scroll down to see more" hint inside the main banner when the visitor stays at the top for 2s
   (same look as the product page hint). Any scroll / wheel / touch / key / click hides it. */
(function () {
  var el = null, timer = null, bound = false;
  var EVENTS = ['wheel', 'touchmove', 'keydown', 'click'];

  function atTop() { return (window.scrollY || window.pageYOffset || 0) <= 10; }
  function visibleHero() {
    var all = document.querySelectorAll('[data-hero-slider]');
    for (var i = 0; i < all.length; i++) { if (all[i].offsetWidth > 0) return all[i]; }
    return null;
  }
  function dismiss() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (el && el.parentNode) el.parentNode.removeChild(el);
    el = null;
    if (bound) {
      window.removeEventListener('scroll', onScroll);
      EVENTS.forEach(function (n) { window.removeEventListener(n, onInput); });
      bound = false;
    }
  }
  function onScroll() { if (!atTop()) dismiss(); }
  function onInput(e) {
    if (e && e.type === 'keydown' && ['ArrowDown', 'PageDown', ' ', 'End'].indexOf(e.key) === -1) return;
    dismiss();
  }
  function show() {
    timer = null;
    if (el || !atTop()) return;
    // wait while the intro video is still on screen
    if (document.documentElement.classList.contains('intro-running')) { timer = setTimeout(show, 1000); return; }
    var hero = visibleHero();
    if (!hero) return;
    var en = document.documentElement.lang === 'en';
    el = document.createElement('div');
    el.className = 'pdp-scrollhint home-scrollhint';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<span>' + (en ? 'Scroll down to see more' : 'Lướt xuống để xem thêm') + '</span>' +
      '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 6l5 5 5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    hero.appendChild(el);
  }
  function arm() {
    dismiss();
    if (!visibleHero() || !atTop()) return;
    if (document.documentElement.scrollHeight - window.innerHeight < 200) return;
    window.addEventListener('scroll', onScroll, { passive: true });
    EVENTS.forEach(function (n) { window.addEventListener(n, onInput, { passive: n !== 'keydown' }); });
    bound = true;
    timer = setTimeout(show, 2000);
  }

  var previousRebind = window.FAWApp && window.FAWApp.rebind;
  window.FAWApp = window.FAWApp || {};
  window.FAWApp.rebind = function () {
    if (typeof previousRebind === 'function') previousRebind();
    arm();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm); else arm();
})();
