/* ============================================================
   RAWX — BRACELETS HOMEPAGE
   Interaction layer. GSAP for the orchestrated load-in; plain CSS
   transitions (transform/opacity only) handle hover states so the
   grid stays smooth on scroll without fighting GSAP for the same
   properties.
   ============================================================ */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- Page-load sequence ---------------- */
  function boot() {
    document.body.classList.add('is-ready');

    if (reduceMotion || typeof gsap === 'undefined') return;

    // Stagger the category grid in as it first becomes visible, rather
    // than all at once on load — the grid is below the fold on most
    // screens, so this is driven by the same IntersectionObserver used
    // for the rest of the scroll-reveal below.
  }

  /* ---------------- Scroll reveal ---------------- */
  function initScrollReveal() {
    var targets = document.querySelectorAll(
      '.cat-card, .vault-card, .section-head, .editorial-panel, .editorial-copy, .filmstrip'
    );
    targets.forEach(function (el) { el.classList.add('reveal'); });

    if (typeof IntersectionObserver === 'undefined') {
      targets.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }

    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry, i) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          // Small stagger for siblings that enter together (grid cards)
          var delay = reduceMotion ? 0 : (i % 6) * 60;
          setTimeout(function () { el.classList.add('is-visible'); }, delay);
          io.unobserve(el);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );

    targets.forEach(function (el) { io.observe(el); });
  }

  /* ---------------- Category card hover — subtle tilt ----------------
     A light transform-only tilt driven by pointer position, layered on
     top of the CSS crossfade already defined in style.css. GSAP handles
     it so the motion has real easing/inertia instead of a linear CSS
     transition, without ever touching layout-triggering properties. */
  function initCardTilt() {
    if (reduceMotion || typeof gsap === 'undefined') return;
    var cards = document.querySelectorAll('.cat-card');

    cards.forEach(function (card) {
      var media = card.querySelector('.cat-card-media');
      var maxTilt = 4; // degrees — kept subtle, this is hardware product photography, not a game HUD

      card.addEventListener('mousemove', function (e) {
        var rect = card.getBoundingClientRect();
        var px = (e.clientX - rect.left) / rect.width - 0.5;
        var py = (e.clientY - rect.top) / rect.height - 0.5;
        gsap.to(media, {
          rotateX: py * -maxTilt,
          rotateY: px * maxTilt,
          transformPerspective: 800,
          duration: 0.5,
          ease: 'power2.out',
          overwrite: true
        });
      });

      card.addEventListener('mouseleave', function () {
        gsap.to(media, { rotateX: 0, rotateY: 0, duration: 0.6, ease: 'power3.out', overwrite: true });
      });
    });
  }

  /* ---------------- Filmstrip — click-to-expand on touch ----------------
     The CSS :hover expand works for pointer devices. On touch, there's
     no hover, so tapping a frame toggles an "expanded" class instead. */
  function initFilmstripTouch() {
    var strip = document.querySelector('.filmstrip');
    if (!strip) return;
    var frames = strip.querySelectorAll('.film-frame');
    var isTouch = window.matchMedia('(hover: none)').matches;
    if (!isTouch) return;

    frames.forEach(function (frame) {
      frame.addEventListener('click', function () {
        frames.forEach(function (f) { if (f !== frame) f.classList.remove('film-frame--expanded'); });
        frame.classList.toggle('film-frame--expanded');
      });
    });
  }

  /* ---------------- Automation hook: card interaction events ----------------
     Every category card and film frame already carries data-product-id /
     data-category / data-material. Dispatch a plain CustomEvent on
     click so an external listener (e.g. a Make.com-triggered analytics
     snippet) can pick up interactions without touching this file. */
  function initAutomationHooks() {
    document.querySelectorAll('[data-product-id]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        // Don't double-fire when the click actually landed on a quick-add
        // button — that has its own event and its own product-interaction
        // payload (with quantity/price), so let addToCart own it.
        if (e.target.closest('[data-action="add-to-cart"]')) return;
        document.dispatchEvent(new CustomEvent('rawx:product-interaction', {
          detail: {
            productId: el.getAttribute('data-product-id'),
            category: el.getAttribute('data-category'),
            material: el.getAttribute('data-material')
          }
        }));
      });
    });
  }

  /* ---------------- Toast ----------------
     Single shared confirmation strip, used by both the cart and the
     waitlist form so there's one visual language for "that worked". */
  var toastTimer = null;
  function showToast(message) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-visible'); }, 2600);
  }

  /* ---------------- Cart ----------------
     State lives in localStorage under 'rawx:cart' so it survives a
     refresh once this is live on a real domain. Falls back to an
     in-memory array if storage is unavailable (private browsing,
     sandboxed preview, storage quota, etc.) so the UI never breaks.
     Every mutation dispatches rawx:cart-updated for external listeners
     (analytics, a Make.com trigger, eventually a real Shopify cart). */
  var CART_KEY = 'rawx:cart';
  var memoryCart = [];
  var storageOK = true;

  function readCart() {
    if (!storageOK) return memoryCart;
    try {
      var raw = window.localStorage.getItem(CART_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (err) {
      storageOK = false;
      return memoryCart;
    }
  }

  function writeCart(items) {
    if (storageOK) {
      try {
        window.localStorage.setItem(CART_KEY, JSON.stringify(items));
      } catch (err) {
        storageOK = false;
        memoryCart = items;
      }
    } else {
      memoryCart = items;
    }
    renderCart(items);
    document.dispatchEvent(new CustomEvent('rawx:cart-updated', { detail: { items: items } }));
  }

  function addToCart(item) {
    var items = readCart();
    var existing = items.find(function (i) { return i.productId === item.productId; });
    if (existing) {
      existing.qty += 1;
    } else {
      items.push({ productId: item.productId, name: item.name, price: item.price, qty: 1 });
    }
    writeCart(items);
    showToast(item.name + ' added to cart');
    openCart();
  }

  function removeFromCart(productId) {
    var items = readCart().filter(function (i) { return i.productId !== productId; });
    writeCart(items);
  }

  function renderCart(items) {
    items = items || readCart();
    var list = document.getElementById('cartItems');
    var empty = document.getElementById('cartEmpty');
    var countEl = document.getElementById('cartCount');
    var subtotalEl = document.getElementById('cartSubtotal');
    if (!list || !countEl || !subtotalEl) return;

    var totalQty = items.reduce(function (sum, i) { return sum + i.qty; }, 0);
    var subtotal = items.reduce(function (sum, i) { return sum + i.qty * i.price; }, 0);
    countEl.textContent = totalQty;
    subtotalEl.textContent = '$' + subtotal;

    list.querySelectorAll('.cart-line').forEach(function (el) { el.remove(); });

    if (items.length === 0) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;

    items.forEach(function (item) {
      var line = document.createElement('div');
      line.className = 'cart-line';
      line.innerHTML =
        '<div>' +
          '<div class="cart-line-name">' + item.name + '</div>' +
          '<div class="cart-line-meta">Qty ' + item.qty + '</div>' +
          '<button type="button" class="cart-line-remove" data-remove="' + item.productId + '">Remove</button>' +
        '</div>' +
        '<div class="cart-line-price">$' + (item.qty * item.price) + '</div>';
      list.appendChild(line);
    });

    list.querySelectorAll('[data-remove]').forEach(function (btn) {
      btn.addEventListener('click', function () { removeFromCart(btn.getAttribute('data-remove')); });
    });
  }

  function openCart() {
    var drawer = document.getElementById('cartDrawer');
    var overlay = document.getElementById('cartOverlay');
    if (!drawer || !overlay) return;
    drawer.hidden = false;
    overlay.hidden = false;
    requestAnimationFrame(function () {
      drawer.classList.add('is-open');
      overlay.classList.add('is-open');
    });
  }

  function closeCart() {
    var drawer = document.getElementById('cartDrawer');
    var overlay = document.getElementById('cartOverlay');
    if (!drawer || !overlay) return;
    drawer.classList.remove('is-open');
    overlay.classList.remove('is-open');
    setTimeout(function () { drawer.hidden = true; overlay.hidden = true; }, 400);
  }

  function initCart() {
    renderCart();

    document.querySelectorAll('[data-action="add-to-cart"]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var card = btn.closest('[data-product-id]');
        if (!card) return;
        addToCart({
          productId: card.getAttribute('data-product-id'),
          name: card.getAttribute('data-name') || card.getAttribute('data-category') || 'RAWX item',
          price: parseFloat(card.getAttribute('data-price')) || 0
        });
      });
    });

    var trigger = document.getElementById('cartTrigger');
    var close = document.getElementById('cartClose');
    var overlay = document.getElementById('cartOverlay');
    if (trigger) trigger.addEventListener('click', openCart);
    if (close) close.addEventListener('click', closeCart);
    if (overlay) overlay.addEventListener('click', closeCart);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeCart();
    });
  }

  /* ---------------- Catalog filter pills ----------------
     Pure client-side filter over data-material, already present on
     every .cat-card. Degrades safely: if JS never runs, every card
     stays visible (no filter markup hides anything by default). */
  function initFilters() {
    var pills = document.querySelectorAll('.filter-pill');
    var cards = document.querySelectorAll('.cat-card');
    var emptyMsg = document.getElementById('filterEmpty');
    if (!pills.length || !cards.length) return;

    pills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        pills.forEach(function (p) { p.classList.remove('is-active'); });
        pill.classList.add('is-active');
        var filter = pill.getAttribute('data-filter');
        var visibleCount = 0;

        cards.forEach(function (card) {
          var match = filter === 'all' || card.getAttribute('data-material') === filter;
          card.classList.toggle('is-filtered-out', !match);
          if (match) visibleCount += 1;
        });

        if (emptyMsg) emptyMsg.hidden = visibleCount > 0;
      });
    });
  }

  /* ---------------- Waitlist form ----------------
     No backend in this static build. Validates the email, shows a
     confirmation, and dispatches rawx:waitlist-signup — the intended
     hook point for a Make.com scenario (Google Sheets / ESP add). */
  function initWaitlist() {
    var form = document.getElementById('waitlistForm');
    if (!form) return;
    var note = document.getElementById('waitlistNote');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = document.getElementById('waitlistEmail');
      var email = input ? input.value.trim() : '';
      if (!email) return;

      document.dispatchEvent(new CustomEvent('rawx:waitlist-signup', { detail: { email: email } }));
      if (note) note.textContent = "You're on the list — first access when the Edge Collection drops.";
      showToast("You're on the list");
      form.reset();
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    boot();
    initScrollReveal();
    initCardTilt();
    initFilmstripTouch();
    initAutomationHooks();
    initCart();
    initFilters();
    initWaitlist();
  });
})();
