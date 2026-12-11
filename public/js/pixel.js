// Meta Pixel events: PageView, ViewContent, AddToCart, InitiateCheckout, Purchase.
// The Pixel itself (window.fbq + init) is created in views/partials/head.ejs.
(function () {
  if (/^\/(en\/)?admin(\/|$)/.test(location.pathname)) return;

  function track(name, data, eventId) {
    if (!window.fbq) return;
    try {
      if (eventId) window.fbq('track', name, data || {}, { eventID: eventId });
      else window.fbq('track', name, data || {});
    } catch (e) {}
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }

  var lastView = { key: '', at: 0 };
  function pageView() {
    var key = location.pathname + location.search;
    var now = Date.now();
    if (key === lastView.key && now - lastView.at < 800) return;
    lastView = { key: key, at: now };
    track('PageView');
  }

  function scan(root) {
    root = root || document;
    var pdp = root.querySelector('[data-pdp][data-pixel-id]');
    if (pdp) {
      track('ViewContent', {
        content_type: 'product', content_ids: [pdp.getAttribute('data-pixel-id')],
        content_name: pdp.getAttribute('data-pixel-name') || '', value: num(pdp.getAttribute('data-pixel-price')), currency: 'VND'
      });
    }
    var co = root.querySelector('[data-checkout-form][data-pixel-value]');
    if (co) {
      track('InitiateCheckout', { value: num(co.getAttribute('data-pixel-value')), currency: 'VND', num_items: parseInt(co.getAttribute('data-pixel-items'), 10) || 1 });
    }
    var pu = root.querySelector('[data-pixel-purchase]');
    if (pu) {
      var code = pu.getAttribute('data-pixel-purchase');
      var key = 'faw_px_purchase_' + code, done = false;
      try { done = !!localStorage.getItem(key); } catch (e) {}
      if (!done) {
        try { localStorage.setItem(key, '1'); } catch (e) {}
        track('Purchase', { value: num(pu.getAttribute('data-pixel-value')), currency: 'VND', num_items: parseInt(pu.getAttribute('data-pixel-items'), 10) || 1 }, code);
      }
    }
  }

  document.addEventListener('faw:addtocart', function (e) {
    var root = e.detail && e.detail.root;
    if (!root || !root.getAttribute) return;
    track('AddToCart', {
      content_type: 'product', content_ids: [root.getAttribute('data-pixel-id')],
      content_name: root.getAttribute('data-pixel-name') || '', value: num(root.getAttribute('data-pixel-price')), currency: 'VND'
    });
  });

  function start() {
    pageView();
    scan(document);
    if (window.barba && window.barba.hooks) {
      window.barba.hooks.after(function (data) {
        pageView();
        scan(data && data.next && data.next.container ? data.next.container : document);
      });
    }
  }
  if (document.readyState === 'loading') window.addEventListener('load', start);
  else start();
})();
