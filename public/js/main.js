(function () {
  window.FAWApp = window.FAWApp || {};

  // Keep the page from looking smaller when the visitor zooms the browser out
  // (desktop only): counter-scale the page so it keeps its normal size.
  (function keepScale() {
    var root = document.documentElement;
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
    function apply() {
      var ratio = window.outerWidth && window.innerWidth ? window.innerWidth / window.outerWidth : 1;
      // only react to zooming OUT; devtools/zooming in make the ratio < 1
      var z = ratio > 1.08 && ratio < 5 ? ratio : 1;
      root.style.zoom = z === 1 ? '' : String(z);
    }
    window.addEventListener('resize', apply);
    apply();
  })();

  // Sub-banner animations must always play on a loop. iPhones in Low Power Mode block
  // autoplay, so we retry on load, when the page becomes visible again, and on the
  // visitor's first touch / scroll (a gesture lets the video start).
  (function loopVideos() {
    function kick() {
      document.querySelectorAll('.sub-banner video').forEach(function (v) {
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        v.setAttribute('webkit-playsinline', '');
        if (v.paused) {
          var p = v.play();
          if (p && p.catch) p.catch(function () {});
        }
      });
    }
    window.FAWApp.playLoopVideos = kick;
    ['touchstart', 'pointerdown', 'scroll', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, kick, { passive: true });
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) kick(); });
    window.addEventListener('pageshow', kick);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', kick);
    else kick();
  })();

  // Page titles in capitals: letters with a mark above the capital (Ử, Ả, Ố, Ề...) reach higher
  // than the title box, so those titles get a little extra room under the header (see CSS).
  (function markAccentTitles() {
    var TOP_MARKS = /[\u0300\u0301\u0303\u0309\u0302\u0306\u031B]/;
    function mark() {
      document.querySelectorAll('main .page-title, main .about-title, main .policy-title').forEach(function (el) {
        var text = (el.textContent || '').normalize('NFD');
        el.classList.toggle('has-top-accent', TOP_MARKS.test(text));
      });
    }
    window.FAWApp.markAccentTitles = mark;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark);
    else mark();
  })();

  // Product page behaviour (variants, AJAX cart, mini-cart, size chart, bottom
  // sheet) now lives in /js/product.js.

  // Mobile header hamburger menu
  // Lifestyle: thumbnails open a pop up with the other photos of that set
  var lifeModal = null;
  var LIFE_EN = function () { return document.documentElement.lang === 'en'; };
  function lifeBuild() {
    if (lifeModal) return lifeModal;
    var m = document.createElement('div');
    m.className = 'life-modal';
    m.hidden = true;
    m.innerHTML =
      '<div class="life-modal__backdrop" data-life-close></div>' +
      '<div class="life-modal__box" role="dialog" aria-modal="true">' +
        '<div class="life-modal__head">' +
          '<button type="button" class="life-modal__back" data-life-close aria-label="Back">&lsaquo;</button>' +
          '<h3 class="life-modal__title"></h3>' +
          '<button type="button" class="life-modal__prodbtn" data-sheet-open hidden></button>' +
          '<button type="button" class="life-modal__close" data-life-close aria-label="Close">&times;</button>' +
        '</div>' +
        '<div class="life-modal__scroll" data-lenis-prevent>' +
          '<div class="life-modal__info"><p class="life-modal__desc" hidden></p><p class="life-modal__credit" hidden></p></div>' +
          '<div class="life-modal__grid"></div></div>' +
        '<aside class="life-modal__side" data-lenis-prevent hidden>' +
          '<h4 class="life-modal__side-title"></h4><div class="life-plist" data-plist></div></aside>' +
      '</div>' +
      '<div class="life-sheet" hidden>' +
        '<div class="life-sheet__shade" data-sheet-close></div>' +
        '<div class="life-sheet__panel" data-lenis-prevent>' +
          '<div class="life-sheet__head"><span class="life-sheet__title"></span><button type="button" class="life-sheet__x" data-sheet-close aria-label="Close">&times;</button></div>' +
          '<div class="life-plist" data-plist></div></div>' +
      '</div>' +
      '<div class="life-zoom" hidden>' +
        '<button type="button" class="life-zoom__btn life-zoom__close" data-zoom-close aria-label="Close">&times;</button>' +
        '<button type="button" class="life-zoom__btn life-zoom__back" data-zoom-close aria-label="Back">&lsaquo;</button>' +
        '<button type="button" class="life-zoom__btn life-zoom__nav life-zoom__nav--prev" data-zoom-step="-1" aria-label="Prev">&lsaquo;</button>' +
        '<button type="button" class="life-zoom__btn life-zoom__nav life-zoom__nav--next" data-zoom-step="1" aria-label="Next">&rsaquo;</button>' +
        '<img class="life-zoom__img" alt="" draggable="false" />' +
      '</div>';
    m.setAttribute('data-lenis-prevent', '');
    // the pop up never scrolls the page behind it: wheel over the empty areas drives the photos column
    m.addEventListener('wheel', function (e) {
      if (!m.querySelector('.life-zoom').hidden) { e.preventDefault(); return; }
      var sc = m.querySelector('.life-modal__scroll');
      var side = m.querySelector('.life-modal__side');
      var sheet = m.querySelector('.life-sheet__panel');
      if (sc.contains(e.target) || side.contains(e.target) || sheet.contains(e.target)) return;
      e.preventDefault();
      sc.scrollTop += e.deltaY;
    }, { passive: false });
    m.addEventListener('touchmove', function (e) {
      var sc = m.querySelector('.life-modal__scroll');
      var sheet = m.querySelector('.life-sheet__panel');
      if (!sc.contains(e.target) && !sheet.contains(e.target)) e.preventDefault();
    }, { passive: false });
    document.body.appendChild(m);
    lifeModal = m;
    return m;
  }
  function lifeFillProducts(m, list) {
    Array.prototype.forEach.call(m.querySelectorAll('[data-plist]'), function (box) {
      box.innerHTML = '';
      list.forEach(function (p) {
        var a = document.createElement('a');
        a.className = 'life-prod';
        a.href = p.url;
        var imgWrap = document.createElement('span'); imgWrap.className = 'life-prod__img';
        if (p.image) { var im = document.createElement('img'); im.src = p.image; im.alt = p.name || ''; im.loading = 'lazy'; imgWrap.appendChild(im); }
        if (p.soldOut) { var so = document.createElement('span'); so.className = 'life-prod__soldout'; so.textContent = 'SOLD OUT'; imgWrap.appendChild(so); }
        var info = document.createElement('span'); info.className = 'life-prod__info';
        var nm = document.createElement('span'); nm.className = 'life-prod__name'; nm.textContent = p.name || '';
        var pr = document.createElement('span'); pr.className = 'life-prod__price'; pr.textContent = p.price || '';
        info.appendChild(nm); info.appendChild(pr);
        if (p.was) { var w = document.createElement('span'); w.className = 'life-prod__was'; w.textContent = p.was; info.appendChild(w); }
        a.appendChild(imgWrap); a.appendChild(info);
        box.appendChild(a);
      });
    });
  }
  var lifeImages = [];
  var lifeIndex = 0;
  function lifeZoomShow(i) {
    var m = lifeModal; if (!m || !lifeImages.length) return;
    lifeIndex = (i + lifeImages.length) % lifeImages.length;
    m.querySelector('.life-zoom__img').src = lifeImages[lifeIndex];
    m.querySelector('.life-zoom').hidden = false;
    var multi = lifeImages.length > 1;
    Array.prototype.forEach.call(m.querySelectorAll('.life-zoom__nav'), function (b) { b.hidden = !multi; });
  }
  function lifeClose() {
    if (!lifeModal) return;
    lifeModal.hidden = true;
    lifeModal.querySelector('.life-zoom').hidden = true;
    lifeModal.querySelector('.life-sheet').hidden = true;
    lifeModal.classList.remove('sheet-open');
    document.documentElement.classList.remove('life-open');
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var openBtn = t.closest('[data-life-open]');
    if (openBtn) {
      var data;
      try { data = JSON.parse(openBtn.getAttribute('data-life-open')); } catch (err) { return; }
      var m = lifeBuild();
      lifeImages = data.images || [];
      m.querySelector('.life-modal__title').textContent = data.title || '';
      var prods = Array.isArray(data.products) ? data.products : [];
      var ptitle = LIFE_EN() ? 'Products in this set' : 'Sản phẩm trong bộ hình';
      m.querySelector('.life-modal__side-title').textContent = ptitle;
      m.querySelector('.life-sheet__title').textContent = ptitle;
      var pbtn = m.querySelector('.life-modal__prodbtn');
      pbtn.textContent = (LIFE_EN() ? 'View products' : 'Xem sản phẩm') + ' (' + prods.length + ')';
      pbtn.hidden = !prods.length;
      m.querySelector('.life-modal__side').hidden = !prods.length;
      m.querySelector('.life-sheet').hidden = true;
      m.classList.remove('sheet-open');
      m.classList.toggle('has-products', prods.length > 0);
      lifeFillProducts(m, prods);
      var descEl = m.querySelector('.life-modal__desc');
      descEl.textContent = data.desc || '';
      descEl.hidden = !data.desc;
      // credit: @handles become Instagram links
      var credEl = m.querySelector('.life-modal__credit');
      credEl.innerHTML = '';
      (data.credit || '').split(/(@[A-Za-z0-9._]+)/g).forEach(function (part) {
        if (!part) return;
        if (part.charAt(0) === '@' && part.length > 1) {
          var a = document.createElement('a');
          a.href = 'https://www.instagram.com/' + part.slice(1).replace(/\.+$/, '') + '/';
          a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = part;
          credEl.appendChild(a);
        } else {
          credEl.appendChild(document.createTextNode(part));
        }
      });
      credEl.hidden = !data.credit;
      var grid = m.querySelector('.life-modal__grid');
      grid.innerHTML = '';
      lifeImages.forEach(function (src, i) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'life-modal__item'; b.setAttribute('data-life-img', String(i));
        var im = document.createElement('img'); im.src = src; im.alt = data.title || ''; im.loading = 'lazy';
        b.appendChild(im); grid.appendChild(b);
      });
      m.querySelector('.life-modal__scroll').scrollTop = 0;
      m.hidden = false;
      document.documentElement.classList.add('life-open');
      return;
    }
    if (!lifeModal || lifeModal.hidden) {
      var sc = t.closest('[data-life-scroll]');
      if (sc) {
        var row = document.querySelector('[data-life-row]');
        if (row) row.scrollBy({ left: Number(sc.getAttribute('data-life-scroll')) * row.clientWidth * 0.8, behavior: 'smooth' });
      }
      return;
    }
    if (t.closest('[data-zoom-close]')) { lifeModal.querySelector('.life-zoom').hidden = true; return; }
    var step = t.closest('[data-zoom-step]');
    if (step) { lifeZoomShow(lifeIndex + Number(step.getAttribute('data-zoom-step'))); return; }
    var img = t.closest('[data-life-img]');
    if (img) { lifeZoomShow(Number(img.getAttribute('data-life-img'))); return; }
    if (t.closest('.life-zoom__img')) { lifeZoomShow(lifeIndex + 1); return; }
    if (t.closest('[data-sheet-open]')) { lifeModal.querySelector('.life-sheet').hidden = false; lifeModal.classList.add('sheet-open'); return; }
    if (t.closest('[data-sheet-close]')) { lifeModal.querySelector('.life-sheet').hidden = true; lifeModal.classList.remove('sheet-open'); return; }
    if (t.closest('.life-prod') || t.closest('[data-life-close]')) lifeClose();
  });
  document.addEventListener('keydown', function (e) {
    if (!lifeModal || lifeModal.hidden) return;
    var z = lifeModal.querySelector('.life-zoom');
    if (e.key === 'Escape') {
      var sh = lifeModal.querySelector('.life-sheet');
      if (!z.hidden) z.hidden = true; else if (!sh.hidden) { sh.hidden = true; lifeModal.classList.remove('sheet-open'); } else lifeClose();
    }
    else if (!z.hidden && e.key === 'ArrowRight') lifeZoomShow(lifeIndex + 1);
    else if (!z.hidden && e.key === 'ArrowLeft') lifeZoomShow(lifeIndex - 1);
  });
  // page changes (Barba) close the pop up
  window.addEventListener('popstate', lifeClose);

  // Lookbook page: tap a picture to zoom it (same viewer look as Lifestyle), arrows / swipe / keys to browse
  var lbOverlay = null;
  var lbItems = [];
  var lbIndex = 0;
  function lbBuild() {
    if (lbOverlay) return lbOverlay;
    var o = document.createElement('div');
    o.className = 'lb-zoom';
    o.hidden = true;
    o.setAttribute('data-lenis-prevent', '');
    o.innerHTML =
      '<div class="life-zoom">' +
        '<button type="button" class="life-zoom__btn life-zoom__close" data-lbz-close aria-label="Close">&times;</button>' +
        '<button type="button" class="life-zoom__btn life-zoom__back" data-lbz-close aria-label="Back">&lsaquo;</button>' +
        '<button type="button" class="life-zoom__btn life-zoom__nav life-zoom__nav--prev" data-lbz-step="-1" aria-label="Prev">&lsaquo;</button>' +
        '<button type="button" class="life-zoom__btn life-zoom__nav life-zoom__nav--next" data-lbz-step="1" aria-label="Next">&rsaquo;</button>' +
        '<img class="life-zoom__img" alt="" draggable="false" />' +
        '<div class="lb-zoom__bar"><span class="lb-zoom__cap"></span><a class="lb-zoom__link" hidden></a></div>' +
      '</div>';
    o.addEventListener('wheel', function (e) { e.preventDefault(); }, { passive: false });
    o.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
    var sx = null;
    o.addEventListener('touchstart', function (e) { sx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    o.addEventListener('touchend', function (e) {
      if (sx === null || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 50) lbShow(lbIndex + (dx < 0 ? 1 : -1));
    }, { passive: true });
    document.body.appendChild(o);
    lbOverlay = o;
    return o;
  }
  function lbShow(i) {
    if (!lbOverlay || !lbItems.length) return;
    lbIndex = (i + lbItems.length) % lbItems.length;
    var it = lbItems[lbIndex];
    var o = lbOverlay;
    o.querySelector('.life-zoom__img').src = it.url;
    o.querySelector('.life-zoom__img').alt = it.caption || '';
    o.querySelector('.lb-zoom__cap').textContent = it.caption || '';
    var link = o.querySelector('.lb-zoom__link');
    if (it.href) { link.href = it.href; link.textContent = LIFE_EN() ? 'View product' : 'Xem sản phẩm'; link.hidden = false; } else { link.hidden = true; }
    var multi = lbItems.length > 1;
    Array.prototype.forEach.call(o.querySelectorAll('.life-zoom__nav'), function (b) { b.hidden = !multi; });
    // warm up the neighbours so browsing feels instant
    [lbIndex + 1, lbIndex - 1].forEach(function (n) { var x = lbItems[(n + lbItems.length) % lbItems.length]; if (x) { var pre = new Image(); pre.src = x.url; } });
  }
  function lbOpen(i) {
    var o = lbBuild();
    o.hidden = false;
    document.documentElement.classList.add('life-open');
    lbShow(i);
  }
  function lbClose() {
    if (!lbOverlay || lbOverlay.hidden) return;
    lbOverlay.hidden = true;
    document.documentElement.classList.remove('life-open');
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var opener = t.closest('[data-lb-open]');
    if (opener) {
      var gal = opener.closest('[data-lb-items]');
      try { lbItems = JSON.parse(gal.getAttribute('data-lb-items')) || []; } catch (err) { return; }
      lbOpen(Number(opener.getAttribute('data-lb-open')) || 0);
      return;
    }
    if (!lbOverlay || lbOverlay.hidden) return;
    if (t.closest('[data-lbz-close]')) { lbClose(); return; }
    var st = t.closest('[data-lbz-step]');
    if (st) { lbShow(lbIndex + Number(st.getAttribute('data-lbz-step'))); return; }
    if (t.closest('.lb-zoom__link')) { lbClose(); return; }
    if (t.closest('.life-zoom__img')) { lbShow(lbIndex + 1); return; }
    if (!t.closest('.lb-zoom__bar')) lbClose(); // empty dark area closes
  });
  document.addEventListener('keydown', function (e) {
    var op = e.target && e.target.closest ? e.target.closest('[data-lb-open]') : null;
    if (op && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); op.click(); return; }
    if (!lbOverlay || lbOverlay.hidden) return;
    if (e.key === 'Escape') lbClose();
    else if (e.key === 'ArrowRight') lbShow(lbIndex + 1);
    else if (e.key === 'ArrowLeft') lbShow(lbIndex - 1);
  });
  window.addEventListener('popstate', lbClose);

  // header dropdown "Hình ảnh" (desktop) and its accordion (mobile menu)
  function closeNavDd() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-nav-dd].is-open'), function (d) {
      d.classList.remove('is-open');
      var b = d.querySelector('[data-nav-dd-btn]'); if (b) b.setAttribute('aria-expanded', 'false');
    });
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var btn = t.closest('[data-nav-dd-btn]');
    if (btn) {
      var dd = btn.closest('[data-nav-dd]');
      var open = !dd.classList.contains('is-open');
      closeNavDd();
      dd.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }
    var mbtn = t.closest('[data-mnav-dd-btn]');
    if (mbtn) {
      var md = mbtn.closest('[data-mnav-dd]');
      var mo = md.classList.toggle('is-open');
      mbtn.setAttribute('aria-expanded', mo ? 'true' : 'false');
      return;
    }
    if (!t.closest('[data-nav-dd]') || t.closest('[data-nav-dd-menu] a')) closeNavDd();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNavDd(); });

  // home / shop: "Xem thêm" reveals the next batch of products (phones: 6 per batch, desktop: 9)
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-home-more]');
    if (!btn) return;
    var mobile = window.matchMedia('(max-width: 768px)').matches;
    var step = mobile ? 6 : (parseInt(btn.getAttribute('data-step'), 10) || 9);
    function unfold(card) {
      if (!card) return;
      card.removeAttribute('data-reveal');
      card.style.opacity = '';
      card.style.transform = '';
      card.style.visibility = '';
      card.classList.add('is-fresh');
    }
    function pending() {
      var list = [];
      if (mobile) list = list.concat(Array.prototype.slice.call(document.querySelectorAll('.product-grid__mx:not(.is-open)')));
      return list.concat(Array.prototype.slice.call(document.querySelectorAll('[data-home-extra][hidden]')));
    }
    var items = pending();
    items.slice(0, step).forEach(function (box) {
      var card = box.querySelector('.product-card');
      if (box.classList.contains('product-grid__mx')) { box.classList.add('is-open'); unfold(card); return; }
      if (!card) { box.remove(); return; }
      unfold(card);
      // the card becomes a direct child of the grid, exactly like the first ones
      box.parentNode.replaceChild(card, box);
    });
    if (items.length <= step) {
      var wrap = btn.closest('.home-more-wrap');
      if (wrap) wrap.hidden = true;
    }
  });

  document.addEventListener('click', function (e) {
    const toggle = e.target.closest('[data-menu-toggle]');
    if (toggle) {
      const nav = document.querySelector('[data-mobile-nav]');
      const isOpen = toggle.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      if (nav) nav.classList.toggle('is-open', isOpen);
      return;
    }
    if (e.target.closest('[data-mobile-nav] a')) {
      const openToggle = document.querySelector('[data-menu-toggle].is-open');
      const nav = document.querySelector('[data-mobile-nav]');
      if (openToggle) openToggle.classList.remove('is-open');
      if (openToggle) openToggle.setAttribute('aria-expanded', 'false');
      if (nav) nav.classList.remove('is-open');
    }
  });


  // Header always stays visible; only add a denser background once the page
  // has scrolled so content passing underneath never shows through the text.
  (function () {
    var ticking = false;
    function update() {
      ticking = false;
      var header = document.querySelector('.site-header');
      if (!header) return;
      header.classList.remove('is-hidden');
      header.classList.toggle('is-stuck', (window.pageYOffset || 0) > 10);
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();
  })();

  // Stores page: city filter, photo slider, "view map" swaps the photos for Google Maps
  (function () {
    function updateDots(track) {
      var slider = track.closest('[data-store-slider]');
      if (!slider) return;
      var dots = slider.querySelectorAll('[data-slider-dots] span');
      var idx = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      dots.forEach(function (d, i) { d.classList.toggle('is-on', i === idx); });
    }
    document.addEventListener('scroll', function (e) {
      if (e.target && e.target.matches && e.target.matches('[data-slider-track]')) updateDots(e.target);
    }, true);
    document.addEventListener('click', function (e) {
      var nav = e.target.closest('[data-slider-prev],[data-slider-next]');
      if (nav) {
        var track = nav.closest('[data-store-slider]').querySelector('[data-slider-track]');
        var dir = nav.hasAttribute('data-slider-next') ? 1 : -1;
        var max = track.scrollWidth - track.clientWidth;
        var next = track.scrollLeft + dir * track.clientWidth;
        if (next > max + 2) next = 0; else if (next < -2) next = max;
        track.scrollTo({ left: next, behavior: 'smooth' });
        return;
      }
      var chip = e.target.closest('[data-store-city]');
      if (chip) {
        var city = chip.getAttribute('data-store-city');
        document.querySelectorAll('[data-store-city]').forEach(function (c) { c.classList.toggle('is-active', c === chip); });
        document.querySelectorAll('[data-store-card]').forEach(function (card) {
          card.hidden = !!city && card.getAttribute('data-city') !== city;
        });
        return;
      }
      var tog = e.target.closest('[data-store-map-toggle]');
      if (tog) {
        var card = tog.closest('[data-store-card]');
        var on = card.classList.toggle('is-map');
        var frame = card.querySelector('[data-map-frame]');
        if (on && frame && !frame.getAttribute('src')) frame.setAttribute('src', frame.getAttribute('data-src'));
        tog.textContent = on ? tog.getAttribute('data-label-photos') : tog.getAttribute('data-label-map');
      }
    });
  })();

  // Cart quantity stepper (+ / -) and remove: updated in place (no page reload, no extra history entries)
  (function () {
    var busy = false;

    function refreshCart() {
      return fetch(location.pathname, { credentials: 'same-origin', headers: { Accept: 'text/html' } })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          var doc = new DOMParser().parseFromString(html, 'text/html');
          var fresh = doc.querySelector('.page-shell .container');
          var cur = document.querySelector('.page-shell .container');
          if (fresh && cur) cur.innerHTML = fresh.innerHTML;
          var newCount = doc.querySelector('[data-cart-count]');
          document.querySelectorAll('[data-cart-count]').forEach(function (el) {
            if (!newCount) return;
            el.textContent = newCount.textContent;
            el.hidden = newCount.hidden;
          });
        });
    }

    function send(form, quantity) {
      if (busy) return;
      busy = true;
      var body = new URLSearchParams(new FormData(form));
      if (quantity != null) body.set('quantity', String(quantity));
      form.classList.add('is-busy');
      fetch(form.getAttribute('action'), {
        method: 'POST',
        body: body,
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
      })
        .then(function (r) { if (!r.ok) throw new Error('http'); return refreshCart(); })
        .catch(function () { form.submit(); })
        .then(function () { busy = false; form.classList.remove('is-busy'); });
    }

    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-qty-step]');
      if (!btn) return;
      e.preventDefault();
      var form = btn.closest('[data-qty-form]');
      if (!form || btn.disabled || busy) return;
      var input = form.querySelector('input[name="quantity"]');
      var next = (parseInt(input.value, 10) || 1) + parseInt(btn.getAttribute('data-qty-step'), 10);
      if (next < 1 || next > 3) return;
      send(form, next);
    });

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form.matches || !form.matches('.cart-table form')) return;
      if (!/\/cart\/remove$/.test(form.getAttribute('action') || '')) return;
      e.preventDefault();
      send(form, null);
    });
  })();

  // Announcement bar: rotate the promo lines
  (function () {
    setInterval(function () {
      var bar = document.querySelector('[data-promo-bar]');
      if (!bar) return;
      var items = bar.querySelectorAll('.promo-bar__item');
      if (items.length < 2) return;
      var at = 0;
      items.forEach(function (el, i) { if (el.classList.contains('is-on')) at = i; el.classList.remove('is-on'); });
      items[(at + 1) % items.length].classList.add('is-on');
    }, 4000);
  })();

  // Checkout: live totals when the delivery area or discount code changes
  (function () {
    var timer = null;
    function refresh() {
      var box = document.querySelector('[data-checkout-totals]');
      if (!box) return;
      var zone = document.querySelector('[data-checkout-zone]');
      var code = document.querySelector('[data-checkout-code]');
      var url = box.getAttribute('data-quote-url') + '?zone=' + encodeURIComponent(zone ? zone.value : '') +
        '&code=' + encodeURIComponent(code ? code.value : '') +
        '&method=' + encodeURIComponent((document.querySelector('input[name="paymentMethod"]:checked') || {}).value || 'vietqr');
      fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (d) { if (d && d.ok) box.innerHTML = d.html; })
        .catch(function () {});
    }
    document.addEventListener('change', function (e) {
      if (e.target.closest && e.target.closest('[data-checkout-zone]')) refresh();
    });
    window.addEventListener('faw:payment-change', refresh);
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-checkout-apply]')) refresh();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-checkout-code]')) {
        e.preventDefault();
        refresh();
      }
    });
  })();

  // Payment method radio → toggle visible instructions on checkout
  document.addEventListener('change', function (e) {
    if (e.target.name === 'paymentMethod') {
      document.querySelectorAll('.payment-option').forEach((el) => el.classList.remove('is-selected'));
      e.target.closest('.payment-option').classList.add('is-selected');
      window.dispatchEvent(new CustomEvent('faw:payment-change'));
    }
  });

  // Checkout: tell the customer exactly which field is missing or wrong (no silent blocked button)
  function checkoutFieldOk(el) {
    var v = String(el.value || '').trim();
    var kind = el.getAttribute('data-validate');
    if (kind === 'phone') return /^(0\d{9}|\+84\d{9})$/.test(v.replace(/[\s.-]/g, ''));
    if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    return v !== '';
  }
  function checkoutSetError(el, bad) {
    var field = el.closest('.form-field');
    if (!field) return;
    field.classList.toggle('form-field--error', bad);
    var p = field.querySelector('.field-error');
    if (bad) {
      if (!p) {
        p = document.createElement('p');
        p.className = 'field-error';
        var hint = field.querySelector('.field-hint');
        if (hint) field.insertBefore(p, hint); else field.appendChild(p);
      }
      p.textContent = el.getAttribute('data-msg') || '';
    } else if (p) {
      p.remove();
    }
  }
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.matches || !form.matches('[data-checkout-form]')) return;
    var first = null;
    form.querySelectorAll('[data-validate]').forEach(function (el) {
      if (el.tagName === 'INPUT' && el.name === 'phone') el.value = el.value.replace(/[\s.-]/g, '');
      var bad = !checkoutFieldOk(el);
      checkoutSetError(el, bad);
      if (bad && !first) first = el;
    });
    if (first) {
      e.preventDefault();
      first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      try { first.focus({ preventScroll: true }); } catch (err) { first.focus(); }
    }
  });
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (el.matches && el.matches('[data-checkout-form] [data-validate]') && checkoutFieldOk(el)) checkoutSetError(el, false);
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.matches && el.matches('[data-checkout-form] select[data-validate]') && checkoutFieldOk(el)) checkoutSetError(el, false);
  });
  // server said something is wrong: bring the message into view
  function checkoutScrollToError() {
    var box = document.querySelector('[data-first-error]');
    if (box) box.scrollIntoView({ block: 'center' });
  }
  if (document.readyState !== 'loading') setTimeout(checkoutScrollToError, 50);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(checkoutScrollToError, 50); });

  // Policy page: switch between return / shipping policy without reloading
  document.addEventListener('click', function (e) {
    var tab = e.target.closest && e.target.closest('[data-policy-tab]');
    if (!tab) return;
    var root = tab.closest('[data-policy-tabs]');
    if (!root) return;
    var key = tab.getAttribute('data-policy-tab');
    root.querySelectorAll('[data-policy-tab]').forEach(function (b) {
      var on = b === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-policy-panel]').forEach(function (p) {
      var on = p.getAttribute('data-policy-panel') === key;
      p.classList.toggle('is-active', on);
      p.hidden = !on;
    });
    try { history.replaceState(null, '', location.pathname + '?tab=' + key); } catch (err) {}
  });

  window.FAWApp.rebind = function rebind() {
    // Event delegation on document means no per-page rebinding is needed;
    // reserved for any future imperative re-init after Barba page swaps.
  };
})();

// Support form: money field shows thousand dots (450.000) while typing
document.addEventListener('input', function (e) {
  var el = e.target;
  if (!el.matches || !el.matches('input[data-money]')) return;
  var digits = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  var formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (formatted === el.value) return;
  // keep the caret after the same number of digits
  var pos = el.selectionStart || 0;
  var before = el.value.slice(0, pos).replace(/\D/g, '').length;
  el.value = formatted;
  var i = 0, seen = 0;
  while (i < formatted.length && seen < before) { if (/\d/.test(formatted[i])) seen++; i++; }
  try { el.setSelectionRange(i, i); } catch (err) {}
});

// Support form: preview the chosen photos; picking again adds to the list, × removes one
(function () {
  var store = new WeakMap();
  function canEdit() { try { return typeof DataTransfer !== 'undefined' && !!new DataTransfer().items; } catch (e) { return false; } }
  function render(input) {
    var box = input.parentNode.querySelector('[data-proof-thumbs]');
    if (!box) return;
    var files = store.get(input) || Array.prototype.slice.call(input.files || []);
    box.innerHTML = '';
    box.hidden = !files.length;
    files.forEach(function (f, idx) {
      var cell = document.createElement('div');
      cell.className = 'proof-thumb';
      var img = document.createElement('img');
      img.alt = f.name;
      var url = URL.createObjectURL(f);
      img.onload = function () { URL.revokeObjectURL(url); };
      img.src = url;
      cell.appendChild(img);
      if (canEdit()) {
        var x = document.createElement('button');
        x.type = 'button';
        x.className = 'proof-thumb__x';
        x.setAttribute('aria-label', 'Remove');
        x.innerHTML = '&times;';
        x.addEventListener('click', function () {
          var list = (store.get(input) || []).slice();
          list.splice(idx, 1);
          setFiles(input, list);
        });
        cell.appendChild(x);
      }
      box.appendChild(cell);
    });
  }
  function setFiles(input, list) {
    store.set(input, list);
    if (canEdit()) {
      var dt = new DataTransfer();
      list.forEach(function (f) { dt.items.add(f); });
      input.files = dt.files;
    }
    render(input);
  }
  document.addEventListener('change', function (e) {
    var input = e.target;
    if (!input.matches || !input.matches('input[data-proof-input]')) return;
    var picked = Array.prototype.slice.call(input.files || []).filter(function (f) { return /^image\//.test(f.type) || !f.type; });
    if (!canEdit()) { store.set(input, picked); render(input); return; }
    var max = parseInt(input.getAttribute('data-max'), 10) || 10;
    var list = (store.get(input) || []).slice();
    picked.forEach(function (f) {
      if (list.length >= max) return;
      if (!list.some(function (g) { return g.name === f.name && g.size === f.size && g.lastModified === f.lastModified; })) list.push(f);
    });
    setFiles(input, list);
  });
})();
