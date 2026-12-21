import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildIndex, suggest, matchRecipes, sortResults, imageChain, fold } from '../web/src/search.js';
import { ROOT } from './helpers.mjs';

const j = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'web/public/data', f), 'utf8'));
const recipes = j('recipes.json'); const ings = j('ingredients.json'); const index = buildIndex(ings);

test('suggest matches label_ja, label_it, canonical and aliases, kana-insensitive', () => {
  assert.equal(suggest(index, 'guanciale')[0].canonical, 'guanciale');
  assert.equal(suggest(index, 'グアン')[0].canonical, 'guanciale');
  assert.equal(suggest(index, 'pecorino')[0].canonical, 'pecorino-romano');
  assert.equal(suggest(index, 'ふぁるじ').length, 0);
  assert.equal(suggest(index, 'なす')[0].canonical, 'melanzane');
  assert.equal(suggest(index, 'olio-evo')[0].canonical, 'olio-evo');
  assert.equal(suggest(index, 'fiore sardo')[0].canonical, 'pecorino-sardo');
  assert.equal(suggest(index, 'guanciale', new Set(['guanciale'])).length, 0);
});
test('match rate, missing required, sort orders', () => {
  const sel = new Set(['guanciale', 'pecorino-romano', 'uova', 'spaghetti', 'pepe-nero']);
  const m = matchRecipes(recipes, sel);
  const carb = m.find((x) => x.recipe.slug === 'spaghetti-alla-carbonara');
  assert.equal(carb.rate, 1); assert.deepEqual(carb.missing, []); assert.equal(carb.matchedRequired, 5);
  assert.equal(sortResults(m, 'match')[0].rate, 1);
  const bySel = sortResults(m, 'missing');
  assert.ok(bySel[0].missing.length <= bySel.at(-1).missing.length);
  const auth = sortResults(m, 'authenticity');
  assert.ok(auth[0].recipe.authenticity_score >= auth.at(-1).recipe.authenticity_score);
  const partial = matchRecipes(recipes, new Set(['guanciale'])).find((x) => x.recipe.slug === 'pasta-alla-gricia');
  assert.equal(partial.rate, 0.25); assert.equal(partial.missing.length, 3);
});
test('no selection lists all; selection hides unrelated; filters apply', () => {
  assert.equal(matchRecipes(recipes, new Set()).length, recipes.length);
  assert.ok(matchRecipes(recipes, new Set(['zafferano'])).length < recipes.length);
  assert.ok(matchRecipes(recipes, new Set(), { category: 'dolce' }).every((m) => m.recipe.category === 'dolce'));
  assert.ok(matchRecipes(recipes, new Set(), { region: recipes[0].region }).every((m) => m.recipe.region === recipes[0].region));
});
test('image resolution: R2_BASE_URL + "/" + image_key then category, then recipe fallback', () => {
  assert.deepEqual(imageChain('https://cdn.example/', 'recipes/a.webp', 'primo'), ['https://cdn.example/recipes/a.webp', 'https://cdn.example/fallbacks/primo.webp', 'https://cdn.example/fallbacks/recipe.webp']);
  assert.equal(imageChain('/media', 'x', 'c')[0], '/media/x');
  assert.equal(fold('Caffè'), 'caffe');
});
