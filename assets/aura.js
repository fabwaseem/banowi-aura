/* ==========================================================================
   AURA theme JS — round 2
   Drawers (animated in/out), AJAX cart, variant picker (re-initializable),
   quick view modal, carousels, custom selects, infinite load, view switcher,
   predictive search, sticky ATC, recently viewed, dock, back-to-top, toasts.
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

  /* Shopify encodes precision and separators in the placeholder name itself
     ({{amount}}, {{amount_no_decimals_with_comma_separator}}, …), so read them
     off the shop's money format rather than guessing with toLocaleString —
     otherwise trailing zeros get dropped and 2658.10 prints as 2,658.1 */
  const money = (cents) => {
    const fmt = window.Aura?.moneyFormat || 'Rs {{amount}}';
    const value = (Number(cents) || 0) / 100;

    return fmt.replace(/\{\{\s*(\w+)\s*\}\}/, (_, name) => {
      let thousands = ',';
      let decimal = '.';
      if (name.includes('comma_separator')) { thousands = '.'; decimal = ','; }
      else if (name.includes('space_separator')) { thousands = ' '; decimal = ','; }
      else if (name.includes('apostrophe_separator')) { thousands = "'"; decimal = '.'; }

      const [whole, frac] = value.toFixed(name.includes('no_decimals') ? 0 : 2).split('.');
      const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
      return frac ? grouped + decimal + frac : grouped;
    });
  };

  /* ---------------- toast ---------------- */
  let toastEl, toastTimer;
  const toast = (msg) => {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    requestAnimationFrame(() => toastEl.classList.add('is-visible'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3200);
  };

  /* ---------------- scroll lock (shift-free, nestable) ----------------
     Hiding overflow removes the scrollbar, which widens the viewport and
     jolts the page sideways. scrollbar-gutter keeps the gutter reserved;
     the --sbw fallback pads it manually where that isn't supported.
     The counter stops one closing layer unlocking while another is open. */
  const rootEl = document.documentElement;
  let lockCount = 0;
  const gutterStable = window.CSS?.supports?.('scrollbar-gutter', 'stable');
  const lockScroll = () => {
    lockCount += 1;
    if (lockCount > 1) return;
    if (!gutterStable) {
      rootEl.style.setProperty('--sbw', `${window.innerWidth - rootEl.clientWidth}px`);
    }
    rootEl.classList.add('is-locked');
  };
  const unlockScroll = (force) => {
    lockCount = force ? 0 : Math.max(0, lockCount - 1);
    if (lockCount > 0) return;
    rootEl.classList.remove('is-locked');
    rootEl.style.removeProperty('--sbw');
  };

  /* ---------------- drawers + modals (animated both ways) ---------------- */
  let lastFocus = null;
  const openLayer = (id) => {
    const d = document.getElementById(id);
    if (!d) return;
    lastFocus = document.activeElement;
    d.classList.add('is-open');
    d.removeAttribute('aria-hidden');
    lockScroll();
    const target = d.querySelector('[data-autofocus]') || d.querySelector('button, a, input');
    if (target) setTimeout(() => target.focus({ preventScroll: true }), 80);
  };
  const closeLayers = () => {
    let any = false;
    $$('.drawer.is-open, .modal.is-open, .facet-wrap.is-open').forEach((d) => {
      d.classList.remove('is-open');
      /* keep the layer visible while the exit animation plays */
      d.classList.add('is-closing');
      setTimeout(() => d.classList.remove('is-closing'), 480);
      d.setAttribute('aria-hidden', 'true');
      any = true;
    });
    if (any) {
      /* closeLayers shuts everything at once, so drop the count outright */
      unlockScroll(true);
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }
  };
  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-drawer-open]');
    if (opener) {
      e.preventDefault();
      openLayer(opener.dataset.drawerOpen);
      return;
    }
    if (
      e.target.closest('[data-drawer-close]') ||
      e.target.classList.contains('drawer__scrim') ||
      e.target.classList.contains('modal__scrim') ||
      (e.target.classList.contains('facet-wrap') && e.target.classList.contains('is-open'))
    ) {
      e.preventDefault();
      closeLayers();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLayers();
      $$('.cselect.is-open').forEach((c) => c.classList.remove('is-open'));
    }
  });

  /* ---------------- sticky header state ---------------- */
  const onScrollHeader = () => {
    document.documentElement.classList.toggle('is-scrolled', window.scrollY > 24);
  };
  window.addEventListener('scroll', onScrollHeader, { passive: true });
  onScrollHeader();

  /* ---------------- cart core ---------------- */
  const refreshCartUI = async (openAfter = false) => {
    try {
      const res = await fetch(`${window.Aura?.rootUrl || '/'}?sections=cart-drawer`);
      const data = await res.json();
      const html = data['cart-drawer'];
      if (html) {
        const holder = document.getElementById('cart-drawer-root');
        if (holder) {
          const tmp = document.createElement('div');
          tmp.innerHTML = html;
          const fresh = tmp.querySelector('#cart-drawer-root');
          if (fresh) holder.innerHTML = fresh.innerHTML;
        }
      }
      const cart = await (await fetch('/cart.js')).json();
      $$('.cart-count').forEach((el) => {
        el.textContent = cart.item_count;
        el.dataset.count = cart.item_count;
      });
      if (openAfter) openLayer('cart-drawer');
      document.dispatchEvent(new CustomEvent('aura:cart:updated', { detail: cart }));
    } catch (err) {
      console.error('[aura] cart refresh failed', err);
    }
  };

  const addToCart = async (body, btn) => {
    if (btn) {
      btn.classList.add('is-busy');
      btn.setAttribute('aria-busy', 'true');
    }
    try {
      const res = await fetch('/cart/add.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.description || data.message || 'Could not add to cart.');
        return false;
      }
      closeLayers(); // close quick view before opening the cart
      await refreshCartUI(true);
      return true;
    } catch {
      toast('Could not add to cart. Please try again.');
      return false;
    } finally {
      if (btn) {
        btn.classList.remove('is-busy');
        btn.removeAttribute('aria-busy');
      }
    }
  };

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-ajax-cart]');
    if (!form) return;
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const fd = new FormData(form);
    const item = { id: fd.get('id'), quantity: parseInt(fd.get('quantity') || '1', 10) };
    const props = {};
    fd.forEach((v, k) => {
      const m = k.match(/^properties\[(.+)\]$/);
      if (m && v) props[m[1]] = v;
    });
    if (Object.keys(props).length) item.properties = props;
    addToCart(item, btn);
  });

  document.addEventListener('click', (e) => {
    const q = e.target.closest('[data-quick-add]');
    if (!q) return;
    e.preventDefault();
    addToCart({ id: q.dataset.quickAdd, quantity: 1 }, q);
  });

  /* cart line qty / remove */
  const changeLine = async (line, qty) => {
    try {
      const res = await fetch('/cart/change.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ line, quantity: qty }),
      });
      if (!res.ok) {
        const data = await res.json();
        toast(data.description || 'Could not update cart.');
      }
      if (document.body.dataset.template === 'cart') {
        window.location.reload();
        return;
      }
      await refreshCartUI(false);
    } catch {
      toast('Could not update cart.');
    }
  };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-line-qty]');
    if (btn) {
      e.preventDefault();
      const input = btn.closest('.qty').querySelector('input');
      const next = Math.max(0, parseInt(input.value || '1', 10) + parseInt(btn.dataset.lineQty, 10));
      changeLine(parseInt(btn.dataset.line, 10), next);
      return;
    }
    const rm = e.target.closest('[data-line-remove]');
    if (rm) {
      e.preventDefault();
      changeLine(parseInt(rm.dataset.lineRemove, 10), 0);
    }
  });

  /* plain qty steppers */
  document.addEventListener('click', (e) => {
    const st = e.target.closest('[data-qty-step]');
    if (!st || st.hasAttribute('data-line-qty')) return;
    const input = st.closest('.qty').querySelector('input');
    input.value = Math.max(1, parseInt(input.value || '1', 10) + parseInt(st.dataset.qtyStep, 10));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  /* ---------------- variant picker (re-initializable) ---------------- */
  const initProductForm = (root) => {
    if (!root || root.dataset.pfReady) return;
    const dataEl = root.querySelector('[data-variants-json]');
    if (!dataEl) return;
    let variants = [];
    try { variants = JSON.parse(dataEl.textContent); } catch { return; }
    root.dataset.pfReady = '1';
    const idInput = root.querySelector('input[name="id"]');
    const priceNow = root.querySelector('[data-price-now]');
    const priceWas = root.querySelector('[data-price-was]');
    const atc = root.querySelector('[data-atc]');
    const atcLabel = atc ? atc.querySelector('span') : null;
    const isMain = !root.closest('.modal');

    const currentOptions = () =>
      $$('.option-pills', root).map((g) => g.querySelector('input:checked')?.value ?? null);

    const apply = () => {
      const opts = currentOptions();
      const v = variants.find((x) => opts.every((o, i) => o === null || x.options[i] === o));
      if (!v) {
        if (atc) { atc.disabled = true; if (atcLabel) atcLabel.textContent = 'Unavailable'; }
        return;
      }
      if (idInput) idInput.value = v.id;
      if (priceNow) priceNow.textContent = money(v.price);
      if (priceWas) {
        if (v.compare_at_price && v.compare_at_price > v.price) {
          priceWas.textContent = money(v.compare_at_price);
          priceWas.hidden = false;
        } else {
          priceWas.hidden = true;
        }
      }
      if (atc) {
        atc.disabled = !v.available;
        if (atcLabel) atcLabel.textContent = v.available ? (atc.dataset.labelAdd || 'Add to cart') : 'Sold out';
      }
      if (isMain) {
        if (v.featured_media && window.AuraGallery) window.AuraGallery.show(v.featured_media.id);
        const url = new URL(window.location.href);
        url.searchParams.set('variant', v.id);
        window.history.replaceState({}, '', url.toString());
      }
      root.dispatchEvent(new CustomEvent('aura:variant', { detail: v, bubbles: true }));
    };
    root.addEventListener('change', (e) => {
      if (e.target.matches('.option-pills input')) {
        const label = root.querySelector(`[data-option-value-label="${e.target.name}"]`);
        if (label) label.textContent = e.target.value;
        apply();
      }
    });
    apply();
  };
  $$('[data-product-form]').forEach(initProductForm);
  window.Aura = Object.assign(window.Aura || {}, { initProductForm, addToCart, toast, openLayer, closeLayers, money, lockScroll, unlockScroll });

  /* ---------------- PDP gallery ---------------- */
  const gallery = $('[data-gallery]');
  if (gallery) {
    const mainImg = gallery.querySelector('[data-gallery-main] img');
    const thumbs = $$('[data-gallery-thumb]', gallery);

    /* Assigning .src straight away leaves the previous frame on screen until
       the new file has downloaded AND decoded, which is the lag between
       clicking a thumb and seeing it. Decode off-screen first, then swap, so
       the change lands in a single paint. */
    const warmed = new Set();
    const warm = (url) => {
      if (!url || warmed.has(url)) return Promise.resolve();
      warmed.add(url);
      const im = new Image();
      im.decoding = 'async';
      im.src = url;
      return im.decode ? im.decode().catch(() => {}) : Promise.resolve();
    };

    const select = (t) => {
      thumbs.forEach((x) => x.classList.toggle('is-active', x === t));
      const url = t.dataset.full;
      if (!mainImg || !url) return;
      const alt = t.querySelector('img')?.alt || '';
      const pre = new Image();
      pre.decoding = 'async';
      pre.src = url;
      const apply = () => {
        /* a faster click may have won while this was decoding */
        if (!t.classList.contains('is-active')) return;
        mainImg.removeAttribute('srcset');
        mainImg.removeAttribute('sizes');
        mainImg.src = url;
        mainImg.alt = alt;
      };
      warmed.add(url);
      (pre.decode ? pre.decode() : Promise.reject()).then(apply, apply);
    };

    const step = (delta) => {
      if (thumbs.length < 2) return;
      const at = thumbs.findIndex((x) => x.classList.contains('is-active'));
      select(thumbs[(Math.max(at, 0) + delta + thumbs.length) % thumbs.length]);
    };

    thumbs.forEach((t) => {
      t.addEventListener('click', () => select(t));
      /* whatever the pointer is resting on is the likeliest next pick */
      t.addEventListener('pointerenter', () => warm(t.dataset.full));
      t.addEventListener('focus', () => warm(t.dataset.full));
    });

    $$('[data-gallery-nav]', gallery).forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation(); // the wrapper below opens the lightbox
        step(Number(btn.dataset.galleryNav) || 1);
      });
    });

    gallery.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    });

    /* Warm the rest one at a time once the page is idle. Sequential rather
       than all at once so a five-image product never competes with the render
       it is sitting on top of. */
    const warmRest = (i = 0) => {
      if (i >= thumbs.length) return;
      warm(thumbs[i].dataset.full).then(() => warmRest(i + 1));
    };
    if ('requestIdleCallback' in window) requestIdleCallback(() => warmRest(), { timeout: 3000 });
    else setTimeout(warmRest, 1200);

    window.AuraGallery = {
      show: (id) => { const t = thumbs.find((x) => x.dataset.mediaId === String(id)); if (t) select(t); },
      warm,
    };
  }

  /* ---------------- quick view ---------------- */
  document.addEventListener('click', async (e) => {
    const qv = e.target.closest('[data-quick-view]');
    if (!qv) return;
    e.preventDefault();
    const modal = document.getElementById('quick-view-modal');
    if (!modal) { window.location.href = qv.dataset.quickView; return; }
    const body = modal.querySelector('[data-modal-body]');
    body.innerHTML = '<div class="modal__loading"><div class="spinner"></div></div>';
    openLayer('quick-view-modal');
    try {
      const url = `${qv.dataset.quickView}?section_id=quick-view`;
      const html = await (await fetch(url)).text();
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      const content = tmp.querySelector('.qview');
      if (!content) throw new Error('no content');
      body.innerHTML = '';
      body.appendChild(content);
      initProductForm(body.querySelector('[data-product-form]'));
    } catch {
      closeLayers();
      window.location.href = qv.dataset.quickView;
    }
  });

  /* ---------------- carousels ---------------- */
  $$('[data-carousel]').forEach((c) => {
    const track = c.querySelector('.carousel__track');
    /* arrows may live in the section head next to the carousel */
    const scope = c.closest('.container') || c;
    const prev = c.querySelector('[data-carousel-prev]') || scope.querySelector('[data-carousel-prev]');
    const next = c.querySelector('[data-carousel-next]') || scope.querySelector('[data-carousel-next]');
    if (!track) return;
    const step = () => {
      const first = track.firstElementChild;
      return first ? first.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 16) : 300;
    };
    const update = () => {
      const max = track.scrollWidth - track.clientWidth - 4;
      if (prev) prev.disabled = track.scrollLeft <= 4;
      if (next) next.disabled = track.scrollLeft >= max;
    };
    prev?.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    next?.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
    track.addEventListener('scroll', debounce(update, 60), { passive: true });
    window.addEventListener('resize', debounce(update, 150));
    update();
    /* autoplay */
    const delay = parseInt(c.dataset.autoplay || '0', 10);
    if (delay > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let timer;
      const tick = () => {
        const max = track.scrollWidth - track.clientWidth - 4;
        if (track.scrollLeft >= max) track.scrollTo({ left: 0, behavior: 'smooth' });
        else track.scrollBy({ left: step(), behavior: 'smooth' });
      };
      const start = () => { stop(); timer = setInterval(tick, delay * 1000); };
      const stop = () => clearInterval(timer);
      start();
      c.addEventListener('pointerenter', stop);
      c.addEventListener('pointerleave', start);
      c.addEventListener('focusin', stop);
      c.addEventListener('focusout', start);
    }
  });

  /* ---------------- custom select ---------------- */
  $$('select[data-custom-select]').forEach((sel) => {
    const wrap = document.createElement('div');
    wrap.className = 'cselect';
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.style.display = 'none';
    sel.tabIndex = -1;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cselect__btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    const labelSpan = document.createElement('span');
    btn.appendChild(labelSpan);
    btn.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>');
    const panel = document.createElement('div');
    panel.className = 'cselect__panel';
    panel.setAttribute('role', 'listbox');
    wrap.append(btn, panel);

    const render = () => {
      labelSpan.textContent = sel.options[sel.selectedIndex]?.text || '';
      panel.innerHTML = '';
      [...sel.options].forEach((opt, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cselect__opt' + (i === sel.selectedIndex ? ' is-selected' : '');
        b.setAttribute('role', 'option');
        b.textContent = opt.text;
        b.addEventListener('click', () => {
          sel.selectedIndex = i;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          render();
          wrap.classList.remove('is-open');
          btn.focus();
        });
        panel.appendChild(b);
      });
    };
    btn.addEventListener('click', () => {
      const open = wrap.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open);
    });
    document.addEventListener('click', (e) => {
      if (!wrap.contains(e.target)) wrap.classList.remove('is-open');
    });
    render();
  });

  /* ---------------- collection: sort / facets / filters panel ---------------- */
  const facetForm = $('#facets-form');
  if (facetForm) {
    let t;
    facetForm.addEventListener('change', (e) => {
      if (e.target.matches('[data-facet-input]')) {
        clearTimeout(t);
        t = setTimeout(() => facetForm.submit(), e.target.type === 'number' ? 900 : 120);
      }
    });
  }
  /* sorting is split across a field select + a direction toggle — see the
     sortbar block in aura-plus.js */
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-filters-open]')) {
      e.preventDefault();
      $('.facet-wrap')?.classList.add('is-open');
      lockScroll();
    }
    if (e.target.closest('[data-filters-close]')) {
      e.preventDefault();
      const fw = $('.facet-wrap');
      if (fw) {
        fw.classList.remove('is-open');
        fw.classList.add('is-closing');
        setTimeout(() => fw.classList.remove('is-closing'), 480);
      }
      unlockScroll();
    }
  });

  /* ---------------- view switcher ---------------- */
  const grid = $('[data-collection-grid]');
  const viewSwitch = $('[data-view-switch]');
  if (grid && viewSwitch) {
    const applyView = (v) => {
      grid.classList.toggle('product-grid--list', v === 'list');
      if (v !== 'list') grid.style.setProperty('--cols', v);
      $$('button', viewSwitch).forEach((b) => b.classList.toggle('is-active', b.dataset.view === v));
      try { localStorage.setItem('aura:view', v); } catch {}
    };
    viewSwitch.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (b) applyView(b.dataset.view);
    });
    let saved = null;
    try { saved = localStorage.getItem('aura:view'); } catch {}
    if (saved && $(`[data-view="${saved}"]`, viewSwitch)) applyView(saved);
  }

  /* ---------------- infinite load / load more ---------------- */
  const foot = $('[data-infinite]');
  if (foot && grid) {
    const mode = foot.dataset.infinite; // 'infinite' | 'loadmore'
    const btn = foot.querySelector('[data-load-more]');
    let busy = false;
    const loadNext = async () => {
      const nextUrl = foot.dataset.nextUrl;
      if (!nextUrl || busy) return;
      busy = true;
      foot.classList.add('is-loading');
      try {
        const html = await (await fetch(nextUrl)).text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const items = doc.querySelectorAll('[data-collection-grid] > *');
        items.forEach((el) => grid.appendChild(el));
        const nf = doc.querySelector('[data-infinite]');
        const newNext = nf ? nf.dataset.nextUrl : '';
        if (newNext) {
          foot.dataset.nextUrl = newNext;
        } else {
          foot.dataset.nextUrl = '';
          if (btn) btn.hidden = true;
          foot.querySelector('[data-infinite-done]')?.removeAttribute('hidden');
        }
        const shown = foot.querySelector('[data-shown-count]');
        if (shown) shown.textContent = grid.querySelectorAll('.pcard').length;
      } catch {
        toast('Could not load more products.');
      } finally {
        busy = false;
        foot.classList.remove('is-loading');
      }
    };
    if (btn) btn.addEventListener('click', loadNext);
    if (mode === 'infinite' && 'IntersectionObserver' in window) {
      if (btn) btn.hidden = true;
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) loadNext(); });
      }, { rootMargin: '600px 0px' });
      io.observe(foot);
    }
  }

  /* ---------------- predictive search ---------------- */
  $$('[data-predictive]').forEach((box) => {
    const input = box.querySelector('input[type="search"]');
    const panel = box.querySelector('.search-suggest');
    if (!input || !panel) return;
    const close = () => panel.classList.remove('is-open');
    const run = debounce(async () => {
      const q = input.value.trim();
      if (q.length < 2) { close(); return; }
      try {
        const res = await fetch(
          `/search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=6&resources[options][unavailable_products]=last`
        );
        const data = await res.json();
        const products = data.resources?.results?.products || [];
        if (!products.length) {
          panel.innerHTML = `<div class="search-suggest__empty">Nothing found for “${q.replace(/</g, '&lt;')}”</div>`;
        } else {
          panel.innerHTML =
            products
              .map(
                (p) => `
              <a class="search-suggest__item" href="${p.url}">
                <img src="${p.featured_image?.url ? p.featured_image.url + (p.featured_image.url.includes('?') ? '&' : '?') + 'width=88' : ''}" alt="" loading="lazy" width="44" height="44">
                <div><strong>${p.title}</strong><span class="num">${p.price ? money(Math.round(parseFloat(p.price) * 100)) : ''}</span></div>
              </a>`
              )
              .join('') +
            `<a class="search-suggest__all" href="/search?q=${encodeURIComponent(q)}">See all results →</a>`;
        }
        panel.classList.add('is-open');
      } catch { close(); }
    }, 260);
    input.addEventListener('input', run);
    input.addEventListener('focus', () => { if (panel.innerHTML.trim()) panel.classList.add('is-open'); });
    document.addEventListener('click', (e) => { if (!box.contains(e.target)) close(); });
  });

  /* ---------------- sticky ATC (PDP) ---------------- */
  const satc = $('.satc');
  const buyBox = $('[data-buy-box]');
  if (satc && buyBox && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((en) => satc.classList.toggle('is-visible', !en.isIntersecting && en.boundingClientRect.top < 0)),
      { threshold: 0 }
    );
    io.observe(buyBox);
    satc.querySelector('[data-satc-add]')?.addEventListener('click', () => {
      const mainForm = $('.pdp form[data-ajax-cart]');
      mainForm?.requestSubmit();
    });
    /* keep sticky price in sync with variant changes */
    document.addEventListener('aura:variant', (e) => {
      const p = satc.querySelector('[data-satc-price]');
      if (p && e.detail) p.textContent = money(e.detail.price);
    });
  }

  /* ---------------- recently viewed ---------------- */
  const RV_KEY = 'aura:recent';
  const readRecent = () => {
    try { return JSON.parse(localStorage.getItem(RV_KEY) || '[]'); } catch { return []; }
  };
  const currentHandle = document.body.dataset.productHandle;
  if (currentHandle) {
    const list = readRecent().filter((h) => h !== currentHandle);
    list.unshift(currentHandle);
    try { localStorage.setItem(RV_KEY, JSON.stringify(list.slice(0, 12))); } catch {}
  }
  const rvHost = $('[data-recently-viewed]');
  if (rvHost) {
    const handles = readRecent().filter((h) => h !== currentHandle).slice(0, parseInt(rvHost.dataset.limit || '8', 10));
    if (!handles.length) {
      rvHost.closest('.section')?.remove();
    } else {
      Promise.all(
        handles.map((h) => fetch(`/products/${h}.js`).then((r) => (r.ok ? r.json() : null)).catch(() => null))
      ).then((products) => {
        const items = products.filter(Boolean);
        if (!items.length) { rvHost.closest('.section')?.remove(); return; }
        rvHost.innerHTML = items
          .map((p) => {
            const img = p.featured_image ? `${p.featured_image}${p.featured_image.includes('?') ? '&' : '?'}width=600` : '';
            const sale = p.compare_at_price && p.compare_at_price > p.price;
            return `
            <article class="pcard">
              <div class="pcard__media">
                ${img ? `<img class="main" src="${img}" alt="" loading="lazy">` : ''}
                ${sale ? '<div class="pcard__badges"><span class="badge badge--sale">Sale</span></div>' : ''}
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
          })
          .join('');
      });
    }
  }

  /* ---------------- related products (recommendations API) ---------------- */
  const rel = $('[data-related]');
  if (rel) {
    const url = `${rel.dataset.url}&product_id=${rel.dataset.productId}&limit=${rel.dataset.limit || 8}`;
    fetch(url)
      .then((r) => r.text())
      .then((html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.querySelector('[data-related]');
        if (fresh && fresh.querySelector('.pcard')) {
          rel.innerHTML = fresh.innerHTML;
        } else {
          rel.closest('.section')?.remove();
        }
      })
      .catch(() => rel.closest('.section')?.remove());
  }

  /* ---------------- back to top ---------------- */
  const toTop = $('.to-top');
  if (toTop) {
    const onScroll = () => toTop.classList.toggle('is-visible', window.scrollY > 700);
    window.addEventListener('scroll', debounce(onScroll, 80), { passive: true });
    toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    onScroll();
  }

  /* ---------------- share ---------------- */
  document.addEventListener('click', async (e) => {
    const sh = e.target.closest('[data-share]');
    if (!sh) return;
    e.preventDefault();
    const data = { title: document.title, url: window.location.href };
    if (navigator.share) {
      try { await navigator.share(data); } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(data.url);
        toast('Link copied to clipboard.');
      } catch {}
    }
  });

  /* scroll reveal now lives in aura-plus.js, which owns the whole engine */
})();
