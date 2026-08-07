# Aura — Banowi's custom Shopify theme

A from-scratch Online Store 2.0 theme with one design language everywhere:
**sage-porcelain canvas, white bento cards, ink pills, lime highlight, cobalt pop,
arrow-in-circle motifs.**

## Design system

Everything lives in `assets/aura.css`, driven by CSS custom properties that are
set from theme settings in `layout/theme.liquid`:

| Token | Default | Role |
| --- | --- | --- |
| `--canvas` | `#eef0e8` | Page background (soft sage porcelain) |
| `--surface` | `#ffffff` | Cards, header pill, footer |
| `--tile` | `#f5f6f1` | Media tiles inside cards |
| `--ink` | `#101418` | Text, primary buttons |
| `--ink-2` | `#5c6470` | Secondary text |
| `--hairline` | `#e3e5dc` | Borders |
| `--lime` | `#d8f14e` | Highlight chips, hero CTA, marquee variant |
| `--pop` | `#3567f6` | Cart badge, focus rings, small accents |
| `--sale` | `#e05426` | Sale prices/badges |

Radii: 28px cards / 18px tiles / full pills. Shadows are ink-tinted with a single
light source. Motion: 240ms ease + spring for presses; everything honors
`prefers-reduced-motion`.

Primitives (use these when adding sections): `.card`, `.tile`, `.chip`, `.btn`
(+ `--lime/--outline/--ghost/--lg/--full`), `.icon-btn`, `.arrow-btn`, `.cta`,
`.pill-form`, `.qty`, `.badge`, `.sec-head`, `.product-grid`, `.pcard`.

## JS (no dependencies)

`assets/aura.js` — the core:

- AJAX cart: quick add, PDP add, drawer re-render via section rendering API,
  line qty/remove, count badges, toasts
- Drawers (cart, mobile menu) with scrim, ESC, focus restore
- Variant picker (radio pills → price/id/URL/media sync)
- PDP gallery, collection filter auto-submit, sort, scroll reveal

`assets/aura-plus.js` + `assets/aura-plus.css` — the feature layer (loads after
the core and reuses `window.Aura`): WhatsApp, wishlist, compare, quantity
breaks, countdowns, social proof, newsletter popup, delivery estimate, card
swatches, PDP lightbox, cart note, floating-stack layout.

## WhatsApp

Configured in **Theme settings → WhatsApp** (number, default message, per-surface
labels). Every surface builds a `wa.me` link with the message already typed:

| Surface | Message |
| --- | --- |
| Floating bubble (`snippets/whatsapp-float.liquid`) | Context-aware per page type, plus up to three quick-reply chips |
| Product button (`snippets/whatsapp-order-btn.liquid`) | Title, variant, price, quantity, link — rebuilt live on every variant/qty change |
| Cart button (`snippets/whatsapp-cart-btn.liquid`) | Every line itemised with quantities, subtotal and cart link |
| WhatsApp CTA section (`sections/whatsapp-cta.liquid`) | Editor-written message, optionally appended with page context |
| Out-of-stock notify, wishlist share, FAQ help card, footer, mobile dock, announcement bar | Purpose-specific messages |

The product template is token-based — `[title] [price] [qty] [url]` — so the
wording is editable without touching Liquid.

## Feature layer

- **Wishlist** — heart on cards and PDP, saved to `localStorage`, header/dock
  counters, `/pages/wishlist` (use the `page.wishlist` template), share the whole
  list on WhatsApp. No customer account needed.
- **Compare** — up to four products, sticky tray, side-by-side table whose rows
  are derived from the options the selected products actually have.
- **Quantity breaks** — buy-more-save-more tiers as PDP blocks. Merchandising
  only: pair each tier with a matching Shopify automatic discount.
- **Stock meter** — renders only when Shopify tracks the variant's inventory, so
  it never invents scarcity. Sold-out variants get a WhatsApp notify link.
- **Delivery estimate** — real dates computed in the browser from the shopper's
  clock, with a same-day dispatch cut-off and Sundays skipped.
- **Social proof popups** — rotate real catalogue products only (title, image,
  price). No invented names, cities or purchase events.
- **Newsletter popup** — timer + exit intent, remembered per browser.
- **Announcement bar** — rotating messages with an optional live countdown.
- **Card swatches** — reads the Color/Colour/Shade option (preferring admin
  swatch colours) and swaps the card image on hover.
- **PDP lightbox** — cursor-tracked zoom on desktop, full-bleed viewer with
  keyboard paging.
- **Cart** — order note, in-drawer upsell, free-shipping bar on the cart page.
- **Sections** — Trust bar, FAQ (with `FAQPage` structured data), Lookbook with
  shoppable hotspots, Goes-well-with (complementary recommendations).

Floating elements (bubble, back-to-top, compare tray, popups, dock, sticky ATC)
each publish their height into a shared `--float-*` stack so they never overlap.

## Templates

Home (bento hero, category pills, featured collections, editorial duo,
testimonials, newsletter) · collection (filters/sort/pagination) · product ·
cart (page + drawer) · search · list-collections · page / about / FAQ /
contact (with form) · blog + article (with comments) · 404 · password ·
gift card · full classic customer suite (login, register, account, order,
addresses, reset, activate).

The store currently uses Shopify **new customer accounts**, so the classic
customer templates are dormant fallbacks.

## Develop

```bash
shopify theme dev --path .
```

## Publish

```bash
shopify theme push --path . --unpublished --theme "Aura"
```

Then in the theme editor:

1. Assign menus (main-menu, footer), a logo, and hero/side-card/lookbook images.
2. Set the WhatsApp number in **Theme settings → WhatsApp**.
3. Create a page with the handle `wishlist` and give it the **Wishlist**
   template, so the header and dock hearts have somewhere to go.
4. Pick a collection for **Social proof popups** and the cart-drawer upsell.
5. Optional: create a `size-guide` page and enter its handle in the product
   section settings.
