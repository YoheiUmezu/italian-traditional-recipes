import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildResolver } from '../pipeline/lib/normalize.mjs';
import { normalizeAll } from '../pipeline/lib/build.mjs';
import { validateRecipes, validateDb } from '../pipeline/lib/validate.mjs';
import { openDb, upsertAll } from '../pipeline/lib/db.mjs';
import { dict, categories, goodRecord, cli, tmp, writeSource, pipelineArgs } from './helpers.mjs';

const run = (records) => { const n = normalizeAll(records, dict()); return { n, errs: validateRecipes(n.recipes, dict(), categories()) }; };
const codes = (errs) => new Set(errs.map((e) => e.code));

test('valid record passes', () => assert.deepEqual(run([goodRecord()]).errs, []));
test('duplicate slug detected', () => assert.ok(codes(run([goodRecord(), goodRecord()]).errs).has('DUPLICATE_SLUG')));
test('missing required fields detected', () => {
  for (const f of ['title_ja', 'title_it', 'region', 'source_url', 'category']) assert.ok(codes(run([goodRecord({ [f]: '' })]).errs).has('MISSING_FIELD') || codes(run([goodRecord({ [f]: '' })]).errs).has('BAD_CATEGORY'), f);
  assert.ok(codes(run([goodRecord({ steps_ja: [] })]).errs).has('MISSING_FIELD'));
  assert.ok(codes(run([goodRecord({ ingredients: [] })]).errs).has('MISSING_FIELD'));
});
test('unregistered canonical detected (unknown name and explicit key)', () => {
  assert.ok(codes(run([goodRecord({ ingredients: [{ name: 'unobtainium', required: true, amount_label: '1' }] })]).errs).has('UNREGISTERED_CANONICAL'));
  assert.ok(codes(run([goodRecord({ ingredients: [{ canonical: 'not-registered', required: true, amount_label: '1' }] })]).errs).has('UNREGISTERED_CANONICAL'));
});
test('authenticity_score must be integer 1-5', () => {
  for (const s of [0, 6, 3.5, '4']) assert.ok(codes(run([goodRecord({ authenticity_score: s })]).errs).has('BAD_SCORE'), String(s));
  assert.deepEqual(run([goodRecord({ authenticity_score: 5 })]).errs, []);
});
test('image_key format checks', () => {
  for (const k of ['recipes/Wrong Name.webp', 'ingredients/x.webp', 'recipes/test-dish.png', 'recipes/other-slug.webp']) assert.ok(codes(run([goodRecord({ image_key: k })]).errs).has('BAD_IMAGE_KEY'), k);
});
test('alternatives in steps are rejected (notes_alt must stay separate)', () => {
  assert.ok(codes(run([goodRecord({ steps_ja: ['グアンチャーレを炒める。※パンチェッタでも良い。'] })]).errs).has('NOTES_IN_STEPS'));
});
test('db-level validation catches orphan canonical rows', () => {
  const db = openDb(':memory:');
  const n = normalizeAll([goodRecord()], dict());
  upsertAll(db, { dictionary: dict(), recipes: n.recipes, metas: n.metas });
  assert.deepEqual(validateDb(db), []);
  db.exec("DELETE FROM ingredients WHERE canonical='guanciale'");
  assert.ok(codes(validateDb(db)).has('UNREGISTERED_CANONICAL'));
  db.exec("UPDATE recipes SET authenticity_score = 3");
  upsertAll(db, { dictionary: dict(), recipes: n.recipes, metas: n.metas }); // idempotent re-upsert repairs
  assert.deepEqual(validateDb(db), []);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM recipes').get().n, 1);
});
test('CLI exits non-zero on broken fixtures and zero on good ones', () => {
  const work = tmp(); const source = path.join(work, 'src'); fs.mkdirSync(source);
  writeSource(source, [goodRecord()]);
  const ok = cli(pipelineArgs({ source, work }));
  assert.equal(ok.code, 0, ok.err);
  writeSource(source, [goodRecord(), goodRecord(), goodRecord({ slug: 'b', ingredients: [{ name: 'zzz', required: true, amount_label: '1' }] }), goodRecord({ slug: 'c', authenticity_score: 9 })]);
  const bad = cli(pipelineArgs({ source, work }));
  assert.notEqual(bad.code, 0);
  for (const c of ['DUPLICATE_SLUG', 'UNREGISTERED_CANONICAL', 'BAD_SCORE']) assert.match(bad.err, new RegExp(c));
});
