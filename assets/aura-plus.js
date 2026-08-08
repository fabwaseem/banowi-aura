/* ==========================================================================
   AURA PLUS — round 3 feature layer
   WhatsApp (float panel, PDP button, cart button, wishlist share),
   wishlist, compare tray, quantity breaks, stock + delivery, countdowns,
   announcement rotator, social proof, newsletter popup, card swatches,
   PDP lightbox, complementary rail, cart note, floating stack.

   Loads after aura.js and reuses window.Aura (toast / openLayer / addToCart).
   No dependencies.
   ========================================================================== */
(() => {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const debounce = (fn, ms) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };
  const toast = (m) => (window.Aura?.toast ? window.Aura.toast(m) : console.log(m));
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* aura.js owns the formatter (it reads precision and separators off the shop's
     money format); this only stands in if the core script failed to load */
  const money = (cents) =>
    window.Aura?.money
      ? window.Aura.money(cents)
      : `${(Number(cents) || 0) / 100}`;

  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
    },
  };

  /* ======================================================================
     1. WhatsApp
     ====================================================================== */

  const waLink = (number, message) =>
    `https://wa.me/${(number || '').replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;

  /* ---- PDP: rebuild the prefilled message on every variant / qty change ---- */
  const initWaOrder = (btn) => {
    if (!btn || btn.dataset.waReady) return;
    btn.dataset.waReady = '1';
    const form = btn.closest('[data-product-form]')?.querySelector('form[data-ajax-cart]') || $('form[data-ajax-cart]');

    const readQty = () => {
      const input = form?.querySelector('[name="quantity"]');
      const n = parseInt(input?.value || '1', 10);
      return Number.isNaN(n) || n < 1 ? 1 : n;
    };

    const currentVariant = () => {
      const holder = btn.closest('[data-product-form]') || document;
      const raw = holder.querySelector('[data-variants-json]');
      const id = Number(form?.querySelector('[name="id"]')?.value || 0);
      if (!raw || !id) return null;
      try { return JSON.parse(raw.textContent).find((v) => v.id === id) || null; } catch { return null; }
    };

    const build = (variant) => {
      let title = btn.dataset.productTitle || document.title;
      let priceLabel = btn.dataset.variantPrice || '';
      let available = true;

      if (variant) {
        available = variant.available !== false;
        if (variant.title && variant.title !== 'Default Title') title += ` — ${variant.title}`;
        priceLabel = money(variant.price);
        btn.dataset.variantPrice = priceLabel;
      }

      btn.hidden = !available;
      if (!available) return;

      const msg = (btn.dataset.waTemplate || 'Order: [title] ([qty]) [url]')
        .replace(/\[title\]/g, title)
        .replace(/\[price\]/g, priceLabel)
        .replace(/\[qty\]/g, readQty())
        .replace(/\[url\]/g, btn.dataset.productUrl || window.location.href);

      btn.href = waLink(btn.dataset.waNumber, msg);
    };

    /* several buy boxes can be live at once (PDP + quick view), so only react
       to the variant event fired by this button's own form */
    document.addEventListener('aura:variant', (e) => {
      if (e.target instanceof Element && !e.target.contains(btn)) return;
      build(e.detail);
    });
    form?.addEventListener('change', () => build(currentVariant()));
    form?.addEventListener('input', debounce(() => build(currentVariant()), 120));

    build(currentVariant());
  };
  $$('[data-wa-order]').forEach(initWaOrder);

  /* ---- cart-wide order button ---- */
  const buildCartMessage = (cart, btn) => {
    const shopName = btn.dataset.shopName || '';
    const lines = cart.items.map((item, i) => {
      const variant = item.variant_title ? ` (${item.variant_title})` : '';
      return `${i + 1}. *${item.product_title}*${variant} × ${item.quantity} — ${money(item.line_price)}`;
    });
    return [
      `Hi ${shopName}! I would like to order this cart:`,
      '',
      ...lines,
      '',
      `Subtotal: ${money(cart.total_price)}`,
      `Items: ${cart.item_count}`,
      `Cart link: ${btn.dataset.cartUrl || window.location.origin + '/cart'}`,
    ].join('\n');
  };

  const refreshWaCart = async () => {
    const buttons = $$('[data-wa-cart]');
    if (!buttons.length) return;
    try {
      const cart = await (await fetch('/cart.js')).json();
      buttons.forEach((btn) => {
        if (!cart.item_count) { btn.hidden = true; return; }
        btn.hidden = false;
        btn.href = waLink(btn.dataset.waNumber, buildCartMessage(cart, btn));
      });
    } catch {}
  };
  document.addEventListener('aura:cart:updated', () => refreshWaCart());
  if ($('[data-wa-cart]')) refreshWaCart();

  /* ---- floating bubble: expand into quick replies ---- */
  const waFloat = $('[data-wa-float]');
  if (waFloat) {
    const panel = $('[data-wa-panel]', waFloat);
    const primary = $('[data-wa-primary]', waFloat);
    if (panel) {
      const setOpen = (open) => {
        waFloat.classList.toggle('is-open', open);
        panel.hidden = !open;
      };
      primary.addEventListener('click', (e) => {
        /* first tap reveals the quick replies; the panel CTA opens WhatsApp */
        if (!waFloat.classList.contains('is-open')) {
          e.preventDefault();
          setOpen(true);
        }
      });
      $$('[data-wa-toggle]', waFloat).forEach((b) => b.addEventListener('click', () => setOpen(false)));
      document.addEventListener('click', (e) => {
        if (!waFloat.contains(e.target)) setOpen(false);
      });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
    }
  }

  /* ======================================================================
     2. Wishlist
     ====================================================================== */

  const WL_KEY = 'aura:wishlist';
  const wlRead = () => store.get(WL_KEY, []);
  const wlWrite = (list) => {
    store.set(WL_KEY, list);
    document.dispatchEvent(new CustomEvent('aura:wishlist', { detail: list }));
  };

  /* every write here is guarded: painting runs from a MutationObserver, and an
     unconditional write would keep re-triggering it forever */
  const paintWishlist = () => {
    const list = wlRead();
    $$('[data-wishlist]').forEach((btn) => {
      const on = list.includes(btn.dataset.wishlist);
      btn.classList.toggle('is-on', on);
      if (btn.getAttribute('aria-pressed') !== String(on)) btn.setAttribute('aria-pressed', String(on));
      const label = $('[data-wishlist-label]', btn);
      const text = on ? 'Saved' : 'Save';
      if (label && label.textContent !== text) label.textContent = text;
    });
    $$('[data-wishlist-count]').forEach((el) => {
      const text = String(list.length);
      if (el.textContent !== text) el.textContent = text;
      el.hidden = list.length === 0;
    });
  };

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wishlist]');
    if (!btn) return;
    e.preventDefault();
    const handle = btn.dataset.wishlist;
    const list = wlRead();
    const idx = list.indexOf(handle);
    if (idx > -1) {
      list.splice(idx, 1);
      toast('Removed from wishlist.');
    } else {
      list.unshift(handle);
      btn.classList.add('is-pop');
      setTimeout(() => btn.classList.remove('is-pop'), 400);
      toast('Saved to your wishlist.');
    }
    wlWrite(list);
    paintWishlist();
    if (wlGrid) renderWishlistPage();
  });
  document.addEventListener('aura:wishlist', paintWishlist);
  paintWishlist();

  /* ---- wishlist page ---- */
  const wlGrid = $('[data-wishlist-grid]');
  const cardMarkup = (p) => {
    const img = p.featured_image ? `${p.featured_image}${p.featured_image.includes('?') ? '&' : '?'}width=600` : '';
    const sale = p.compare_at_price && p.compare_at_price > p.price;
    const single = p.variants && p.variants.length === 1;
    return `
      <article class="pcard" data-wl-card="${p.handle}">
        <div class="pcard__media">
          ${img ? `<img class="main" src="${img}" alt="" loading="lazy">` : ''}
          ${sale ? '<div class="pcard__badges"><span class="badge badge--sale">Sale</span></div>' : ''}
          <button type="button" class="wl-btn wl-btn--floating is-on" data-wishlist="${p.handle}" aria-pressed="true" aria-label="Remove from wishlist">
            <svg class="wl-btn__icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5C7 16.6 3.5 13.3 3.5 9.6 3.5 7 5.5 5 8 5c1.6 0 3.1.8 4 2.1C12.9 5.8 14.4 5 16 5c2.5 0 4.5 2 4.5 4.6 0 3.7-3.5 7-8.5 10.9Z"/></svg>
          </button>
          ${
            p.available
              ? `<button type="button" class="pcard__quick" ${single ? `data-quick-add="${p.variants[0].id}"` : `data-quick-view="${p.url}"`} aria-label="Add ${p.title} to cart"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`
              : ''
          }
        </div>
        <div class="pcard__info">
          <h3 class="pcard__title"><a href="${p.url}">${p.title}</a></h3>
          <div class="pcard__bottom">
            <div class="price${sale ? ' price--sale' : ''}">
              <span class="price__now num">${money(p.price)}</span>
              ${sale ? `<s class="price__was num">${money(p.compare_at_price)}</s>` : ''}
            </div>
          </div>
        </div>
      </article>`;
  };

  const fetchProducts = (handles) =>
    Promise.all(
      handles.map((h) =>
        fetch(`/products/${h}.js`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
      )
    ).then((list) => list.filter(Boolean));

  async function renderWishlistPage() {
    if (!wlGrid) return;
    const empty = $('[data-wishlist-empty]');
    const actions = $('[data-wishlist-actions]');
    const summary = $('[data-wishlist-summary]');
    const handles = wlRead();

    if (!handles.length) {
      wlGrid.innerHTML = '';
      if (empty) empty.hidden = false;
      if (actions) actions.hidden = true;
      return;
    }
    if (empty) empty.hidden = true;
    if (actions) actions.hidden = false;

    const products = await fetchProducts(handles);
    wlGrid.innerHTML = products.map(cardMarkup).join('');
    if (summary) {
      summary.textContent = `${products.length} item${products.length === 1 ? '' : 's'} saved on this device.`;
    }

    const waBtn = $('[data-wishlist-wa]');
    if (waBtn) {
      const lines = products.map((p, i) => `${i + 1}. *${p.title}* — ${money(p.price)}\n${window.location.origin}${p.url}`);
      const msg = [`Hi ${waBtn.dataset.shopName || ''}! These are the items on my wishlist:`, '', ...lines].join('\n');
      waBtn.href = waLink(waBtn.dataset.waNumber, msg);
    }
    paintWishlist();
  }
  if (wlGrid) renderWishlistPage();

  $('[data-wishlist-clear]')?.addEventListener('click', () => {
    wlWrite([]);
    renderWishlistPage();
    paintWishlist();
    toast('Wishlist cleared.');
  });

  /* ======================================================================
     3. Compare
     ====================================================================== */

  const CP_KEY = 'aura:compare';
  const CP_MAX = 4;
  const cpRead = () => store.get(CP_KEY, []);
  const cpWrite = (list) => {
    store.set(CP_KEY, list);
    paintCompare();
  };

  const cpBar = $('[data-compare-bar]');

  async function paintCompare() {
    const list = cpRead();
    $$('[data-compare]').forEach((btn) => {
      const on = list.includes(btn.dataset.compare);
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      const label = $('[data-compare-label]', btn);
      if (label) label.textContent = on ? 'Added' : 'Compare';
    });
    if (!cpBar) return;
    cpBar.hidden = list.length === 0;
    const count = $('[data-compare-count]', cpBar);
    if (count) count.textContent = list.length;
    const slots = $('[data-compare-slots]', cpBar);
    if (!slots) return;
    const products = await fetchProducts(list);
    slots.innerHTML =
      products
        .map(
          (p) => `
          <button type="button" class="cp-slot" data-compare="${p.handle}" title="Remove ${p.title}">
            ${p.featured_image ? `<img src="${p.featured_image}&width=120" alt="" loading="lazy">` : ''}
            <span class="cp-slot__x" aria-hidden="true">×</span>
          </button>`
        )
        .join('') +
      Array.from({ length: Math.max(0, CP_MAX - products.length) })
        .map(() => '<span class="cp-slot cp-slot--empty"></span>')
        .join('');
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-compare]');
    if (!btn) return;
    e.preventDefault();
    const handle = btn.dataset.compare;
    const list = cpRead();
    const idx = list.indexOf(handle);
    if (idx > -1) {
      list.splice(idx, 1);
    } else {
      if (list.length >= CP_MAX) { toast(`You can compare up to ${CP_MAX} products.`); return; }
      list.push(handle);
    }
    cpWrite(list);
  });

  $('[data-compare-clear]')?.addEventListener('click', () => cpWrite([]));

  $('[data-compare-open]')?.addEventListener('click', async () => {
    const body = $('[data-compare-body]');
    if (!body) return;
    window.Aura?.openLayer('compare-drawer');
    body.innerHTML = '<div class="modal__loading"><div class="spinner"></div></div>';
    const products = await fetchProducts(cpRead());
    if (!products.length) { body.innerHTML = '<p class="cp-empty">Nothing to compare yet.</p>'; return; }

    /* rows are derived from whatever the selected products actually have in
       common, so the table never shows a column of blanks */
    const optionNames = [...new Set(products.flatMap((p) => (p.options || []).map((o) => (typeof o === 'string' ? o : o.name))))];
    const rows = [
      ['Price', (p) => `<span class="num">${money(p.price)}</span>${p.compare_at_price > p.price ? ` <s class="num">${money(p.compare_at_price)}</s>` : ''}`],
      ['Availability', (p) => (p.available ? '<span class="cp-yes">In stock</span>' : '<span class="cp-no">Sold out</span>')],
      ['Vendor', (p) => p.vendor || '—'],
      ['Type', (p) => p.type || '—'],
      ...optionNames.map((name) => [
        name,
        (p) => {
          const i = (p.options || []).findIndex((o) => (typeof o === 'string' ? o : o.name) === name);
          if (i < 0) return '—';
          const values = [...new Set(p.variants.map((v) => v[`option${i + 1}`]).filter(Boolean))];
          return values.join(', ') || '—';
        },
      ]),
    ];

    body.innerHTML = `
      <h2 class="cp-title">Compare ${products.length} products</h2>
      <table class="cp-table">
        <thead>
          <tr>
            <th></th>
            ${products
              .map(
                (p) => `
              <th>
                <a class="cp-head" href="${p.url}">
                  ${p.featured_image ? `<img src="${p.featured_image}&width=320" alt="" loading="lazy">` : ''}
                  <span>${p.title}</span>
                </a>
                ${
                  p.available && p.variants.length === 1
                    ? `<button type="button" class="btn btn--lime btn--full" data-quick-add="${p.variants[0].id}">Add to cart</button>`
                    : `<a class="btn btn--outline btn--full" href="${p.url}">View</a>`
                }
              </th>`
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              ([label, fn]) => `
            <tr><th scope="row">${label}</th>${products.map((p) => `<td>${fn(p)}</td>`).join('')}</tr>`
            )
            .join('')}
        </tbody>
      </table>`;
  });

  paintCompare();

  /* ======================================================================
     4. Quantity breaks
     ====================================================================== */

  $$('[data-qbreaks]').forEach((wrap) => {
    const form = document.querySelector('form[data-ajax-cart]');
    const qtyInput = form?.querySelector('[name="quantity"]');
    let unitPrice = parseInt(wrap.dataset.unitPrice || '0', 10);

    const repaint = () => {
      $$('[data-qbreak]', wrap).forEach((tier) => {
        const qty = parseInt(tier.dataset.qty, 10);
        const pct = parseInt(tier.dataset.discount || '0', 10);
        const unit = Math.round(unitPrice - (unitPrice * pct) / 100);
        const unitEl = $('[data-qbreak-unit]', tier);
        const totalEl = $('[data-qbreak-total]', tier);
        if (unitEl) unitEl.innerHTML = `${money(unit)} <small>/ each</small>`;
        if (totalEl) totalEl.textContent = `${money(unit * qty)} total`;
      });
    };

    const select = (tier) => {
      $$('[data-qbreak]', wrap).forEach((t) => {
        const on = t === tier;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-checked', String(on));
      });
      if (qtyInput) {
        qtyInput.value = tier.dataset.qty;
        qtyInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };

    wrap.addEventListener('click', (e) => {
      const tier = e.target.closest('[data-qbreak]');
      if (tier) select(tier);
    });

    document.addEventListener('aura:variant', (e) => {
      if (!e.detail) return;
      unitPrice = e.detail.price;
      repaint();
    });

    /* typing a quantity by hand should light up the matching tier */
    qtyInput?.addEventListener('change', () => {
      const n = parseInt(qtyInput.value || '1', 10);
      const match = $$('[data-qbreak]', wrap).find((t) => parseInt(t.dataset.qty, 10) === n);
      if (match) {
        $$('[data-qbreak]', wrap).forEach((t) => {
          t.classList.toggle('is-active', t === match);
          t.setAttribute('aria-checked', String(t === match));
        });
      }
    });
  });

  /* ======================================================================
     5. Countdown timers
     ====================================================================== */

  const countdowns = $$('[data-countdown]');
  if (countdowns.length) {
    const pad = (n) => String(Math.max(0, n)).padStart(2, '0');
    const tick = () => {
      const now = Date.now();
      countdowns.forEach((el) => {
        const target = Date.parse(el.dataset.countdown);
        if (Number.isNaN(target)) { el.hidden = true; return; }
        let diff = target - now;
        if (diff <= 0) {
          el.textContent = el.dataset.expireText || '';
          el.classList.add('is-done');
          return;
        }
        const d = Math.floor(diff / 86400000);
        diff -= d * 86400000;
        const h = Math.floor(diff / 3600000);
        diff -= h * 3600000;
        const m = Math.floor(diff / 60000);
        const s = Math.floor((diff - m * 60000) / 1000);
        const set = (sel, v) => { const n = $(sel, el); if (n) n.textContent = pad(v); };
        set('[data-cd-d]', d);
        set('[data-cd-h]', h);
        set('[data-cd-m]', m);
        set('[data-cd-s]', s);
      });
    };
    tick();
    setInterval(tick, 1000);
  }

  /* ======================================================================
     5b. Hero slider
     ====================================================================== */

  $$('[data-hero-slider]').forEach((root) => {
    const slides = $$('[data-hero-slide]', root);
    if (slides.length < 2) return;
    const dots = $$('[data-hero-dot]', root);
    const delay = parseInt(root.dataset.autoplay || '0', 10) * 1000;
    const duration = parseInt(root.dataset.duration || '550', 10);
    const pauseOnHover = root.dataset.pauseHover === 'true';
    let index = 0;
    let timer = null;
    let leaveTimer = null;

    const paint = (next, reverse) => {
      if (next === index) return;
      const current = slides[index];
      root.classList.toggle('is-reversing', !!reverse);

      /* a rapid second click would otherwise let the previous timer strip
         .is-leaving off the slide that is mid-exit */
      clearTimeout(leaveTimer);
      slides.forEach((s) => s.classList.remove('is-leaving'));

      current.classList.remove('is-active');
      current.classList.add('is-leaving');
      current.setAttribute('aria-hidden', 'true');
      /* let the outgoing slide finish fading before it stops painting */
      leaveTimer = setTimeout(() => current.classList.remove('is-leaving'), duration + 40);

      index = next;
      slides[index].classList.add('is-active');
      slides[index].removeAttribute('aria-hidden');

      dots.forEach((d, i) => {
        d.classList.toggle('is-active', i === index);
        d.setAttribute('aria-selected', String(i === index));
      });
    };

    const go = (step) => {
      const next = (index + step + slides.length) % slides.length;
      paint(next, step < 0);
    };

    const stop = () => { clearInterval(timer); timer = null; };
    const start = () => {
      stop();
      if (delay > 0 && !reduced()) timer = setInterval(() => go(1), delay);
    };

    $('[data-hero-next]', root)?.addEventListener('click', () => { go(1); start(); });
    $('[data-hero-prev]', root)?.addEventListener('click', () => { go(-1); start(); });
    dots.forEach((d, i) =>
      d.addEventListener('click', () => { paint(i, i < index); start(); })
    );

    root.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { go(1); start(); }
      if (e.key === 'ArrowLeft') { go(-1); start(); }
    });

    if (pauseOnHover) {
      root.addEventListener('pointerenter', stop);
      root.addEventListener('pointerleave', start);
    }
    root.addEventListener('focusin', stop);
    root.addEventListener('focusout', start);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

    /* swipe */
    let x0 = null;
    root.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 45) { go(dx < 0 ? 1 : -1); start(); }
      x0 = null;
    }, { passive: true });

    /* only animate while the hero is actually on screen */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(
        (entries) => entries.forEach((en) => (en.isIntersecting ? start() : stop())),
        { threshold: 0.2 }
      ).observe(root);
    } else {
      start();
    }
  });

  /* ======================================================================
     5b2. Carousel page dots
     Pages are measured off the scroll extent rather than the product count,
     so the dot count follows the breakpoint's per-view without being told.
     ====================================================================== */

  $$('[data-carousel-dots]').forEach((dots) => {
    const carousel = dots.closest('[data-carousel]');
    const track = carousel?.querySelector('.carousel__track');
    if (!track) return;

    const pageCount = () => Math.max(1, Math.ceil(track.scrollWidth / track.clientWidth - 0.05));
    const activePage = () =>
      Math.min(pageCount() - 1, Math.round(track.scrollLeft / track.clientWidth));

    let built = 0;
    /* A click paints the target dot straight away, then pins it until the
       smooth scroll actually arrives — otherwise the scroll handler would drag
       the highlight back to the old page until the halfway point. */
    let pinned = null;
    let pinTimer = null;

    const build = () => {
      const n = pageCount();
      if (n === built) return;
      built = n;
      dots.innerHTML = '';
      if (n < 2) return; // a single page needs no dots
      for (let i = 0; i < n; i += 1) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'carousel__dot';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-label', `Go to page ${i + 1}`);
        b.innerHTML = '<i></i>';
        b.addEventListener('click', () => {
          pinned = i;
          paint();
          clearTimeout(pinTimer);
          pinTimer = setTimeout(() => { pinned = null; paint(); }, 900);
          track.scrollTo({
            left: i * track.clientWidth,
            behavior: reduced() ? 'auto' : 'smooth',
          });
        });
        dots.appendChild(b);
      }
      paint();
    };

    const paint = () => {
      const active = pinned == null ? activePage() : pinned;
      [...dots.children].forEach((d, i) => {
        d.classList.toggle('is-active', i === active);
        d.setAttribute('aria-selected', String(i === active));
      });
    };

    /* rAF rather than a debounce, so the highlight tracks a drag or an arrow
       press continuously instead of snapping once the scroll settles */
    let ticking = false;
    track.addEventListener(
      'scroll',
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          if (pinned != null && activePage() === pinned) {
            pinned = null;
            clearTimeout(pinTimer);
          }
          paint();
        });
      },
      { passive: true }
    );

    window.addEventListener('resize', debounce(build, 150));
    if (window.ResizeObserver) new ResizeObserver(debounce(build, 120)).observe(track);
    build();
  });

  /* ======================================================================
     5c. Category pill rail — drag to scroll + chevrons + edge fades
     ====================================================================== */

  $$('[data-pill-rail]').forEach((rail) => {
    const track = $('[data-pill-track]', rail);
    if (!track) return;
    const prev = $('[data-pill-prev]', rail);
    const next = $('[data-pill-next]', rail);

    const update = () => {
      const max = track.scrollWidth - track.clientWidth;
      const overflowing = max > 2;
      rail.classList.toggle('is-draggable', overflowing);
      rail.classList.toggle('can-prev', overflowing && track.scrollLeft > 2);
      rail.classList.toggle('can-next', overflowing && track.scrollLeft < max - 2);
      /* keep the hidden chevrons out of the tab order */
      [prev, next].forEach((b) => {
        if (b) b.tabIndex = overflowing ? 0 : -1;
      });
    };

    /* scroll by a bit less than a full width so a pill stays visible as an anchor */
    const page = () => Math.max(track.clientWidth * 0.8, 200);
    prev?.addEventListener('click', () => track.scrollBy({ left: -page(), behavior: 'smooth' }));
    next?.addEventListener('click', () => track.scrollBy({ left: page(), behavior: 'smooth' }));

    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', debounce(update, 150));
    if (window.ResizeObserver) new ResizeObserver(debounce(update, 100)).observe(track);

    /* Pointer drag, mouse only — touch already has native momentum scrolling
       and hijacking it would feel worse than the default. */
    let startX = 0;
    let startScroll = 0;
    let dragging = false;
    let moved = 0;

    let captured = false;

    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (track.scrollWidth - track.clientWidth <= 2) return;
      dragging = true;
      captured = false;
      moved = 0;
      startX = e.clientX;
      startScroll = track.scrollLeft;
      /* Deliberately NOT capturing the pointer yet. Pointer capture retargets
         the follow-up click to the capturing element, which would take the
         <a> out of the event path and kill plain clicks on a pill. Capture is
         claimed below, only once the press turns into a real drag. */
    });

    track.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 4) return; // let a plain click through
      moved = Math.max(moved, Math.abs(dx));
      if (!captured) {
        captured = true;
        try { track.setPointerCapture(e.pointerId); } catch {}
      }
      rail.classList.add('is-dragging');
      /* explicit auto beats the smooth scroll-behavior the chevrons rely on,
         without waiting for the .is-dragging style to recalculate */
      track.scrollTo({ left: startScroll - dx, behavior: 'auto' });
    });

    /* Belt and braces on the click that follows a drag: the pointer-events:none
       rule stops the hit-test, and this swallows anything that still gets
       through (a synthesised click, or a browser that reorders the two). */
    track.addEventListener(
      'click',
      (e) => {
        if (moved > 4) {
          e.preventDefault();
          e.stopPropagation();
          moved = 0;
        }
      },
      true
    );

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      if (captured) {
        captured = false;
        try { track.releasePointerCapture(e.pointerId); } catch {}
      }
      /* drop the class a tick later so the click that follows a drag is
         swallowed by the pointer-events:none rule rather than navigating */
      if (moved > 4) setTimeout(() => rail.classList.remove('is-dragging'), 0);
      else rail.classList.remove('is-dragging');
      update();
    };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    track.addEventListener('dragstart', (e) => { if (moved > 4) e.preventDefault(); });

    update();
  });

  /* ======================================================================
     6. Announcement bar rotation
     ====================================================================== */

  $$('[data-abar]').forEach((bar) => {
    const msgs = $$('[data-abar-msg]', bar);
    if (msgs.length < 2 || reduced()) return;
    let i = 0;
    setInterval(() => {
      msgs[i].classList.remove('is-active');
      i = (i + 1) % msgs.length;
      msgs[i].classList.add('is-active');
    }, Math.max(3, parseInt(bar.dataset.interval || '5', 10)) * 1000);
  });

  /* ======================================================================
     7. Social proof popups
     ====================================================================== */

  if (!customElements.get('aura-proof')) {
    class AuraProof extends HTMLElement {
      connectedCallback() {
        if (this.ready) return;
        this.ready = true;
        const src = document.getElementById(this.dataset.source);
        if (!src) return;
        try { this.cfg = JSON.parse(src.textContent); } catch { return; }
        this.cfg.hooks = (this.cfg.hooks || []).filter(Boolean);
        if (!this.cfg.products.length || !this.cfg.hooks.length) return;
        if (!this.cfg.showMobile && window.matchMedia('(max-width: 749px)').matches) return;

        const snoozedAt = parseInt(sessionStorage.getItem('aura:proof:off') || '0', 10);
        if (snoozedAt && Date.now() - snoozedAt < (this.cfg.snooze || 1800000)) return;

        this.card = $('.proof__card', this);
        this.pool = [];
        this.paused = false;
        $('.proof__close', this).addEventListener('click', () => {
          sessionStorage.setItem('aura:proof:off', String(Date.now()));
          this.hide();
          clearTimeout(this.timer);
        });
        document.addEventListener('visibilitychange', () => { this.paused = document.hidden; });
        this.removeAttribute('hidden');

        /* only start once the visitor has actually engaged with the page */
        const start = () => {
          if (this.started) return;
          this.started = true;
          this.timer = setTimeout(() => this.cycle(), this.cfg.initialDelay);
        };
        ['scroll', 'pointerdown', 'keydown', 'touchstart'].forEach((ev) =>
          window.addEventListener(ev, start, { once: true, passive: true })
        );
      }
      pick() {
        if (!this.pool.length) this.pool = this.cfg.products.map((_, i) => i).sort(() => Math.random() - 0.5);
        return this.cfg.products[this.pool.pop()];
      }
      show() {
        const p = this.pick();
        const hook = this.cfg.hooks[Math.floor(Math.random() * this.cfg.hooks.length)];
        const img = $('.proof__img', this);
        if (p.img) { img.src = p.img; img.alt = p.title; img.hidden = false; }
        else { img.hidden = true; }
        $('.proof__hook', this).textContent = hook;
        const a = $('.proof__title', this);
        a.textContent = p.title;
        a.href = p.url;
        $('.proof__price', this).innerHTML =
          p.price + (p.was ? ` <s>${p.was}</s> <b>-${p.off}%</b>` : '');
        this.card.classList.add('is-shown');
        this.publishOffset();
      }
      /* tells the floating stack how tall this card is, so the WhatsApp bubble
         and back-to-top sit above it instead of underneath */
      publishOffset() {
        const shown = this.card.classList.contains('is-shown');
        const h = shown ? Math.round(this.card.getBoundingClientRect().height + 12) : 0;
        document.documentElement.style.setProperty('--float-proof', `${h}px`);
      }
      hide() {
        this.card.classList.remove('is-shown');
        this.publishOffset();
      }
      cycle() {
        if (this.paused) { this.timer = setTimeout(() => this.cycle(), 4000); return; }
        this.show();
        this.timer = setTimeout(() => {
          this.hide();
          const gap = this.cfg.minGap + Math.random() * (this.cfg.maxGap - this.cfg.minGap);
          this.timer = setTimeout(() => this.cycle(), gap);
        }, this.cfg.duration);
      }
      disconnectedCallback() {
        clearTimeout(this.timer);
        document.documentElement.style.setProperty('--float-proof', '0px');
      }
    }
    customElements.define('aura-proof', AuraProof);
  }

  /* ======================================================================
     8. Newsletter popup
     ====================================================================== */

  const newsPop = $('[data-news-pop]');
  if (newsPop) {
    const KEY = 'aura:news:seen';
    const days = parseInt(newsPop.dataset.rememberDays || '14', 10);
    const seenAt = store.get(KEY, 0);
    const expired = !seenAt || Date.now() - seenAt > days * 86400000;
    const mobileOk = newsPop.dataset.mobile === 'true' || !window.matchMedia('(max-width: 749px)').matches;
    const inEditor = window.Shopify && window.Shopify.designMode;

    const remember = () => store.set(KEY, Date.now());

    if (expired && mobileOk && !inEditor) {
      let fired = false;
      const open = () => {
        if (fired || $('.modal.is-open') || $('.drawer.is-open')) return;
        fired = true;
        remember();
        window.Aura?.openLayer('newsletter-popup');
      };
      setTimeout(open, parseInt(newsPop.dataset.delay || '12000', 10));
      if (newsPop.dataset.exitIntent === 'true' && !window.matchMedia('(pointer: coarse)').matches) {
        document.addEventListener('mouseout', (e) => {
          if (!e.relatedTarget && e.clientY <= 0) open();
        });
      }
    }
    newsPop.addEventListener('click', (e) => {
      if (e.target.closest('[data-drawer-close]')) remember();
    });
    /* a successful signup should never be asked again */
    if ($('.form-status--ok', newsPop)) remember();
  }

  /* ======================================================================
     9. Delivery estimate
     ====================================================================== */

  $$('[data-delivery]').forEach((el) => {
    const min = parseInt(el.dataset.min || '2', 10);
    const max = parseInt(el.dataset.max || '5', 10);
    const cutoff = parseInt(el.dataset.cutoff || '16', 10);
    const now = new Date();
    const pastCutoff = now.getHours() >= cutoff;

    /* count forward in working days, skipping Sunday */
    const addWorkingDays = (start, n) => {
      const d = new Date(start);
      let added = 0;
      while (added < n) {
        d.setDate(d.getDate() + 1);
        if (d.getDay() !== 0) added += 1;
      }
      return d;
    };

    const base = pastCutoff ? addWorkingDays(now, 1) : now;
    const from = addWorkingDays(base, min);
    const to = addWorkingDays(base, max);
    const fmt = (d) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

    const win = $('[data-delivery-window]', el);
    if (win) win.textContent = `${fmt(from)} – ${fmt(to)}`;
    const note = $('[data-delivery-cutoff]', el);
    if (note) {
      note.textContent = pastCutoff
        ? `Ordered now, this ships tomorrow morning`
        : `Order within today's ${cutoff}:00 cut-off for same-day dispatch`;
    }
  });

  /* ======================================================================
     10. Card colour swatches
     ====================================================================== */

  $$('[data-swatches]').forEach((wrap) => {
    const card = wrap.closest('.pcard');
    const img = card?.querySelector('.pcard__media img.main');
    if (!img) return;
    const original = img.getAttribute('src');
    const originalSet = img.getAttribute('srcset');
    const link = card.querySelector('.pcard__title a');
    const originalHref = link?.getAttribute('href');

    const swap = (btn) => {
      $$('[data-swatch]', wrap).forEach((b) => b.classList.toggle('is-active', b === btn));
      if (btn.dataset.image) {
        img.removeAttribute('srcset');
        img.src = btn.dataset.image;
      }
      if (link && btn.dataset.url) link.href = btn.dataset.url;
    };
    const reset = () => {
      const active = $('[data-swatch].is-active', wrap);
      if (active && active.dataset.image) return;
      if (originalSet) img.setAttribute('srcset', originalSet);
      if (original) img.src = original;
      if (link && originalHref) link.href = originalHref;
    };

    $$('[data-swatch]', wrap).forEach((btn) => {
      btn.addEventListener('mouseenter', () => swap(btn));
      btn.addEventListener('focus', () => swap(btn));
      btn.addEventListener('click', (e) => { e.preventDefault(); swap(btn); });
    });
    wrap.addEventListener('mouseleave', reset);
  });

  /* ======================================================================
     11. PDP lightbox + hover zoom
     ====================================================================== */

  const lightboxHost = $('[data-gallery]');
  if (lightboxHost) {
    const mainWrap = $('[data-gallery-main]', lightboxHost);
    const mainImg = mainWrap?.querySelector('img');

    /* desktop: cursor-tracked magnify on the main image */
    if (mainImg && window.matchMedia('(hover: hover)').matches) {
      mainWrap.classList.add('is-zoomable');
      mainWrap.addEventListener('pointermove', (e) => {
        const r = mainWrap.getBoundingClientRect();
        mainImg.style.transformOrigin = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
      });
      mainWrap.addEventListener('pointerleave', () => { mainImg.style.transformOrigin = 'center'; });
    }

    /* tap / click opens a full-bleed lightbox with keyboard paging */
    const sources = () =>
      $$('[data-gallery-thumb]', lightboxHost).map((t) => t.dataset.full).filter(Boolean);

    const openLightbox = (startIndex) => {
      const imgs = sources().length ? sources() : [mainImg?.src].filter(Boolean);
      if (!imgs.length) return;
      let index = Math.max(0, startIndex);

      const box = document.createElement('div');
      box.className = 'lightbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Product image viewer');
      box.innerHTML = `
        <button type="button" class="lightbox__close icon-btn" aria-label="Close">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <button type="button" class="lightbox__nav lightbox__nav--prev" aria-label="Previous image">‹</button>
        <img class="lightbox__img" src="${imgs[index]}" alt="">
        <button type="button" class="lightbox__nav lightbox__nav--next" aria-label="Next image">›</button>
        <div class="lightbox__count num">${index + 1} / ${imgs.length}</div>`;
      document.body.appendChild(box);
      document.documentElement.style.overflow = 'hidden';
      requestAnimationFrame(() => box.classList.add('is-open'));

      const paint = () => {
        $('.lightbox__img', box).src = imgs[index];
        $('.lightbox__count', box).textContent = `${index + 1} / ${imgs.length}`;
      };
      const go = (step) => { index = (index + step + imgs.length) % imgs.length; paint(); };
      const close = () => {
        box.classList.remove('is-open');
        document.documentElement.style.overflow = '';
        document.removeEventListener('keydown', onKey);
        setTimeout(() => box.remove(), 240);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowRight') go(1);
        if (e.key === 'ArrowLeft') go(-1);
      };

      $('.lightbox__close', box).addEventListener('click', close);
      $('.lightbox__nav--prev', box).addEventListener('click', () => go(-1));
      $('.lightbox__nav--next', box).addEventListener('click', () => go(1));
      box.addEventListener('click', (e) => { if (e.target === box) close(); });
      document.addEventListener('keydown', onKey);
      $('.lightbox__close', box).focus();
    };

    mainWrap?.addEventListener('click', () => {
      const active = $('[data-gallery-thumb].is-active', lightboxHost);
      const list = $$('[data-gallery-thumb]', lightboxHost);
      openLightbox(active ? list.indexOf(active) : 0);
    });
  }

  /* ======================================================================
     12. Complementary rail
     ====================================================================== */

  const comp = $('[data-complementary]');
  if (comp && !comp.querySelector('.comp-item')) {
    const url = `${comp.dataset.url}&product_id=${comp.dataset.productId}&limit=${comp.dataset.limit || 4}`;
    fetch(url)
      .then((r) => r.text())
      .then((html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.querySelector('[data-complementary]');
        if (fresh && fresh.querySelector('.comp-item')) comp.innerHTML = fresh.innerHTML;
        else comp.closest('.section')?.remove();
      })
      .catch(() => comp.closest('.section')?.remove());
  }

  /* ======================================================================
     13. Cart note
     ====================================================================== */

  /* delegated: the cart drawer replaces its own markup on every cart change,
     so a listener bound to the textarea itself would not survive */
  const saveNote = debounce(async (value, status) => {
    try {
      await fetch('/cart/update.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: value }),
      });
      if (status) {
        status.textContent = 'Note saved';
        status.classList.add('is-on');
        setTimeout(() => status.classList.remove('is-on'), 2200);
      }
    } catch {
      toast('Could not save your note.');
    }
  }, 700);

  document.addEventListener('input', (e) => {
    const field = e.target.closest?.('[data-cart-note]');
    if (!field) return;
    saveNote(field.value, field.parentElement?.querySelector('[data-cart-note-status]'));
  });

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-note-toggle]');
    if (!t) return;
    e.preventDefault();
    const box = $('[data-note-box]');
    if (!box) return;
    const open = box.hasAttribute('hidden');
    box.toggleAttribute('hidden', !open);
    t.setAttribute('aria-expanded', String(open));
    if (open) $('[data-cart-note]', box)?.focus();
  });

  /* ======================================================================
     14. Floating stack — keep bubbles from stacking on each other
     ====================================================================== */

  const measureStack = () => {
    const dock = $('.dock');
    const dockH = dock && getComputedStyle(dock).display !== 'none' ? dock.offsetHeight + 16 : 0;
    const cpBarH = cpBar && !cpBar.hidden ? cpBar.offsetHeight + 12 : 0;
    document.documentElement.style.setProperty('--float-dock', `${dockH}px`);
    document.documentElement.style.setProperty('--float-bar', `${cpBarH}px`);
  };
  measureStack();
  window.addEventListener('resize', debounce(measureStack, 150));
  document.addEventListener('aura:wishlist', measureStack);
  if (window.ResizeObserver && cpBar) new ResizeObserver(measureStack).observe(cpBar);

  /* Re-paint client-side state after any section re-render (cart drawer, quick
     view, infinite scroll). Only added element subtrees are considered, so the
     attribute writes made by the painters cannot re-trigger this. */
  const rehydrate = debounce(() => {
    paintWishlist();
    paintCompare();
    $$('[data-wa-order]').forEach(initWaOrder);
  }, 200);

  new MutationObserver((records) => {
    const relevant = records.some((r) =>
      [...r.addedNodes].some(
        (n) =>
          n.nodeType === 1 &&
          (n.matches?.('[data-wishlist],[data-compare],[data-wa-order]') ||
            n.querySelector?.('[data-wishlist],[data-compare],[data-wa-order]'))
      )
    );
    if (relevant) rehydrate();
  }).observe(document.body, { childList: true, subtree: true });

  window.AuraPlus = { waLink, money, wishlist: { read: wlRead, write: wlWrite }, compare: { read: cpRead, write: cpWrite } };
})();
