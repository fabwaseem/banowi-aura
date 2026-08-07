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

## JS (`assets/aura.js`, no dependencies)

- AJAX cart: quick add, PDP add, drawer re-render via section rendering API,
  line qty/remove, count badges, toasts
- Drawers (cart, mobile menu) with scrim, ESC, focus restore
- Variant picker (radio pills → price/id/URL/media sync)
- PDP gallery, collection filter auto-submit, sort, scroll reveal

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

Then assign menus (main-menu, footer), a logo, and hero/side-card images in the
theme editor.
