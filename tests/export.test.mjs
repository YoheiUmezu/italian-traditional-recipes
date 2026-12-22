import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, tmp, ROOT, dict } from './helpers.mjs';

function runInto(work, db) {
  return cli(['all', '--quiet', '--db', path.join(work, db), '--out', path.join(work, 'out'), '--build', path.join(work, 'build')]);
}
test('export is idempotent: two runs (fresh db and reused db) give identical bytes', () => {
  const work = tmp();
  assert.equal(runInto(work, 'a.sqlite').code, 0);
  const read = () => ['recipes.json', 'ingredients.json', 'categories.json'].map((f) => fs.readFileSync(path.join(work, 'out', f)));
  const first = read();
  assert.equal(runInto(work, 'a.sqlite').code, 0);
  assert.equal(runInto(work, 'b.sqlite').code, 0);
  const second = read();
  first.forEach((b, i) => assert.ok(b.equals(second[i]), `file ${i} differs`));
  // committed export equals a fresh export
  for (const f of ['recipes.json', 'ingredients.json']) assert.ok(fs.readFileSync(path.join(ROOT, 'web/public/data', f)).equals(fs.readFileSync(path.join(work, 'out', f))), `${f} stale vs the default source dir`);
});
test('exported shapes match requirements §5.1 / §5.2, sorted', () => {
  const work = tmp(); runInto(work, 'a.sqlite');
  const recipes = JSON.parse(fs.readFileSync(path.join(work, 'out/recipes.json'), 'utf8'));
  const ings = JSON.parse(fs.readFileSync(path.join(work, 'out/ingredients.json'), 'utf8'));
  const slugs = recipes.map((r) => r.slug);
  assert.deepEqual(slugs, [...slugs].sort());
  assert.equal(new Set(slugs).size, slugs.length);
  for (const r of recipes) {
    for (const k of ['slug', 'title_ja', 'title_it', 'region', 'authenticity_score', 'source_url', 'image_key', 'ingredients', 'steps_ja', 'notes_alt']) assert.ok(k in r, `${r.slug}.${k}`);
    for (const i of r.ingredients) { assert.ok(ings[i.canonical]); assert.equal(typeof i.required, 'boolean'); assert.ok(i.amount_label); }
  }
  assert.deepEqual(Object.keys(ings), Object.keys(ings).sort());
  for (const [c, i] of Object.entries(ings)) { assert.deepEqual(Object.keys(i).sort(), ['aliases', 'category', 'image_key', 'label_it', 'label_ja']); assert.equal(i.image_key, `ingredients/${c}.webp`); }
  assert.equal(Object.keys(ings).length, Object.keys(dict()).length);
});
