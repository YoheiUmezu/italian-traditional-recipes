#!/usr/bin/env node
// Generates all WebP media into web/public/media (recipes/, ingredients/, fallbacks/).
// - Placeholders (illustrated/typographic) for every key without a real photo.
// - Real photos: put originals at <originals>/recipes/<slug>.(jpg|png|webp) or <originals>/ingredients/<canonical>.*
//   (e.g. copied/curated from raw/images after collection). They are resized to WebP and take precedence.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { svgToWebp, photoToWebp, SIZES } from './convert.mjs';
import { ingredientSvg, recipeSvg, fallbackSvg } from './art.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: o } = parseArgs({ options: {
  data: { type: 'string', default: path.join(ROOT, 'web/public/data') },
  out: { type: 'string', default: path.join(ROOT, 'web/public/media') },
  originals: { type: 'string', default: path.join(ROOT, 'media/originals') },
  quiet: { type: 'boolean', default: false },
} });

const REAL_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.avif'];
const findOriginal = (kind, name) => REAL_EXT.map((e) => path.join(o.originals, kind, name + e)).find((p) => fs.existsSync(p));

export async function generateMedia({ data = o.data, out = o.out } = {}) {
  const recipes = JSON.parse(fs.readFileSync(path.join(data, 'recipes.json'), 'utf8'));
  const ingredients = JSON.parse(fs.readFileSync(path.join(data, 'ingredients.json'), 'utf8'));
  const categories = JSON.parse(fs.readFileSync(path.join(data, 'categories.json'), 'utf8'));
  const stats = { recipes: 0, ingredients: 0, fallbacks: 0, photos: 0, written: 0 };
  const note = (w) => { if (w) stats.written++; };

  for (const r of recipes) {
    const file = path.join(out, r.image_key);
    const real = findOriginal('recipes', r.slug);
    if (real) { note(await photoToWebp(real, file, SIZES.recipe)); stats.photos++; }
    else note(await svgToWebp(recipeSvg(r, SIZES.recipe.width, SIZES.recipe.height), file));
    stats.recipes++;
  }
  for (const [canonical, i] of Object.entries(ingredients)) {
    const file = path.join(out, i.image_key);
    const real = findOriginal('ingredients', canonical);
    if (real) { note(await photoToWebp(real, file, SIZES.ingredient)); stats.photos++; }
    else note(await svgToWebp(ingredientSvg(i, SIZES.ingredient.width), file));
    stats.ingredients++;
  }
  const it = { carne: 'carne', salumi: 'salumi', pesce: 'pesce', verdura: 'verdura', frutta: 'frutta', formaggio: 'formaggio', 'latticini-uova': 'latticini e uova', 'pasta-riso': 'pasta e riso', farine: 'farine e pane', erbe: 'erbe aromatiche', spezie: 'spezie', 'olio-aceto': 'olio e aceto', legumi: 'legumi', dispensa: 'dispensa', vino: 'vino', pasticceria: 'pasticceria' };
  for (const key of Object.keys(categories.ingredient_categories)) {
    note(await svgToWebp(fallbackSvg({ key, label_it: it[key] ?? key, kind: 'ingredient' }, SIZES.fallbackCategory.width, SIZES.fallbackCategory.height), path.join(out, 'fallbacks', `${key}.webp`)));
    stats.fallbacks++;
  }
  for (const key of Object.keys(categories.recipe_categories)) {
    note(await svgToWebp(fallbackSvg({ key, label_it: key, kind: 'course' }, SIZES.fallbackCourse.width, SIZES.fallbackCourse.height), path.join(out, 'fallbacks', `${key}.webp`)));
    stats.fallbacks++;
  }
  note(await svgToWebp(fallbackSvg({ key: 'recipe', label_it: 'ricetta', kind: 'recipe' }, SIZES.fallbackCourse.width, SIZES.fallbackCourse.height), path.join(out, 'fallbacks', 'recipe.webp')));
  stats.fallbacks++;
  return stats;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await generateMedia();
  if (!o.quiet) console.log(`media: recipes=${s.recipes} ingredients=${s.ingredients} fallbacks=${s.fallbacks} real-photos=${s.photos} (files written this run: ${s.written}) → ${path.relative(process.cwd(), o.out)}`);
}
