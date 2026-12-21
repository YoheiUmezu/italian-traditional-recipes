# DESIGN — Dizionario di cucina

Derived from the shipped build (web/src/styles.css). World: a printed Italian culinary dictionary, read in a warm kitchen.

- **Palette:** parchment `#f4ecdb` (page), raised paper `#fbf6ea` (cards), espresso ink `#2a1b12`, terracotta `#a8461f` (selection, step numerals, Italian titles), olive `#556030` (match bar, "have" state, notes panel). Rules/hairlines `#cdbd96`. No gradients, no purple.
- **Type:** Cormorant Garamond (self-hosted, variable; italic for all Italian terms) + Japanese mincho (`--serif-ja`) for headings, system Japanese gothic for body. Tabular numerals for counts and rates.
- **Surfaces:** one raised card per dish (no nesting); expanded detail is an inline panel using hairline-separated rows; `代替・補足メモ` is a dashed olive-tinted full box, visually distinct from the traditional steps.
- **Components:** pill chips with ingredient thumbnails (terracotta = selected, olive-wash = picked in browser, dashed terracotta = missing), double-rule masthead, authenticity badge with five dots plus text.
- **Motion:** one authored moment — the match bar fills on render; detail expansion eases via grid-rows; both respect `prefers-reduced-motion`.
- **Responsive:** two-column ≥1020px (sticky pantry); single column below; ≥44px tap targets; filters and category browser collapse on mobile.
