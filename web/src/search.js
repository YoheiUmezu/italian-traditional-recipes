// Pure search / match / sort logic (no DOM) — unit-tested in tests/web-search.test.mjs.

/** Fold for matching: NFKC, lowercase, strip accents, hiragana→katakana, drop middle dots, collapse spaces. */
export function fold(input) {
  let s = String(input ?? '').normalize('NFKC').toLowerCase();
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
  s = s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  s = s.replace(/-/g, ' ').replace(/[’`´]/g, "'").replace(/[・･·]/g, '');
  return s.replace(/[\s　]+/g, ' ').trim();
}

/** Build the autocomplete index from ingredients.json (label_ja, label_it, canonical, every alias). */
export function buildIndex(ingredients) {
  return Object.entries(ingredients).map(([canonical, i]) => ({
    canonical,
    fields: [
      { text: fold(i.label_ja), raw: i.label_ja, kind: 'ja' },
      { text: fold(i.label_it), raw: i.label_it, kind: 'it' },
      { text: fold(canonical.replace(/-/g, ' ')), raw: canonical, kind: 'canonical' },
      ...i.aliases.map((a) => ({ text: fold(a), raw: a, kind: 'alias' })),
    ],
  }));
}

/** Ranked suggestions: exact (0) < prefix (1) < word-prefix (2) < substring (3). Returns [{canonical, hit, rank}]. */
export function suggest(index, query, exclude = new Set(), limit = 8) {
  const q = fold(query);
  if (!q) return [];
  const out = [];
  for (const entry of index) {
    if (exclude.has(entry.canonical)) continue;
    let best = null;
    for (const f of entry.fields) {
      let rank = null;
      if (f.text === q) rank = 0;
      else if (f.text.startsWith(q)) rank = 1;
      else if (f.text.split(' ').some((w) => w.startsWith(q))) rank = 2;
      else if (q.length >= 2 && f.text.includes(q)) rank = 3;
      if (rank !== null && (!best || rank < best.rank)) best = { rank, hit: f };
    }
    if (best) out.push({ canonical: entry.canonical, rank: best.rank, hit: best.hit });
  }
  out.sort((a, b) => a.rank - b.rank || (a.canonical < b.canonical ? -1 : 1));
  return out.slice(0, limit);
}

/**
 * Match every recipe against the selected ingredient set.
 * rate = matchedRequired / totalRequired ; missing = required ingredients not selected.
 */
export function matchRecipes(recipes, selected, { region = '', category = '' } = {}) {
  const out = [];
  for (const recipe of recipes) {
    if (region && recipe.region !== region) continue;
    if (category && recipe.category !== category) continue;
    const required = recipe.ingredients.filter((i) => i.required);
    const optional = recipe.ingredients.filter((i) => !i.required);
    const missing = required.filter((i) => !selected.has(i.canonical)).map((i) => i.canonical);
    const matchedRequired = required.length - missing.length;
    const matchedOptional = optional.filter((i) => selected.has(i.canonical)).length;
    const touches = recipe.ingredients.some((i) => selected.has(i.canonical));
    out.push({
      recipe, matchedRequired, totalRequired: required.length, missing, matchedOptional, totalOptional: optional.length,
      rate: required.length ? matchedRequired / required.length : 0, touches,
    });
  }
  // With a selection, hide dishes sharing no ingredient at all.
  return selected.size ? out.filter((m) => m.touches) : out;
}

export const SORTS = {
  match: '一致率が高い順',
  missing: '不足が少ない順',
  authenticity: '伝統度が高い順',
  name: 'イタリア語名順',
};

export function sortResults(list, sort) {
  const byName = (a, b) => a.recipe.title_it.localeCompare(b.recipe.title_it, 'it');
  const cmp = {
    match: (a, b) => b.rate - a.rate || a.missing.length - b.missing.length || b.recipe.authenticity_score - a.recipe.authenticity_score || byName(a, b),
    missing: (a, b) => a.missing.length - b.missing.length || b.rate - a.rate || b.recipe.authenticity_score - a.recipe.authenticity_score || byName(a, b),
    authenticity: (a, b) => b.recipe.authenticity_score - a.recipe.authenticity_score || b.rate - a.rate || a.missing.length - b.missing.length || byName(a, b),
    name: byName,
  }[sort] ?? byName;
  return [...list].sort(cmp);
}

/** Image URL resolution (§5.3): R2_BASE_URL + "/" + image_key, plus the ordered fallback chain. */
export function imageChain(base, key, category) {
  const b = String(base ?? '').replace(/\/+$/, '');
  return [`${b}/${key}`, `${b}/fallbacks/${category}.webp`, `${b}/fallbacks/recipe.webp`];
}
