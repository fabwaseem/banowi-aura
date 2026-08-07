/* ==========================================================================
   AURA theme JS
   Drawers, sticky header, AJAX cart (add / change / drawer re-render),
   variant picker, PDP gallery, quantity steppers, quick add, filters,
   scroll reveal, toasts. No dependencies.
   ========================================================================== */
(() => {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];

  const money = (cents) => {
    const fmt = window.Aura?.moneyFormat || 'Rs {{amount}}';
    const amount = (cents / 100).toLocaleString(undefined, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    return fmt.replace(/\{\{\s*amount[^}]*\}\}/, amount);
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

  /* ---------------- drawers ---------------- */
  let lastFocus = null;
  const openDrawer = (id) => {
    const d = document.getElementById(id);
    if (!d) return;
    lastFocus = document.activeElement;
    d.classList.add('is-open');
    d.removeAttribute('aria-hidden');
    document.documentElement.style.overflow = 'hidden';
    const target = d.querySelector('[data-autofocus]') || d.querySelector('button, a, input');
    if (target) setTimeout(() => target.focus({ preventScroll: true }), 60);
  };
  const closeDrawers = () => {
    let any = false;
    $$('.drawer.is-open').forEach((d) => {
      d.classList.remove('is-open');
      d.setAttribute('aria-hidden', 'true');
      any = true;
    });
    if (any) {
      document.documentElement.style.overflow = '';
      if (lastFocus) lastFocus.focus({ preventScroll: true });
    }
  };
  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-drawer-open]');
    if (opener) {
      e.preventDefault();
      openDrawer(opener.dataset.drawerOpen);
      return;
    }
    if (e.target.closest('[data-drawer-close]') || e.target.classList.contains('drawer__scrim')) {
      e.preventDefault();
      closeDrawers();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawers();
  });

  /* ---------------- sticky header state ---------------- */
  const headerWrap = $('.header-wrap');
  if (headerWrap) {
    const onScroll = () => {
      document.documentElement.classList.toggle('is-scrolled', window.scrollY > 24);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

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
      if (openAfter) openDrawer('cart-drawer');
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
      await refreshCartUI(true);
      return true;
    } catch (err) {
      toast('Could not add to cart. Please try again.');
      return false;
    } finally {
      if (btn) {
        btn.classList.remove('is-busy');
        btn.removeAttribute('aria-busy');
      }
    }
  };

  /* product form submit (PDP + any form[data-ajax-cart]) */
  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-ajax-cart]');
    if (!form) return;
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const fd = new FormData(form);
    const items = { id: fd.get('id'), quantity: parseInt(fd.get('quantity') || '1', 10) };
    const props = {};
    fd.forEach((v, k) => {
      const m = k.match(/^properties\[(.+)\]$/);
      if (m && v) props[m[1]] = v;
    });
    if (Object.keys(props).length) items.properties = props;
    addToCart(items, btn);
  });

  /* quick add (single-variant products) */
  document.addEventListener('click', (e) => {
    const q = e.target.closest('[data-quick-add]');
    if (!q) return;
    e.preventDefault();
    addToCart({ id: q.dataset.quickAdd, quantity: 1 }, q);
  });

  /* cart line quantity / remove (event delegation — drawer re-renders) */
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
      // If we're on the cart page, re-render it wholesale for correct totals.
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
      const line = parseInt(btn.dataset.line, 10);
      const input = btn.closest('.qty').querySelector('input');
      const next = Math.max(0, parseInt(input.value || '1', 10) + parseInt(btn.dataset.lineQty, 10));
      changeLine(line, next);
      return;
    }
    const rm = e.target.closest('[data-line-remove]');
    if (rm) {
      e.preventDefault();
      changeLine(parseInt(rm.dataset.lineRemove, 10), 0);
    }
  });

  /* plain qty steppers (PDP) */
  document.addEventListener('click', (e) => {
    const st = e.target.closest('[data-qty-step]');
    if (!st || st.hasAttribute('data-line-qty')) return;
    const input = st.closest('.qty').querySelector('input');
    const next = Math.max(1, parseInt(input.value || '1', 10) + parseInt(st.dataset.qtyStep, 10));
    input.value = next;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  /* ---------------- variant picker ---------------- */
  $$('[data-product-form]').forEach((root) => {
    const dataEl = root.querySelector('[data-variants-json]');
    if (!dataEl) return;
    let variants = [];
    try { variants = JSON.parse(dataEl.textContent); } catch { return; }
    const idInput = root.querySelector('input[name="id"]');
    const priceNow = root.querySelector('[data-price-now]');
    const priceWas = root.querySelector('[data-price-was]');
    const atc = root.querySelector('[data-atc]');
    const atcLabel = atc ? atc.querySelector('span') : null;

    const currentOptions = () =>
      $$('.option-pills', root).map((g) => {
        const checked = g.querySelector('input:checked');
        return checked ? checked.value : null;
      });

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
      if (v.featured_media && window.AuraGallery) window.AuraGallery.show(v.featured_media.id);
      const url = new URL(window.location.href);
      url.searchParams.set('variant', v.id);
      window.history.replaceState({}, '', url.toString());
    };
    root.addEventListener('change', (e) => {
      if (e.target.matches('.option-pills input')) {
        const label = root.querySelector(`[data-option-value-label="${e.target.name}"]`);
        if (label) label.textContent = e.target.value;
        apply();
      }
    });
    apply();
  });

  /* ---------------- PDP gallery ---------------- */
  const gallery = $('[data-gallery]');
  if (gallery) {
    const mainImg = gallery.querySelector('[data-gallery-main] img');
    const thumbs = $$('[data-gallery-thumb]', gallery);
    const show = (mediaId) => {
      const t = thumbs.find((x) => x.dataset.mediaId === String(mediaId));
      if (t) select(t);
    };
    const select = (t) => {
      thumbs.forEach((x) => x.classList.toggle('is-active', x === t));
      if (mainImg && t.dataset.full) {
        mainImg.src = t.dataset.full;
        if (t.dataset.srcset) mainImg.srcset = t.dataset.srcset;
        mainImg.alt = t.querySelector('img')?.alt || '';
      }
    };
    thumbs.forEach((t) => t.addEventListener('click', () => select(t)));
    window.AuraGallery = { show };
  }

  /* ---------------- collection filters auto-submit ---------------- */
  const facetForm = $('#facets-form');
  if (facetForm) {
    let t;
    facetForm.addEventListener('change', (e) => {
      if (e.target.matches('[data-facet-input]')) {
        clearTimeout(t);
        t = setTimeout(() => facetForm.submit(), e.target.type === 'number' ? 800 : 80);
      }
    });
  }
  const sortSelect = $('[data-sort-select]');
  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      const url = new URL(window.location.href);
      url.searchParams.set('sort_by', sortSelect.value);
      url.searchParams.delete('page');
      window.location.href = url.toString();
    });
  }
  /* close filter popovers on outside click */
  document.addEventListener('click', (e) => {
    $$('.filter-pop[open]').forEach((d) => {
      if (!d.contains(e.target)) d.removeAttribute('open');
    });
  });

  /* ---------------- scroll reveal ---------------- */
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add('is-in');
          io.unobserve(en.target);
        }
      }),
      { rootMargin: '0px 0px -8% 0px' }
    );
    $$('.reveal').forEach((el) => io.observe(el));
  } else {
    $$('.reveal').forEach((el) => el.classList.add('is-in'));
  }
})();
