import test from 'node:test';
import assert from 'node:assert/strict';
import { foldKey, buildResolver, stripNoise } from '../pipeline/lib/normalize.mjs';
import { formatSteps } from '../pipeline/lib/steps.mjs';
import { dict } from './helpers.mjs';

const { resolve, collisions } = buildResolver(dict());

test('dictionary has no alias collisions and 100-250 entries', () => {
  assert.deepEqual(collisions, []);
  const n = Object.keys(dict()).length;
  assert.ok(n >= 100 && n <= 250, `entries=${n}`);
});
test('foldKey: case, accents, width, hiragana', () => {
  assert.equal(foldKey('  Caffè  Espresso '), 'caffe espresso');
  assert.equal(foldKey('ＧＵＡＮＣＩＡＬＥ'), 'guanciale');
  assert.equal(foldKey('なす'), foldKey('ナス'));
});
test('resolves Italian, Japanese and alias variants to canonical', () => {
  const cases = { Guanciale: 'guanciale', グアンチャーレ: 'guanciale', 'GUANCIALE': 'guanciale', 'Pecorino Romano DOP': 'pecorino-romano', ペコリーノ: 'pecorino-romano', なす: 'melanzane', ナス: 'melanzane', 'caffè': 'caffe-espresso', 'olio extravergine d\'oliva': 'olio-evo', 'prosciutto di Parma': 'prosciutto-crudo', '卵黄': 'uova', 'tuorli': 'uova' };
  for (const [raw, want] of Object.entries(cases)) assert.equal(resolve(raw), want, raw);
});
test('plurals and noise', () => {
  assert.equal(resolve('pomodori pelati'), 'pomodoro-pelato');
  assert.equal(resolve('uovo'), 'uova');
  assert.equal(resolve('carote'), 'carota');
  assert.equal(resolve('Cipolle'), 'cipolla');
  assert.equal(resolve('spicchio d\'aglio (sbucciato)'), 'aglio');
  assert.equal(stripNoise('150 g guanciale (a dadini)'), 'guanciale');
});
test('unknown ingredient → null', () => assert.equal(resolve('unobtainium'), null));
test('formatSteps adds Italian terms inline once, idempotently, markers expand', () => {
  const terms = [{ ja: 'グアンチャーレ', it: 'guanciale' }];
  const out = formatSteps(['グアンチャーレを切る。グアンチャーレを炒める。', 'ソフリットを作り、アルデンテに茹でる。'], terms);
  assert.equal(out[0], 'グアンチャーレ（guanciale）を切る。グアンチャーレを炒める。');
  assert.match(out[1], /ソフリット（soffritto）.*アルデンテ（al dente）/);
  assert.deepEqual(formatSteps(out, terms), out);
  assert.equal(formatSteps(['[[豚頬肉|guanciale]]を切る'], [])[0], '豚頬肉（guanciale）を切る');
});
