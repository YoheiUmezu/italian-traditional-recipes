import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAuthenticity, computeAuthenticityScore } from '../pipeline/lib/authenticity.mjs';
import { loadSourceRecords, normalizeAll } from '../pipeline/lib/build.mjs';
import { ROOT, dict, goodRecord } from './helpers.mjs';
import path from 'node:path';

const ex = (r) => checkAuthenticity(goodRecord(r));
test('excludes every banned marker', () => {
  const bad = [
    { title_it: 'Carbonara veloce' }, { title_it: 'Lasagne light' }, { title_it: 'Pasta leggera' }, { title_it: 'Risotto senza burro' },
    { title_it: 'Carbonara furba' }, { title_it: 'Pasta furbissima' }, { text_it: 'cotta al microonde' }, { title_it: 'Pasta in 5 minuti' },
    { title_it: 'Ragù in 10 minuti' }, { title_it: 'Gnocchi in padella veloce' }, { text_it: 'piselli surgelati' }, { text_it: 'surgelato' },
    { title_it: 'Carbonara rivisitata' }, { text_it: 'sostituto del guanciale' }, { title_ja: '時短カルボナーラ' }, { steps_ja: ['電子レンジで温める'] },
  ];
  for (const b of bad) assert.equal(ex(b).excluded, true, JSON.stringify(b));
});
test('does not exclude legitimate recipes ("15 minuti", notes_alt, "alla")', () => {
  assert.equal(ex({ text_it: 'Cuocere 15 minuti.' }).excluded, false);
  assert.equal(ex({ notes_alt: ['代用: パンチェッタ。senza fretta'] }).excluded, false, 'notes_alt is not scanned');
  assert.equal(ex({}).excluded, false);
});
test('score is an integer in 1..5 and heuristic behaves', () => {
  const s = computeAuthenticityScore(goodRecord({ text_it: 'Ricetta tradizionale' })).score;
  assert.ok(Number.isInteger(s) && s >= 1 && s <= 5);
  const low = computeAuthenticityScore(goodRecord({ region: '', source_tier: 'blog', text_it: 'versione con panna', ingredients: Array.from({ length: 14 }, (_, i) => ({ name: 'x' + i, required: true })) })).score;
  assert.equal(low, 1);
  assert.ok(s > low);
});
test('sample dataset: shortcut samples are excluded, classics kept', () => {
  const n = normalizeAll(loadSourceRecords(path.join(ROOT, 'data/source')), dict());
  assert.equal(n.excluded.length, 2);
  assert.ok(n.excluded.every((e) => e.hits.length > 0));
  assert.ok(n.recipes.length >= 20);
  assert.ok(n.recipes.every((r) => Number.isInteger(r.authenticity_score) && r.authenticity_score >= 1 && r.authenticity_score <= 5));
});
