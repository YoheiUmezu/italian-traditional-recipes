// FR-04: strict validation. Pure functions → arrays of { code, where, message }.
import { leaksAlternative } from './steps.mjs';

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const RECIPE_IMAGE_RE = /^recipes\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/;
export const INGREDIENT_IMAGE_RE = /^ingredients\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/;
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

export function validateDictionary(dictionary, categories, collisions = []) {
  const errs = [];
  for (const c of collisions) errs.push({ code: 'ALIAS_COLLISION', where: c.key, message: `alias "${c.key}" claimed by ${c.a} and ${c.b}` });
  for (const [canonical, e] of Object.entries(dictionary)) {
    if (!SLUG_RE.test(canonical)) errs.push({ code: 'BAD_CANONICAL', where: canonical, message: 'canonical must be kebab-case ascii' });
    for (const f of ['label_ja', 'label_it', 'category']) if (!nonEmpty(e[f])) errs.push({ code: 'MISSING_FIELD', where: `ingredient:${canonical}`, message: `missing ${f}` });
    if (!Array.isArray(e.aliases)) errs.push({ code: 'MISSING_FIELD', where: `ingredient:${canonical}`, message: 'aliases must be an array' });
    if (categories && e.category && !categories.ingredient_categories[e.category]) errs.push({ code: 'BAD_CATEGORY', where: `ingredient:${canonical}`, message: `unknown ingredient category ${e.category}` });
    const key = e.image_key ?? `ingredients/${canonical}.webp`;
    if (!INGREDIENT_IMAGE_RE.test(key)) errs.push({ code: 'BAD_IMAGE_KEY', where: `ingredient:${canonical}`, message: `image_key ${key}` });
  }
  return errs;
}

/** Validate normalized recipes against the registered dictionary. */
export function validateRecipes(recipes, dictionary, categories) {
  const errs = [];
  const seen = new Map();
  for (const r of recipes) {
    const w = `recipe:${r.slug ?? '(no slug)'}`;
    if (!nonEmpty(r.slug) || !SLUG_RE.test(r.slug)) errs.push({ code: 'BAD_SLUG', where: w, message: 'slug missing or not kebab-case' });
    seen.set(r.slug, (seen.get(r.slug) ?? 0) + 1);
    for (const f of ['title_ja', 'title_it', 'region', 'category', 'source_url', 'image_key']) {
      if (!nonEmpty(r[f])) errs.push({ code: 'MISSING_FIELD', where: w, message: `missing required field ${f}` });
    }
    if (nonEmpty(r.source_url) && !/^https:\/\/[^\s]+$/.test(r.source_url)) errs.push({ code: 'BAD_SOURCE_URL', where: w, message: `source_url must be https URL: ${r.source_url}` });
    if (nonEmpty(r.category) && categories && !categories.recipe_categories[r.category]) errs.push({ code: 'BAD_CATEGORY', where: w, message: `unknown recipe category ${r.category}` });
    if (!Number.isInteger(r.authenticity_score) || r.authenticity_score < 1 || r.authenticity_score > 5) errs.push({ code: 'BAD_SCORE', where: w, message: `authenticity_score must be integer 1-5 (got ${JSON.stringify(r.authenticity_score)})` });
    if (nonEmpty(r.image_key)) {
      if (!RECIPE_IMAGE_RE.test(r.image_key)) errs.push({ code: 'BAD_IMAGE_KEY', where: w, message: `image_key format: ${r.image_key}` });
      else if (nonEmpty(r.slug) && r.image_key !== `recipes/${r.slug}.webp`) errs.push({ code: 'BAD_IMAGE_KEY', where: w, message: `image_key must equal recipes/${r.slug}.webp (got ${r.image_key})` });
    }
    if (!Array.isArray(r.ingredients) || r.ingredients.length === 0) errs.push({ code: 'MISSING_FIELD', where: w, message: 'ingredients must be a non-empty array' });
    else {
      const seenIng = new Set();
      let required = 0;
      for (const [i, ing] of r.ingredients.entries()) {
        if (!ing.canonical) errs.push({ code: 'UNREGISTERED_CANONICAL', where: w, message: `ingredient #${i + 1} "${ing.unresolved_name ?? ''}" could not be normalized` });
        else if (!dictionary[ing.canonical]) errs.push({ code: 'UNREGISTERED_CANONICAL', where: w, message: `canonical "${ing.canonical}" is not registered in ingredients` });
        if (ing.canonical && seenIng.has(ing.canonical)) errs.push({ code: 'DUPLICATE_INGREDIENT', where: w, message: `canonical "${ing.canonical}" listed twice` });
        seenIng.add(ing.canonical);
        if (typeof ing.required !== 'boolean') errs.push({ code: 'MISSING_FIELD', where: w, message: `ingredient #${i + 1} required must be boolean` });
        else if (ing.required) required++;
        if (!nonEmpty(ing.amount_label)) errs.push({ code: 'MISSING_FIELD', where: w, message: `ingredient #${i + 1} (${ing.canonical}) missing amount_label` });
      }
      if (required === 0) errs.push({ code: 'NO_REQUIRED_INGREDIENT', where: w, message: 'at least one required ingredient is needed' });
    }
    if (!Array.isArray(r.steps_ja) || r.steps_ja.length === 0 || r.steps_ja.some((s) => !nonEmpty(s))) errs.push({ code: 'MISSING_FIELD', where: w, message: 'steps_ja must be a non-empty array of strings' });
    else for (const [i, s] of r.steps_ja.entries()) if (leaksAlternative(s)) errs.push({ code: 'NOTES_IN_STEPS', where: w, message: `step ${i + 1} contains alternative/substitute commentary — move it to notes_alt` });
    if (!Array.isArray(r.notes_alt) || r.notes_alt.some((s) => !nonEmpty(s))) errs.push({ code: 'MISSING_FIELD', where: w, message: 'notes_alt must be an array of non-empty strings (may be empty)' });
  }
  for (const [slug, n] of seen) if (n > 1) errs.push({ code: 'DUPLICATE_SLUG', where: `recipe:${slug}`, message: `slug appears ${n} times` });
  return errs;
}

/** Post-load checks run as SQL against the SQLite database (second line of defence). */
export function validateDb(db) {
  const errs = [];
  const q = (sql) => db.prepare(sql).all();
  for (const r of q(`SELECT slug, COUNT(*) n FROM recipes GROUP BY slug HAVING n > 1`)) errs.push({ code: 'DUPLICATE_SLUG', where: `recipe:${r.slug}`, message: 'duplicate slug in db' });
  for (const r of q(`SELECT ri.recipe_slug s, ri.canonical c FROM recipe_ingredients ri LEFT JOIN ingredients i ON i.canonical = ri.canonical WHERE i.canonical IS NULL`)) errs.push({ code: 'UNREGISTERED_CANONICAL', where: `recipe:${r.s}`, message: `canonical "${r.c}" not in ingredients table` });
  for (const r of q(`SELECT ri.recipe_slug s FROM recipe_ingredients ri LEFT JOIN recipes r ON r.slug = ri.recipe_slug WHERE r.slug IS NULL`)) errs.push({ code: 'ORPHAN_ROW', where: `recipe:${r.s}`, message: 'recipe_ingredients row without recipe' });
  for (const r of q(`SELECT slug FROM recipes WHERE slug='' OR title_ja='' OR title_it='' OR region='' OR source_url='' OR image_key='' OR steps_json='[]'`)) errs.push({ code: 'MISSING_FIELD', where: `recipe:${r.slug}`, message: 'empty required column' });
  for (const r of q(`SELECT slug, authenticity_score s FROM recipes WHERE typeof(authenticity_score) != 'integer' OR authenticity_score NOT BETWEEN 1 AND 5`)) errs.push({ code: 'BAD_SCORE', where: `recipe:${r.slug}`, message: `score ${r.s}` });
  for (const r of q(`SELECT slug FROM recipes r WHERE NOT EXISTS (SELECT 1 FROM recipe_ingredients ri WHERE ri.recipe_slug = r.slug AND ri.required = 1)`)) errs.push({ code: 'NO_REQUIRED_INGREDIENT', where: `recipe:${r.slug}`, message: 'no required ingredient rows' });
  return errs;
}

export function printErrors(errs, log = console.error) {
  const by = {};
  for (const e of errs) (by[e.code] ??= []).push(e);
  for (const [code, list] of Object.entries(by).sort()) {
    log(`  ✖ ${code}: ${list.length}`);
    for (const e of list.slice(0, 20)) log(`      - ${e.where}: ${e.message}`);
    if (list.length > 20) log(`      … ${list.length - 20} more`);
  }
}
