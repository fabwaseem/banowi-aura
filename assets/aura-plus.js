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
     0. Reveal engine
     Sections used to opt in by hand-writing .reveal, so coverage was patchy.
     This tags the candidates itself, staggers siblings, and reveals on scroll.
     ====================================================================== */

  const REVEAL_TARGETS = [
    '.sec-head',
    '.section > .container > .card',
    '.product-grid > *',
    '.fc-mosaic__cell',
    '.fc-spotlight__cell',
    '.fc-ranked .fc-rank',
    '.carousel__track > *',
    '.trust-item',
    '.faq-item',
    '.look-tile',
    '.banner-card',
    '.quote-card',
    '.coll-card',
    '.post-card',
    '.comp-item',
    '.duo > *',
    '.footer__brand',
    '.footer__col',
  ].join(',');

  /* Layers animate themselves, the hero slider runs its own copy animation, and
     the header must never start hidden — keep the engine out of all of them. */
  const REVEAL_SKIP =
    '.drawer, .modal, .lightbox, .hero, .header-wrap, .cat-pills, .cp-bar, .proof, [data-reveal="none"]';

  const revealRoot = document.documentElement;
  let revealIO = null;

  const initReveal = (scope = document) => {
    /* The head arms .reveal-ready before first paint; this flag tells its
       watchdog the engine actually booted, so it won't un-arm. */
    revealRoot.dataset.revealBooted = '1';
    revealRoot.classList.add('reveal-ready');

    /* Sections also hand-write .reveal in their markup. Those must be picked up
       too — the CSS hides anything with the class, so an unobserved one would
       stay invisible forever. */
    const fresh = [...new Set([...$$(REVEAL_TARGETS, scope), ...$$('.reveal', scope)])].filter(
      (el) => !el.dataset.revealReady && !el.closest(REVEAL_SKIP)
    );
    if (!fresh.length) return;

    /* stagger siblings so a grid cascades instead of landing as one slab */
    const groups = new Map();
    fresh.forEach((el) => {
      el.dataset.revealReady = '1';
      el.classList.add('reveal');
      const list = groups.get(el.parentElement) || [];
      list.push(el);
      groups.set(el.parentElement, list);
    });
    groups.forEach((list) => {
      list.forEach((el, i) => {
        /* capped, or the tail of a long grid waits absurdly long */
        if (!el.style.getPropertyValue('--r')) el.style.setProperty('--r', Math.min(i, 6));
      });
    });

    if (reduced() || !('IntersectionObserver' in window)) {
      fresh.forEach((el) => el.classList.add('is-in'));
      return;
    }

    if (!revealIO) {
      revealIO = new IntersectionObserver(
        (entries) =>
          entries.forEach((en) => {
            if (!en.isIntersecting) return;
            en.target.classList.add('is-in');
            revealIO.unobserve(en.target);
          }),
        { rootMargin: '0px 0px -6% 0px', threshold: 0.01 }
      );
    }

    /* Anything already on screen is handled here rather than by the observer.
       The observer fires on the very next frame, so .reveal and .is-in would
       land in one style flush — no committed "before" state, no transition,
       the element just appears. That was the whole first-screen problem. */
    const vh = window.innerHeight || revealRoot.clientHeight;
    const onScreen = [];
    const below = [];
    fresh.forEach((el) => {
      const r = el.getBoundingClientRect();
      (r.top < vh * 0.95 && r.bottom > 0 ? onScreen : below).push(el);
    });

    below.forEach((el) => revealIO.observe(el));

    if (onScreen.length) {
      /* one cascade down the first screen reads better than each group
         starting its own count from zero at the same moment */
      onScreen
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .forEach((el, i) => el.style.setProperty('--r', Math.min(i, 9)));

      /* commit the hidden state, then release on a later frame */
      void revealRoot.offsetHeight;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => onScreen.forEach((el) => el.classList.add('is-in')))
      );
    }
  };

  /* A thrown selector here would leave the page armed but untagged — i.e.
     blank. Un-arm on failure rather than risk that. */
  const safeInitReveal = (scope) => {
    try {
      initReveal(scope);
    } catch (err) {
      console.error('[aura] reveal init failed, showing everything', err);
      revealRoot.classList.remove('reveal-ready');
    }
  };

  safeInitReveal();
  /* theme editor swaps section markup in place */
  document.addEventListener('shopify:section:load', (e) => safeInitReveal(e.target));

  /* Anything still hidden after load had no chance to intersect (lazy images
     resizing the page, a section that mounted late) — never leave it stranded. */
  window.addEventListener('load', () => {
    setTimeout(() => {
      $$('.reveal:not(.is-in)').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < window.innerHeight && r.bottom > 0) el.classList.add('is-in');
      });
    }, 400);
  });

  /* ======================================================================
     0b. Accordion smoothing
     <details> snaps open. Animating the element's own height covers every
     accordion in the theme regardless of how many children follow <summary>.
     ====================================================================== */

  /* .filter-pop is a dropdown popover, not an accordion — it animates its panel */
  const ACCORDION_SKIP = '.filter-pop, [data-lang-switch]';

  const initAccordions = (scope = document) => {
    if (reduced()) return; // native instant toggle is the correct behaviour here
    $$('details', scope).forEach((d) => {
      if (d.dataset.accReady || d.closest(ACCORDION_SKIP)) return;
      const summary = d.querySelector(':scope > summary');
      if (!summary) return;
      d.dataset.accReady = '1';

      const body = summary.nextElementSibling;
      let anim = null;
      let bodyAnim = null;

      const play = (from, to, opening, after) => {
        anim?.cancel();
        bodyAnim?.cancel();
        d.style.overflow = 'hidden';
        const easing = 'cubic-bezier(0.33, 1, 0.68, 1)';
        anim = d.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 320, easing });
        /* fading the body alongside the height stops the text sliding in
           fully opaque behind a still-moving edge */
        if (body) {
          bodyAnim = body.animate(
            opening ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
            { duration: opening ? 260 : 200, easing, delay: opening ? 60 : 0, fill: 'both' }
          );
        }
        anim.onfinish = () => {
          d.style.overflow = '';
          d.style.height = '';
          bodyAnim?.cancel();
          bodyAnim = null;
          anim = null;
          after?.();
        };
      };

      summary.addEventListener('click', (e) => {
        e.preventDefault();
        /* read before cancelling, so a mid-flight toggle starts where it is */
        const start = d.getBoundingClientRect().height;
        if (d.open) {
          play(start, summary.offsetHeight, false, () => { d.open = false; });
        } else {
          /* render the content first so its full height can be measured */
          d.open = true;
          play(start, d.offsetHeight, true);
        }
      });
    });
  };

  initAccordions();
  document.addEventListener('shopify:section:load', (e) => initAccordions(e.target));

  /* ======================================================================
     0b2. Mobile nav — heading is a link; chevron alone toggles the submenu
     ====================================================================== */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mnav-toggle]');
    if (!btn) return;
    const panel = document.getElementById(btn.getAttribute('aria-controls'));
    if (!panel) return;
    const open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', open ? 'false' : 'true');
    panel.hidden = open;
  });

  /* ======================================================================
     0c. Sort bar — field select + direction toggle
     Shopify exposes sorting as field+direction pairs, which makes a nine-item
     dropdown. These two controls compose the same sort_by value between them.
     ====================================================================== */

  const sortField = $('[data-sort-field]');
  const sortDir = $('[data-sort-dir]');
  if (sortField) {
    /* fields Shopify offers in both directions, with labels that actually
       describe the direction for that field */
    const DIRECTIONAL = {
      title: ['A to Z', 'Z to A'],
      price: ['Price: low to high', 'Price: high to low'],
      created: ['Oldest first', 'Newest first'],
    };

    const dirNow = () => sortDir?.dataset.dir || 'ascending';

    const paintDir = () => {
      if (!sortDir) return;
      const labels = DIRECTIONAL[sortField.value];
      const directional = Boolean(labels);
      /* Featured / Best selling / Most relevant have no direction to flip */
      sortDir.hidden = !directional;
      if (!directional) return;
      const asc = dirNow() === 'ascending';
      sortDir.classList.toggle('is-desc', !asc);
      const label = asc ? labels[0] : labels[1];
      sortDir.setAttribute('aria-label', `Sorted ${label}. Reverse the order.`);
      sortDir.setAttribute('title', label);
    };

    const apply = () => {
      const value = DIRECTIONAL[sortField.value]
        ? `${sortField.value}-${dirNow()}`
        : sortField.value;
      const url = new URL(window.location.href);
      url.searchParams.set('sort_by', value);
      url.searchParams.delete('page');
      /* the collection page swaps results in place; anywhere else (and if that
         engine failed to start) a plain navigation is still correct */
      if (window.Aura?.applyCollectionUrl) window.Aura.applyCollectionUrl(url.toString());
      else window.location.href = url.toString();
    };

    sortField.addEventListener('change', () => {
      paintDir();
      apply();
    });

    sortDir?.addEventListener('click', () => {
      sortDir.dataset.dir = dirNow() === 'ascending' ? 'descending' : 'ascending';
      paintDir();
      apply();
    });

    paintDir();
  }

  /* ======================================================================
     0d. Dual-handle price slider
     Drives the existing From/To number inputs rather than replacing them, so
     the facet form still submits exactly the fields Shopify expects.
     ====================================================================== */

  const initPriceRange = (range) => {
    /* the facet panel is re-rendered on every filter change, so this runs
       again on the replacement markup — guard against binding twice */
    if (range.dataset.priceBound) return;
    range.dataset.priceBound = '1';

    const ceiling = parseFloat(range.dataset.ceiling || '0');
    if (!(ceiling > 0)) return;

    const minH = $('[data-price-handle="min"]', range);
    const maxH = $('[data-price-handle="max"]', range);
    const fill = $('[data-price-fill]', range);
    const readMin = $('[data-price-readout="min"]', range);
    const readMax = $('[data-price-readout="max"]', range);
    const body = range.closest('.facet-group__body') || document;
    const minField = $('[data-price-field="min"]', body);
    const maxField = $('[data-price-field="max"]', body);
    if (!minH || !maxH) return;

    /* the shared formatter already knows the shop's money format; the slider
       works in currency units, so scale back to the cents it expects */
    const fmt = (n) => money(Math.round(n) * 100);

    const paint = () => {
      const lo = parseFloat(minH.value);
      const hi = parseFloat(maxH.value);
      if (fill) {
        fill.style.left = `${(lo / ceiling) * 100}%`;
        fill.style.width = `${((hi - lo) / ceiling) * 100}%`;
      }
      if (readMin) readMin.textContent = fmt(lo);
      /* a maxed-out handle means "and above", not a hard cap */
      if (readMax) readMax.textContent = `${fmt(hi)}${hi >= ceiling ? '+' : ''}`;
    };

    /* handles must not cross over each other */
    const clamp = (moved) => {
      let lo = parseFloat(minH.value);
      let hi = parseFloat(maxH.value);
      if (lo > hi) {
        if (moved === 'min') minH.value = hi;
        else maxH.value = lo;
      }
    };

    /* Mirror into the number fields while dragging but stay silent — the
       facet form auto-submits on change, and firing per pixel would queue a
       reload for every step of the drag. */
    const mirror = () => {
      const lo = parseFloat(minH.value);
      const hi = parseFloat(maxH.value);
      if (minField) minField.value = lo > 0 ? lo : '';
      if (maxField) maxField.value = hi < ceiling ? hi : '';
    };

    const commit = () => {
      mirror();
      /* one submit per gesture, on release */
      (minField || maxField)?.dispatchEvent(new Event('change', { bubbles: true }));
    };

    [minH, maxH].forEach((handle) => {
      const which = handle.dataset.priceHandle;
      handle.addEventListener('input', () => {
        clamp(which);
        paint();
        mirror();
      });
      handle.addEventListener('change', commit);
    });

    /* typing in the fields drives the handles back */
    [minField, maxField].forEach((field) => {
      field?.addEventListener('input', () => {
        const lo = parseFloat(minField?.value || '0') || 0;
        const hi = parseFloat(maxField?.value || String(ceiling)) || ceiling;
        minH.value = Math.min(Math.max(lo, 0), ceiling);
        maxH.value = Math.min(Math.max(hi, 0), ceiling);
        clamp('min');
        paint();
      });
    });

    paint();
  };

  $$('[data-price-range]').forEach(initPriceRange);
  /* aura.js fires this after swapping in a freshly filtered facet panel */
  document.addEventListener('aura:collection-updated', (e) => {
    $$('[data-price-range]', e.detail?.root || document).forEach(initPriceRange);
  });

  /* ======================================================================
     0e. Full-screen search overlay
     ====================================================================== */

  const searchOverlay = $('#search-overlay');
  if (searchOverlay) {
    const input = $('[data-search-input]', searchOverlay);
    const results = $('[data-search-results]', searchOverlay);
    const clearBtn = $('[data-search-clear]', searchOverlay);
    const form = $('[data-search-form]', searchOverlay);
    const linksTpl = $('[data-search-links]', searchOverlay);
    const root = window.Aura?.rootUrl || '/';
    const RECENT_KEY = 'aura:recent-search';

    const esc = (s) =>
      String(s ?? '').replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
      );

    /* Suggested queries come back as `text` plus a `styled_text` that wraps the
       matched part in <mark>. Keep the highlight, but escape first and only
       re-admit the two tags Shopify uses, so nothing else can ride in. */
    const styledTerm = (s) => {
      const plain = esc(s.text ?? '');
      if (!s.styled_text) return plain;
      return esc(s.styled_text)
        .replace(/&lt;(\/?)(mark|span)&gt;/g, '<$1$2>');
    };

    const recentRead = () => store.get(RECENT_KEY, []).filter(Boolean);
    const recentAdd = (term) => {
      const t = term.trim();
      if (t.length < 2) return;
      const list = [t, ...recentRead().filter((x) => x.toLowerCase() !== t.toLowerCase())];
      store.set(RECENT_KEY, list.slice(0, 6));
    };

    /* ---- open / close ---- */
    document.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-search-open]');
      if (!trigger) return;
      /* let modified clicks (new tab) fall through to the real href */
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
      e.preventDefault();
      window.Aura?.openLayer('search-overlay');
    });

    /* ---- states ---- */
    const idleHtml = () => {
      const recent = recentRead();
      let html = '';
      if (recent.length) {
        html += `<div class="search-panel__row">
            <p class="search-panel__label">Recent</p>
            <button type="button" class="search-panel__recent-clear" data-recent-clear>Clear</button>
          </div>`;
        html += recent
          .map(
            (t) => `<a class="search-term" data-search-hit href="${root}search?q=${encodeURIComponent(t)}">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              <span>${esc(t)}</span>
            </a>`
          )
          .join('');
      }
      html += linksTpl?.innerHTML || '';
      return html;
    };

    const showIdle = () => { results.innerHTML = idleHtml(); };
    const showState = (msg, spinner) =>
      (results.innerHTML = `<div class="search-panel__state">${spinner ? '<div class="spinner"></div>' : ''}${esc(msg)}</div>`);

    /* `typo` is set when `q` is a spelling fix — the shopper is told what we
       changed and can always insist on the words they actually typed */
    const showResults = (products, queries, q, typo) => {
      if (!products.length && !queries.length) {
        results.innerHTML = `<div class="search-panel__state">Nothing found for “${esc(q)}”.<br>Try a different word.</div>`;
        return;
      }
      let html = '';
      if (typo) {
        html += `<div class="search-panel__fix">
            <span>Showing results for <b>${esc(q)}</b></span>
            <button type="button" data-search-literal="${esc(typo)}">Search instead for “${esc(typo)}”</button>
          </div>`;
      }
      if (queries.length) {
        html += '<p class="search-panel__label">Suggestions</p>';
        html += queries
          .slice(0, 4)
          .map(
            (s) => `<a class="search-term" data-search-hit href="${s.url}">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/></svg>
              <span>${styledTerm(s)}</span>
            </a>`
          )
          .join('');
      }
      if (products.length) {
        html += '<p class="search-panel__label">Products</p>';
        html += products
          .map((p) => {
            const img = p.featured_image?.url
              ? `${p.featured_image.url}${p.featured_image.url.includes('?') ? '&' : '?'}width=120`
              : '';
            const now = p.price != null ? money(Math.round(parseFloat(p.price) * 100)) : '';
            const was =
              p.compare_at_price && parseFloat(p.compare_at_price) > parseFloat(p.price)
                ? `<s>${money(Math.round(parseFloat(p.compare_at_price) * 100))}</s>`
                : '';
            return `<a class="search-hit" data-search-hit href="${p.url}">
                ${img ? `<img src="${img}" alt="" loading="lazy" width="52" height="52">` : '<img alt="" width="52" height="52">'}
                <span class="search-hit__body">
                  <span class="search-hit__title">${esc(p.title)}</span>
                  <span class="search-hit__meta num">${now}${was}</span>
                </span>
              </a>`;
          })
          .join('');
      }
      html += `<a class="search-panel__all" data-search-hit href="${root}search?q=${encodeURIComponent(q)}">See all results for “${esc(q)}”</a>`;
      results.innerHTML = html;
    };

    /* ---- typo repair -------------------------------------------------
       search/suggest.json matches prefixes, not fuzzy strings: one wrong
       character ("doiuble") and it returns nothing at all. So when a query
       comes back empty we rebuild the near-misses that account for almost
       every real typing slip and re-probe the endpoint with those.

         wave 1  two letters swapped ("duoble"), one stray letter
                 ("doiuble"), and a couple of shorter prefixes, which is
                 what catches a *missing* letter ("perfme" → "perf…")
         wave 2  a neighbouring key hit instead ("dpuble") — many more
                 candidates, so it only runs if wave 1 came back empty

       Only the longest word is second-guessed: it carries the most meaning
       and is the most likely to have been fumbled. Probes ask for one
       product each, results are cached per query, and none of it runs until
       a search has already failed — so the cost sits on the error path. */

    const REPAIR_MIN = 4; /* below this a word has too many plausible fixes */
    const repairCache = new Map();

    const NEIGHBOURS = {
      q: 'wa', w: 'qes', e: 'wrd', r: 'etf', t: 'ryg', y: 'tuh', u: 'yij',
      i: 'uok', o: 'ipl', p: 'ol', a: 'qsz', s: 'awdx', d: 'sefc', f: 'drgv',
      g: 'ftvh', h: 'gybn', j: 'hunm', k: 'jim', l: 'kop', z: 'asx',
      x: 'zsdc', c: 'xdfv', v: 'cfgb', b: 'vghn', n: 'bhjm', m: 'njk',
    };

    /* Damerau–Levenshtein: plain edit distance plus transposition, because
       swapping two letters is one slip of the fingers, not two errors */
    const distance = (a, b) => {
      if (a === b) return 0;
      let prev2 = [];
      let prev = [...Array(b.length + 1).keys()];
      let row = [];
      for (let i = 1; i <= a.length; i++) {
        row = [i];
        for (let j = 1; j <= b.length; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          let d = Math.min(row[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
            d = Math.min(d, prev2[j - 2] + 1);
          }
          row[j] = d;
        }
        prev2 = prev;
        prev = row;
      }
      return prev[b.length];
    };

    /* how far a correction may stray before it stops being a typo fix */
    const tolerance = (len) => (len <= 5 ? 1 : len <= 8 ? 2 : 3);

    const buildWave = (word, kind) => {
      const out = [];
      const add = (w) => {
        if (w.length >= 3 && w !== word && !out.some((c) => c.word === w)) out.push({ word: w, kind });
      };
      if (kind === 'edit') {
        for (let i = 0; i < word.length - 1; i++) {
          add(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2));
        }
        for (let i = 0; i < word.length; i++) add(word.slice(0, i) + word.slice(i + 1));
      } else {
        for (let i = 0; i < word.length; i++) {
          for (const c of NEIGHBOURS[word[i]] || '') add(word.slice(0, i) + c + word.slice(i + 1));
        }
      }
      return out.slice(0, 18);
    };

    /* progressively shorter stems — `options[prefix]=last` means the endpoint
       still matches these forward, so they recover words that lost a letter */
    const buildStems = (word) =>
      [word.slice(0, -2), word.slice(0, Math.max(3, word.length - 3))]
        .filter((w, i, a) => w.length >= 3 && a.indexOf(w) === i)
        .map((w) => ({ word: w, kind: 'stem' }));

    const probe = async (q, signal) => {
      const url =
        `${root}search/suggest.json?q=${encodeURIComponent(q)}` +
        '&resources[type]=product&resources[limit]=3';
      const res = await fetch(url, { signal });
      if (!res.ok) return [];
      const data = await res.json();
      return data?.resources?.results?.products || [];
    };

    /* the closest real catalogue word to what was typed — this is both the
       sanity check on a stem guess and the nicer term to show the shopper */
    const closestWord = (typed, products) => {
      let best = null;
      products.forEach((p) => {
        String(p.title || '')
          .toLowerCase()
          .split(/[^\p{L}\p{N}]+/u)
          .forEach((w) => {
            if (w.length < 3) return;
            const d = distance(typed, w);
            if (!best || d < best.d) best = { word: w, d };
          });
      });
      return best;
    };

    const repair = async (query, signal) => {
      if (repairCache.has(query)) return repairCache.get(query);

      const words = query.split(/\s+/).filter(Boolean);
      let target = 0;
      words.forEach((w, i) => { if (w.length > words[target].length) target = i; });
      const typed = (words[target] || '').toLowerCase();

      let verdict = null;
      if (typed.length >= REPAIR_MIN && /^[\p{L}]+$/u.test(typed)) {
        const waves = [
          [...buildWave(typed, 'edit'), ...buildStems(typed)],
          buildWave(typed, 'key'),
        ];
        const tol = tolerance(typed.length);

        for (const wave of waves) {
          const rebuilt = wave.map((c) => words.map((w, i) => (i === target ? c.word : w)).join(' '));
          const tried = await Promise.all(
            wave.map(async (c, i) => {
              try { return { ...c, rank: i, products: await probe(rebuilt[i], signal) }; }
              catch { return { ...c, rank: i, products: [] }; }
            })
          );
          if (signal.aborted) return null;

          const scored = tried
            .filter((t) => t.products.length)
            .map((t) => {
              const near = closestWord(typed, t.products);
              return { ...t, fit: near ? near.d : 99, term: near && near.d <= tol ? near.word : t.word };
            })
            /* a one-edit variant that returns products is evidence enough; a
               stem is a much looser guess, so it has to land near the word */
            .filter((t) => t.kind !== 'stem' || t.fit <= tol);

          scored.sort((a, b) => a.fit - b.fit || b.products.length - a.products.length || a.rank - b.rank);
          const win = scored[0];
          if (win) {
            verdict = { term: win.term, query: words.map((w, i) => (i === target ? win.term : w)).join(' ') };
            break;
          }
        }
      }

      repairCache.set(query, verdict);
      return verdict;
    };

    /* the search page reuses this for its own empty state */
    window.Aura = window.Aura || {};
    window.Aura.repairQuery = (q) => repair(q.trim(), new AbortController().signal);

    /* ---- fetch ---- */
    let controller = null;
    let seq = 0;
    let literalFor = ''; /* query the shopper insisted on, typo and all */
    let activeFix = null;

    const fetchSuggest = async (q, signal) => {
      const url =
        `${root}search/suggest.json?q=${encodeURIComponent(q)}` +
        '&resources[type]=product,query&resources[limit]=6' +
        '&resources[options][unavailable_products]=last';
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const r = data?.resources?.results || {};
      return { products: r.products || [], queries: r.queries || [] };
    };

    const search = async (q) => {
      /* drop the in-flight request — a stale response must never overwrite a
         newer one, which is the classic type-ahead race */
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      const mine = ++seq;
      activeFix = null;
      showState('Searching…', true);
      try {
        let { products, queries } = await fetchSuggest(q, signal);
        if (mine !== seq) return; // superseded while parsing

        let typo = null;
        if (!products.length && !queries.length && literalFor !== q) {
          showState('Checking the spelling…', true);
          const fix = await repair(q, signal);
          if (mine !== seq) return;
          if (fix) {
            const retry = await fetchSuggest(fix.query, signal);
            if (mine !== seq) return;
            if (retry.products.length || retry.queries.length) {
              products = retry.products;
              queries = retry.queries;
              typo = q;
              activeFix = fix;
              q = fix.query;
            }
          }
        }
        showResults(products, queries, q, typo);
      } catch (err) {
        if (err.name === 'AbortError') return; // superseded, not a failure
        console.error('[aura] search failed', err);
        showState('Search is unavailable right now. Press Enter to search the full store.');
      }
    };

    const run = debounce(() => {
      const q = input.value.trim();
      if (clearBtn) clearBtn.hidden = !q;
      if (q.length < 2) {
        controller?.abort();
        activeFix = null;
        showIdle();
        return;
      }
      search(q);
    }, 220);

    input?.addEventListener('input', run);

    clearBtn?.addEventListener('click', () => {
      input.value = '';
      clearBtn.hidden = true;
      literalFor = '';
      activeFix = null;
      showIdle();
      input.focus();
    });

    results.addEventListener('click', (e) => {
      if (e.target.closest('[data-recent-clear]')) {
        store.set(RECENT_KEY, []);
        showIdle();
        return;
      }
      /* "search instead for …" — honour the typed words and stop repairing
         this exact query, so the shopper is never overruled twice */
      const literal = e.target.closest('[data-search-literal]');
      if (literal) {
        const raw = literal.getAttribute('data-search-literal');
        literalFor = raw;
        input.value = raw;
        search(raw);
        return;
      }
      const hit = e.target.closest('[data-search-hit]');
      if (hit) recentAdd(input.value);
    });

    /* Enter on a corrected query would otherwise land on an empty results
       page, which throws away the fix we just found */
    form?.addEventListener('submit', (e) => {
      const q = input.value.trim();
      recentAdd(q);
      if (activeFix && q && q !== activeFix.query && literalFor !== q) {
        e.preventDefault();
        window.location.href = `${root}search?q=${encodeURIComponent(activeFix.query)}`;
      }
    });

    /* ---- keyboard ---- */
    let activeIndex = -1;
    const hits = () => $$('[data-search-hit]', results);
    const highlight = (list, i) => {
      list.forEach((el, n) => el.classList.toggle('is-active', n === i));
      if (i >= 0) list[i].scrollIntoView({ block: 'nearest' });
    };

    searchOverlay.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
      const list = hits();
      if (!list.length) return;
      if (e.key === 'Enter') {
        /* Enter with nothing highlighted submits the form as normal */
        if (activeIndex < 0) return;
        e.preventDefault();
        recentAdd(input.value);
        list[activeIndex].click();
        return;
      }
      e.preventDefault();
      activeIndex =
        e.key === 'ArrowDown'
          ? (activeIndex + 1) % list.length
          : (activeIndex - 1 + list.length) % list.length;
      highlight(list, activeIndex);
    });

    /* a fresh render invalidates the highlight */
    new MutationObserver(() => { activeIndex = -1; }).observe(results, { childList: true });

    showIdle();
  }

  /* ======================================================================
     0f. "Did you mean" on the search results page

     The overlay repairs a typo before the shopper ever leaves, but a query
     typed straight into the address bar or submitted from an older page can
     still land on an empty results page. Same repair, offered as a link.
     ====================================================================== */

  const didYouMean = $('[data-search-didyoumean]');
  if (didYouMean && window.Aura?.repairQuery) {
    const typed = didYouMean.getAttribute('data-query') || '';
    window.Aura.repairQuery(typed)
      .then((fix) => {
        if (!fix) return;
        const link = document.createElement('a');
        link.href = `${window.Aura?.rootUrl || '/'}search?q=${encodeURIComponent(fix.query)}`;
        link.textContent = fix.query; /* built from typed words — set as text, never markup */
        link.style.cssText = 'font-weight:700;text-decoration:underline;text-underline-offset:3px';
        didYouMean.textContent = 'Did you mean ';
        didYouMean.append(link, '?');
      })
      .catch(() => {}); /* a failed guess just leaves the static advice in place */
  }

  /* ======================================================================
     0g. Dropdown + mega menu panels

     Pointer, keyboard and touch all reach the same open/close pair. The two
     delays matter more than they look: opening instantly makes the header
     flicker as the cursor crosses it on the way somewhere else, and closing
     instantly makes the diagonal from link to panel unwalkable.
     ====================================================================== */

  const nav = $('[data-nav]');
  if (nav) {
    const items = $$('[data-nav-item]', nav);
    const clickMode = nav.dataset.openOn === 'click';
    let openTimer, closeTimer, current = null;

    const setOpen = (item, on) => {
      item.classList.toggle('is-open', on);
      item.querySelector('.header__link--panel')?.setAttribute('aria-expanded', on ? 'true' : 'false');
    };
    const closeAll = (except) => {
      items.forEach((it) => { if (it !== except) setOpen(it, false); });
      if (current !== except) current = except || null;
    };
    const open = (item) => {
      clearTimeout(closeTimer);
      closeAll(item);
      setOpen(item, true);
      current = item;
    };
    const close = () => {
      clearTimeout(openTimer);
      closeAll(null);
      current = null;
    };

    items.forEach((item) => {
      const link = item.querySelector('.header__link--panel');

      if (!clickMode) {
        item.addEventListener('pointerenter', (e) => {
          if (e.pointerType === 'touch') return; /* touch is handled on click */
          clearTimeout(closeTimer);
          clearTimeout(openTimer);
          openTimer = setTimeout(() => open(item), 70);
        });
        item.addEventListener('pointerleave', (e) => {
          if (e.pointerType === 'touch') return;
          clearTimeout(openTimer);
          closeTimer = setTimeout(close, 180);
        });
      }

      /* Click opens in click mode, and on touch in either mode — a tap that
         followed the link straight away would make the panel unreachable on a
         phone-sized tablet. A second tap on an open item goes through. */
      link?.addEventListener('click', (e) => {
        const touch = e.pointerType === 'touch' || (e.pointerType === '' && !e.detail);
        if (!clickMode && !touch && !window.matchMedia('(hover: none)').matches) return;
        if (item.classList.contains('is-open')) return; /* let it navigate */
        e.preventDefault();
        open(item);
      });

      /* keyboard: the link is focusable, the panel's own links follow it in
         source order, so opening on focus is enough to make Tab work */
      link?.addEventListener('focus', () => open(item));
      item.addEventListener('focusout', (e) => {
        if (!item.contains(e.relatedTarget)) setOpen(item, false);
      });
      link?.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          open(item);
          item.querySelector('.nav-panel a')?.focus();
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !current) return;
      const link = current.querySelector('.header__link--panel');
      close();
      link?.focus();
    });
    document.addEventListener('click', (e) => {
      if (current && !e.target.closest('[data-nav-item]')) close();
    });
    /* a panel left hanging while the page moves under it reads as a bug */
    window.addEventListener('scroll', () => { if (current) close(); }, { passive: true });
  }

  /* ======================================================================
     0h. Auth modal

     Account links open the modal instead of navigating — but only for logged-out
     shoppers, and never on the account pages themselves, where the full forms
     are already the point of the page. Everything degrades to the real link if
     this script never runs.
     ====================================================================== */

  const authModal = $('#login-modal');
  if (authModal) {
    const tabs = $$('[data-auth-tab]', authModal);
    const tabWrap = $('.authbox__tabs', authModal);
    const title = $('[data-auth-title]', authModal);
    const sub = $('[data-auth-sub]', authModal);
    const copy = {
      signin: [window.Aura?.i18n?.signinTitle || 'Welcome back', window.Aura?.i18n?.signinSub || 'Sign in to track orders, save your wishlist and check out faster.'],
      register: [window.Aura?.i18n?.registerTitle || 'Create your account', window.Aura?.i18n?.registerSub || 'One account for orders, addresses and your saved list.'],
    };

    const showPane = (which) => {
      tabs.forEach((t) => {
        const on = t.dataset.authTab === which;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      $$('[data-auth-pane]', authModal).forEach((p) => {
        p.hidden = p.dataset.authPane !== which;
      });
      if (tabWrap) tabWrap.dataset.on = which;
      if (title) title.textContent = copy[which][0];
      if (sub) sub.textContent = copy[which][1];
    };
    tabs.forEach((t) => t.addEventListener('click', () => showPane(t.dataset.authTab)));

    /* a failed sign-in has to be re-rendered by Shopify's own login page, so
       hand it somewhere to come back to */
    const ret = $('[data-auth-return]', authModal);
    if (ret) ret.value = window.location.pathname + window.location.search;

    const onAccountPage = /^\/(account|customer_authentication)/.test(window.location.pathname);
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href*="/account"]');
      if (!link || onAccountPage) return;
      /* logged in? then this really is a link to their account */
      if (document.body.dataset.customer === 'true') return;
      if (link.closest('#login-modal')) return;
      const path = link.getAttribute('href') || '';
      if (!/\/account\/?($|\?|#)|\/account\/login|\/account\/register/.test(path)) return;
      e.preventDefault();
      showPane(/register/.test(path) ? 'register' : 'signin');
      window.Aura?.openLayer?.('login-modal');
    });
  }

  /* ======================================================================
     0i. Bundles — "buy it together"

     Ticking, unticking and switching a variant all re-price the row and the
     total. Adding sends one /cart/add.js with an items array, so the whole
     bundle lands as a single cart mutation rather than a burst of them.
     ====================================================================== */

  const initBundle = (root) => {
    if (!root || root.dataset.bundleReady) return;
    root.dataset.bundleReady = '1';

    const pct = Number(root.dataset.discount) || 0;
    const rows = $$('[data-bundle-item]', root);
    const addBtn = $('[data-bundle-add]', root);
    const elTotal = $('[data-bundle-total]', root);
    const elWas = $('[data-bundle-was]', root);
    const elSave = $('[data-bundle-save]', root);
    const elCount = $('[data-bundle-count]', root);

    const price = () => {
      let gross = 0;   /* sum of what each line costs today */
      let compare = 0; /* sum of compare-at, for the struck-through figure */
      let n = 0;
      rows.forEach((cb) => {
        if (!cb.checked || cb.disabled) return;
        n += 1;
        gross += Number(cb.dataset.price) || 0;
        compare += Number(cb.dataset.compare) || Number(cb.dataset.price) || 0;
      });
      const net = Math.round(gross * (1 - pct / 100));
      /* the struck price is whichever "before" is genuinely higher — a bundle
         of already-discounted items should not advertise a saving twice */
      const before = Math.max(compare, gross);
      const saved = before - net;

      if (elCount) elCount.textContent = `${n} item${n === 1 ? '' : 's'}`;
      if (elTotal) elTotal.textContent = n ? money(net) : '—';
      if (elWas) {
        elWas.hidden = !(n && saved > 0);
        elWas.textContent = money(before);
      }
      if (elSave) {
        elSave.hidden = !(n && saved > 0);
        elSave.textContent = `You save ${money(saved)}`;
      }
      if (addBtn) addBtn.disabled = n === 0;
    };

    rows.forEach((cb) => {
      cb.addEventListener('change', () => {
        /* the lead product is the page's own — untick it and the row is
           still shown, but it stops counting toward the bundle */
        cb.closest('.bundle-item')?.classList.toggle('is-off', !cb.checked);
        price();
      });
    });

    $$('[data-bundle-variant]', root).forEach((sel) => {
      /* the select lives inside the label, so a click would toggle the box */
      sel.addEventListener('click', (e) => e.preventDefault());
      sel.addEventListener('mousedown', (e) => e.stopPropagation());
      sel.addEventListener('change', (e) => {
        e.stopPropagation();
        const opt = sel.options[sel.selectedIndex];
        const label = sel.closest('.bundle-item');
        const cb = label?.querySelector('[data-bundle-item]');
        if (!cb) return;
        cb.dataset.variant = opt.value;
        cb.dataset.price = opt.dataset.price || '0';
        cb.dataset.compare = opt.dataset.compare || opt.dataset.price || '0';
        const out = Number(opt.dataset.price);
        const was = Number(opt.dataset.compare);
        const cell = label.querySelector('[data-bundle-price]');
        if (cell) {
          cell.textContent = money(out);
          if (was > out) cell.insertAdjacentHTML('beforeend', `<s>${money(was)}</s>`);
        }
        price();
      });
    });

    addBtn?.addEventListener('click', async () => {
      const items = rows
        .filter((cb) => cb.checked && !cb.disabled)
        .map((cb) => ({ id: Number(cb.dataset.variant), quantity: 1 }));
      if (!items.length) return;
      addBtn.classList.add('is-busy');
      addBtn.setAttribute('aria-busy', 'true');
      try {
        await window.Aura?.addToCart?.({ items });
      } finally {
        addBtn.classList.remove('is-busy');
        addBtn.removeAttribute('aria-busy');
      }
    });

    price();
  };
  $$('[data-bundle]').forEach(initBundle);
  document.addEventListener('shopify:section:load', (e) => {
    $$('[data-bundle]', e.target).forEach(initBundle);
  });

  /* ======================================================================
     0j. Tabs, personalisation fields, ask-a-question
     ====================================================================== */

  /* --- tab strips (PDP info panels) --- */
  $$('[data-tabs]').forEach((wrap) => {
    const tabs = $$('[data-tab]', wrap);
    const panels = $$('[data-tabpanel]', wrap);
    const ink = $('.pdp-tabs__ink', wrap);
    if (!tabs.length) return;

    const moveInk = () => {
      const on = wrap.querySelector('[data-tab].is-active');
      if (!ink || !on) return;
      /* offsetLeft is relative to the strip, which is the ink's own parent, so
         a sideways-scrolled strip still lines up */
      ink.style.width = `${on.offsetWidth}px`;
      ink.style.transform = `translateX(${on.offsetLeft}px)`;
    };

    const select = (tab) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      panels.forEach((p) => { p.hidden = p.id !== tab.getAttribute('aria-controls'); });
      moveInk();
    };

    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = tabs[(i + step + tabs.length) % tabs.length];
        next.focus();
        select(next);
      });
    });

    /* the strip is laid out by then, and a resize re-measures it */
    requestAnimationFrame(moveInk);
    window.addEventListener('resize', debounce(moveInk, 120));
    /* fonts landing late shift the tab widths under the ink */
    document.fonts?.ready.then(moveInk).catch(() => {});
  });

  /* --- personalisation character counters --- */
  $$('[data-personalize-count]').forEach((input) => {
    const counter = input.closest('.field')?.querySelector('[data-personalize-counter]');
    if (!counter) return;
    const max = input.getAttribute('maxlength');
    const paint = () => { counter.textContent = `${input.value.length} / ${max}`; };
    input.addEventListener('input', paint);
    paint();
  });

  /* --- ask a question: append the product to the message on submit --- */
  const askForm = $('#askq-form');
  if (askForm) {
    askForm.addEventListener('submit', () => {
      const body = askForm.querySelector('[name="contact[body]"]');
      const ctx = askForm.querySelector('[data-askq-context]');
      if (!body || !ctx || !ctx.value) return;
      /* guard against a resubmit after a failed post doubling the footer */
      if (body.value.includes(ctx.value)) return;
      body.value = `${body.value}\n\n— About: ${ctx.value}`;
    });
    /* Shopify redirects back after a contact post; reopen so the shopper sees
       the confirmation instead of landing on a silently unchanged page */
    if (/[?&]contact_posted=true/.test(window.location.search)) {
      window.Aura?.openLayer?.('ask-question-modal');
    }
  }

  /* ======================================================================
     0k. Gift wrapping

     Delegated, because the cart drawer replaces its own markup on every change
     and a bound listener would not survive the first tick.

     Adding always uses the drawer-free path: the shopper is already looking at
     the cart, so re-opening it over itself is noise. Removing goes through
     /cart/change.js with the line key, which is stable across quantity edits in
     a way the line index is not.
     ====================================================================== */

  let wrapBusy = false;
  document.addEventListener('change', async (e) => {
    const box = e.target.closest('[data-gift-wrap-toggle]');
    if (!box || wrapBusy) return;
    wrapBusy = true;
    const row = box.closest('[data-gift-wrap]');
    row?.classList.add('is-busy');
    const wanted = box.checked;

    try {
      if (wanted) {
        await fetch('/cart/add.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ items: [{ id: Number(box.dataset.variant), quantity: 1 }] }),
        });
      } else {
        const key = box.dataset.key;
        if (!key) throw new Error('no line key');
        await fetch('/cart/change.js', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ id: key, quantity: 0 }),
        });
      }
      /* the cart page renders its totals server-side, so it has to reload;
         the drawer can just re-render itself in place */
      if (document.body.dataset.template === 'cart') {
        window.location.reload();
        return;
      }
      await window.Aura?.refreshCartUI?.(false);
    } catch {
      box.checked = !wanted; /* put the tick back where the cart actually is */
      toast('Could not update gift wrapping.');
    } finally {
      wrapBusy = false;
      row?.classList.remove('is-busy');
    }
  });

  /* ======================================================================
     0l. Video lightbox

     The embed is built at open time and destroyed at close — leaving a paused
     YouTube iframe in the DOM keeps a third-party frame alive and phoning home
     for the rest of the session.
     ====================================================================== */

  const videoTriggers = $$('[data-video-open]');
  if (videoTriggers.length) {
    let box = null;

    /* Accepts every shape people actually paste: watch?v=, youtu.be/, /embed/,
       /shorts/, and a bare vimeo id path. Anything unrecognised is left alone
       and used as-is, which at worst shows the provider's own error. */
    const embedUrl = (raw, autoplay) => {
      const auto = autoplay ? 1 : 0;
      const yt = raw.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
      if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=${auto}&rel=0&playsinline=1`;
      const vm = raw.match(/vimeo\.com\/(?:video\/)?(\d+)/);
      if (vm) return `https://player.vimeo.com/video/${vm[1]}?autoplay=${auto}&dnt=1`;
      if (/^[\w-]{6,}$/.test(raw)) return `https://www.youtube-nocookie.com/embed/${raw}?autoplay=${auto}&rel=0&playsinline=1`;
      return raw;
    };

    const close = () => {
      if (!box) return;
      box.classList.remove('is-open');
      /* wipe the frame first so audio stops the instant it is asked to */
      const stage = $('.vbox__stage', box);
      if (stage) stage.innerHTML = '';
      window.Aura?.unlockScroll?.(true);
      setTimeout(() => { box?.remove(); box = null; }, 260);
    };

    const open = (trigger) => {
      const autoplay = trigger.dataset.autoplay !== 'false' && !reduced();
      box = document.createElement('div');
      box.className = 'vbox';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', trigger.getAttribute('aria-label') || 'Video');
      box.innerHTML =
        '<div class="vbox__scrim" data-video-close></div>' +
        '<div class="vbox__inner"><button class="vbox__close" type="button" data-video-close aria-label="Close video">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="18" height="18"><path d="M6 6l12 12M18 6 6 18"/></svg>' +
        '</button><div class="vbox__stage"></div></div>';
      document.body.appendChild(box);

      const stage = $('.vbox__stage', box);
      const kind = trigger.dataset.kind;

      if (kind === 'file') {
        const tpl = trigger.closest('[data-video-embed]')?.querySelector('[data-video-source]');
        if (tpl) {
          stage.appendChild(tpl.content.cloneNode(true));
          const v = stage.querySelector('video');
          if (v && autoplay) v.play().catch(() => {}); /* a blocked autoplay just leaves the controls */
        }
      } else {
        const frame = document.createElement('iframe');
        frame.src = embedUrl(trigger.dataset.src || '', autoplay);
        frame.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';
        frame.allowFullscreen = true;
        frame.loading = 'eager';
        frame.title = trigger.getAttribute('aria-label') || 'Video';
        stage.appendChild(frame);
      }

      window.Aura?.lockScroll?.();
      requestAnimationFrame(() => box.classList.add('is-open'));
      $('.vbox__close', box)?.focus({ preventScroll: true });
    };

    videoTriggers.forEach((t) => t.addEventListener('click', () => open(t)));
    document.addEventListener('click', (e) => { if (e.target.closest('[data-video-close]')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) close(); });
  }

  /* ======================================================================
     0m. Auto-opening popups (promo) + copy-to-clipboard codes

     Three triggers, first one wins. Scroll depth is the interesting one: a
     visitor half way down a page is a different person from one who has just
     landed, and a timer cannot tell them apart.
     ====================================================================== */

  $$('[data-autopop]').forEach((pop) => {
    const key = pop.dataset.key || 'aura:pop';
    const days = parseInt(pop.dataset.rememberDays || '7', 10);
    const seenAt = store.get(key, 0);
    const expired = !seenAt || Date.now() - seenAt > days * 86400000;
    const mobileOk = pop.dataset.mobile === 'true' || !window.matchMedia('(max-width: 749px)').matches;
    const inEditor = window.Shopify && window.Shopify.designMode;

    const remember = () => store.set(key, Date.now());
    pop.addEventListener('click', (e) => { if (e.target.closest('[data-drawer-close]')) remember(); });
    /* following the offer counts as answering it */
    pop.querySelector('.btn--lime')?.addEventListener('click', remember);

    if (!expired || !mobileOk || inEditor) return;

    let fired = false;
    const open = () => {
      /* never stack over another layer — two modals on a first visit is how
         stores get closed */
      if (fired || $('.modal.is-open') || $('.drawer.is-open')) return;
      fired = true;
      remember();
      window.Aura?.openLayer?.(pop.dataset.modalId || pop.id);
    };

    const delay = parseInt(pop.dataset.delay || '0', 10);
    if (delay > 0) setTimeout(open, delay);

    const depth = parseInt(pop.dataset.scroll || '0', 10);
    if (depth > 0) {
      const onScroll = () => {
        if (fired) { window.removeEventListener('scroll', onScroll); return; }
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (max <= 0) return;
        if ((window.scrollY / max) * 100 >= depth) open();
      };
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    if (pop.dataset.exitIntent === 'true' && !window.matchMedia('(pointer: coarse)').matches) {
      document.addEventListener('mouseout', (e) => {
        if (!e.relatedTarget && e.clientY <= 0) open();
      });
    }
  });

  /* copy a discount code, confirming in place rather than with a toast — the
     modal is already what the eye is on */
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy-code]');
    if (!btn) return;
    const code = btn.dataset.copyCode || '';
    const hint = $('[data-copy-hint]', btn);
    const say = (msg) => {
      if (!hint) return;
      hint.textContent = msg;
      btn.classList.add('is-copied');
      setTimeout(() => { hint.textContent = 'Tap to copy'; btn.classList.remove('is-copied'); }, 2400);
    };
    try {
      await navigator.clipboard.writeText(code);
      say('Copied');
    } catch {
      /* clipboard needs a secure context and permission; selecting the text
         still lets the shopper copy it themselves */
      const value = $('[data-copy-value]', btn);
      if (value) {
        const range = document.createRange();
        range.selectNodeContents(value);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
      say('Press Ctrl+C');
    }
  });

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

  /* One renderer for the tray and the full page, so the two can never disagree
     about what a comparison looks like. */
  const renderCompare = async (body, handles) => {
    if (!body) return;
    body.innerHTML = '<div class="modal__loading"><div class="spinner"></div></div>';
    const products = await fetchProducts(handles);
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
  };

  $('[data-compare-open]')?.addEventListener('click', () => {
    window.Aura?.openLayer('compare-drawer');
    renderCompare($('[data-compare-body]'), cpRead());
  });

  /* ---- full compare page ----
     A comparison worth having is worth sending to someone, so the page reads
     ?items= first and only falls back to this browser's own list. That also
     makes the link survive a device change, which localStorage never can. */
  const cpPage = $('[data-compare-page]');
  if (cpPage) {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = (params.get('items') || '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    const handles = fromUrl.length ? fromUrl : cpRead();
    const shareRow = $('[data-compare-share]', cpPage);

    renderCompare($('[data-compare-page-body]', cpPage), handles);

    if (!handles.length) {
      shareRow?.setAttribute('hidden', '');
    } else if (shareRow) {
      const url = `${window.location.origin}${window.location.pathname}?items=${handles.join(',')}`;
      const field = $('[data-compare-share-url]', shareRow);
      if (field) field.value = url;
      $('[data-compare-share-copy]', shareRow)?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          field?.select(); /* no clipboard permission — let them copy it by hand */
        }
        btn.classList.add('is-done');
        setTimeout(() => btn.classList.remove('is-done'), 2000);
      });
    }

    /* viewing someone else's link should not silently rewrite your own list */
    $('[data-compare-page-clear]', cpPage)?.addEventListener('click', () => {
      cpWrite([]);
      window.location.href = window.location.pathname;
    });
  }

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

    /* Hidden slides ship their artwork deferred (data-src/data-srcset, no
       live src) so three eager banners don't all compete for the first-load
       pipe on slow mobile. Materialize a slide's artwork before it shows,
       and sweep the rest in once the page has loaded, so the 6s autoplay
       always has its image ready. Sources first, then the img src, so the
       <picture> picks the right candidate the moment it activates. */
    const materialize = (slide) => {
      slide.querySelectorAll('source[data-srcset]').forEach((s) => {
        s.setAttribute('srcset', s.dataset.srcset);
        s.removeAttribute('data-srcset');
      });
      slide.querySelectorAll('img[data-src]').forEach((img) => {
        if (img.dataset.srcset) img.setAttribute('srcset', img.dataset.srcset);
        img.setAttribute('src', img.dataset.src);
        img.removeAttribute('data-src');
        img.removeAttribute('data-srcset');
      });
    };

    if (document.readyState === 'complete') {
      slides.forEach(materialize);
    } else {
      window.addEventListener('load', () => slides.forEach(materialize));
    }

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
      /* Inert at the same moment: the outgoing slide stays painted (and
         visible) for the rest of its transition, so without this its CTA
         would still be focusable inside an aria-hidden subtree — the
         failure the desktop Accessibility / Agentic audits flag. */
      current.inert = true;
      /* let the outgoing slide finish fading before it stops painting */
      leaveTimer = setTimeout(() => current.classList.remove('is-leaving'), duration + 40);

      index = next;
      /* the incoming slide's artwork may still be deferred — give it a live
         src before it fades in, so a fast first advance never shows an
         empty panel */
      materialize(slides[index]);
      slides[index].classList.add('is-active');
      slides[index].removeAttribute('aria-hidden');
      slides[index].inert = false;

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
        ? (window.Aura?.i18n?.shipsTomorrow || `Ordered now, this ships tomorrow morning`)
        : (window.Aura?.i18n?.cutoffToday || `Order within today's %CUTOFF%:00 cut-off for same-day dispatch`).replace('%CUTOFF%', cutoff);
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
        <button type="button" class="lightbox__nav lightbox__nav--prev" aria-label="Previous image">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>
        </button>
        <img class="lightbox__img" src="${imgs[index]}" alt="">
        <button type="button" class="lightbox__nav lightbox__nav--next" aria-label="Next image">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>
        </button>
        <div class="lightbox__count num">${index + 1} / ${imgs.length}</div>`;
      document.body.appendChild(box);
      window.Aura?.lockScroll?.();
      requestAnimationFrame(() => box.classList.add('is-open'));

      /* paging here is arrow-key fast, so the neighbours are fetched and
         decoded ahead of the shopper rather than on demand */
      const warm = (i) => {
        const url = imgs[(i + imgs.length) % imgs.length];
        if (!url) return;
        const im = new Image();
        im.decoding = 'async';
        im.src = url;
      };
      const paint = () => {
        const img = $('.lightbox__img', box);
        const url = imgs[index];
        const pre = new Image();
        pre.decoding = 'async';
        pre.src = url;
        /* hold the current frame until the next one can be shown in one paint */
        const apply = () => { if (imgs[index] === url) img.src = url; };
        (pre.decode ? pre.decode() : Promise.reject()).then(apply, apply);
        $('.lightbox__count', box).textContent = `${index + 1} / ${imgs.length}`;
        warm(index + 1);
        warm(index - 1);
      };
      warm(index + 1);
      warm(index - 1);
      const go = (step) => { index = (index + step + imgs.length) % imgs.length; paint(); };
      const close = () => {
        box.classList.remove('is-open');
        window.Aura?.unlockScroll?.();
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

    mainWrap?.addEventListener('click', (e) => {
      /* the paging arrows and the share trigger sit on top of the image */
      if (e.target.closest('button')) return;
      const active = $('[data-gallery-thumb].is-active', lightboxHost);
      const list = $$('[data-gallery-thumb]', lightboxHost);
      openLightbox(active ? list.indexOf(active) : 0);
    });
  }

  /* ======================================================================
     11b. Share dialog
     ====================================================================== */

  const shareModal = $('#share-modal');
  if (shareModal) {
    const urlField = $('[data-share-url]', shareModal);
    const copyBtn = $('[data-share-copy]', shareModal);
    const copyLabel = copyBtn && $('[data-copy-label]', copyBtn);
    const nativeBtn = $('[data-share-native]', shareModal);

    /* The address bar is the source of truth: it carries the variant the
       shopper is actually looking at, and the domain they actually reached us
       on. Campaign params are noise in a link about to be handed to a friend —
       worse, they would credit the friend's visit to the wrong source. */
    const NOISE = /^(utm_|fbclid|gclid|gbraid|wbraid|msclkid|mc_|_ga|igsh|si$)/i;
    const shareUrl = () => {
      try {
        const u = new URL(window.location.href);
        [...u.searchParams.keys()].forEach((k) => { if (NOISE.test(k)) u.searchParams.delete(k); });
        u.hash = '';
        return u.toString();
      } catch {
        return window.location.href;
      }
    };
    const shareTitle = () => shareModal.dataset.shareTitle || document.title;

    /* image_url hands back a root- or protocol-relative path; Pinterest needs
       somewhere it can actually fetch the pin from */
    const shareImage = () => {
      const raw = shareModal.dataset.shareImage;
      if (!raw) return '';
      try { return new URL(raw, window.location.href).toString(); } catch { return ''; }
    };

    const NETWORKS = {
      whatsapp: (u, t) => `https://wa.me/?text=${encodeURIComponent(`${t}\n${u}`)}`,
      facebook: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`,
      x: (u, t) => `https://twitter.com/intent/tweet?url=${encodeURIComponent(u)}&text=${encodeURIComponent(t)}`,
      telegram: (u, t) => `https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(t)}`,
      email: (u, t) => `mailto:?subject=${encodeURIComponent(t)}&body=${encodeURIComponent(`${t}\n\n${u}`)}`,
      pinterest: (u, t, img) =>
        `https://pinterest.com/pin/create/button/?url=${encodeURIComponent(u)}&description=${encodeURIComponent(t)}` +
        (img ? `&media=${encodeURIComponent(img)}` : ''),
    };

    let copyTimer;
    const resetCopy = () => {
      clearTimeout(copyTimer);
      copyBtn?.classList.remove('is-done');
      if (copyLabel) copyLabel.textContent = window.Aura?.i18n?.copy || 'Copy';
    };

    /* rebuilt on every open, so a cached page can never hand out a stale link */
    const sync = () => {
      const url = shareUrl();
      const title = shareTitle();
      const image = shareImage();
      if (urlField) urlField.value = url;
      $$('[data-share-net]', shareModal).forEach((a) => {
        const build = NETWORKS[a.dataset.shareNet];
        if (build) a.href = build(url, title, image);
      });
      if (nativeBtn) nativeBtn.hidden = !navigator.share;
      resetCopy();
    };

    /* aura.js owns opening, so watch the class rather than the trigger — that
       way the dialog is correct however it was opened */
    new MutationObserver(() => { if (shareModal.classList.contains('is-open')) sync(); })
      .observe(shareModal, { attributes: true, attributeFilter: ['class'] });
    sync();

    /* navigator.clipboard needs a secure context and a recent browser; the
       textarea path is what still works on plain http and older Safari */
    const copyText = async (text) => {
      if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(text); return true; } catch {}
      }
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch {}
      ta.remove();
      return ok;
    };

    copyBtn?.addEventListener('click', async () => {
      const ok = await copyText(urlField?.value || shareUrl());
      if (!ok) {
        /* nothing left but to leave it selected for a manual ⌘/Ctrl + C */
        urlField?.focus();
        urlField?.select();
        toast('Press Ctrl / ⌘ + C to copy the link.');
        return;
      }
      copyBtn.classList.add('is-done');
      if (copyLabel) copyLabel.textContent = window.Aura?.i18n?.copied || 'Copied';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(resetCopy, 2200);
    });

    urlField?.addEventListener('focus', () => urlField.select());

    nativeBtn?.addEventListener('click', async () => {
      try {
        await navigator.share({ title: shareTitle(), url: shareUrl() });
      } catch (err) {
        /* dismissing the OS sheet is a choice, not a failure */
        if (err.name !== 'AbortError') toast('Sharing was not available.');
      }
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
    /* re-rendered markup (cart drawer, quick view) brings untagged accordions */
    initAccordions();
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

/* Language picker: delegated click toggle (survives section re-renders),
   Esc / click-outside close, arrow keys, opens upward near viewport bottom */
(() => {
  const SEL = '[data-lang-switch]';
  const place = (d) => {
    const p = d.querySelector('.lang-switch__panel'); if (!p) return;
    const r = d.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < (p.offsetHeight || 120) + 16;
    d.classList.toggle('is-up', up);
  };
  const setOpen = (d, open) => {
    if (open) document.querySelectorAll(SEL).forEach((o) => { if (o !== d && o.open) setOpen(o, false); });
    d.open = open;
    d.querySelector('summary')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) place(d);
  };
  document.addEventListener('click', (e) => {
    const sum = e.target.closest(SEL + ' > summary');
    if (sum) {
      e.preventDefault(); e.stopPropagation();
      const d = sum.parentElement; setOpen(d, !d.open);
      if (d.open && e.detail === 0) (d.querySelector('.lang-switch__opt.is-current') || d.querySelector('.lang-switch__opt'))?.focus();
      return;
    }
    document.querySelectorAll(SEL).forEach((d) => { if (d.open && !d.contains(e.target)) setOpen(d, false); });
  }, true);
  document.addEventListener('keydown', (e) => {
    const d = e.target.closest?.(SEL); if (!d || !d.open) return;
    const btn = d.querySelector('summary');
    if (e.key === 'Escape') { setOpen(d, false); btn.focus(); e.preventDefault(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = Array.from(d.querySelectorAll('.lang-switch__opt')); const i = list.indexOf(document.activeElement);
      const n = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[n].focus(); e.preventDefault();
    }
  });
})();
