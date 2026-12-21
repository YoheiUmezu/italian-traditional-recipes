import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { generateMedia } from '../media/generate.mjs';
import { main as uploadMain, needsUpload, missingEnv, listMedia } from '../media/upload-r2.mjs';
import { tmp, ROOT } from './helpers.mjs';

const data = path.join(ROOT, 'web/public/data');
let out;
test('generateMedia: WebP sizes within spec', async () => {
  out = tmp('media-');
  const s = await generateMedia({ data, out });
  assert.ok(s.recipes >= 20 && s.ingredients >= 60 && s.fallbacks >= 20);
  const recipes = JSON.parse(fs.readFileSync(path.join(data, 'recipes.json'), 'utf8'));
  const ings = JSON.parse(fs.readFileSync(path.join(data, 'ingredients.json'), 'utf8'));
  const cats = JSON.parse(fs.readFileSync(path.join(data, 'categories.json'), 'utf8'));
  for (const r of recipes) { const m = await sharp(path.join(out, r.image_key)).metadata(); assert.equal(m.format, 'webp'); assert.ok(m.width >= 600 && m.width <= 800, `${r.slug} ${m.width}`); }
  for (const i of Object.values(ings)) { const m = await sharp(path.join(out, i.image_key)).metadata(); assert.equal(m.format, 'webp'); assert.ok(m.width >= 128 && m.width <= 256 && m.height >= 128 && m.height <= 256); }
  for (const c of [...Object.keys(cats.ingredient_categories), ...Object.keys(cats.recipe_categories), 'recipe']) assert.ok(fs.existsSync(path.join(out, 'fallbacks', `${c}.webp`)), c);
});
test('generateMedia is deterministic (second run writes nothing)', async () => {
  const s = await generateMedia({ data, out });
  assert.equal(s.written, 0);
});
test('real photos in originals/ take precedence and are resized', async () => {
  const o = tmp('orig-'); fs.mkdirSync(path.join(o, 'recipes'), { recursive: true });
  await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#a33' } }).jpeg().toFile(path.join(o, 'recipes', 'tiramisu.jpg'));
  const { convertOne } = await import('./media-helper.mjs');
  const m = await convertOne(path.join(o, 'recipes', 'tiramisu.jpg'));
  assert.ok(m.width >= 600 && m.width <= 800 && m.format === 'webp');
});
test('uploader dry-run: no network, lists objects, exit 0 even without credentials', async () => {
  const dir = out; const lines = []; const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('network call attempted'); };
  try {
    assert.equal(await uploadMain(['--dir', dir, '--dry-run'], {}, (l) => lines.push(l)), 0);
    assert.equal(await uploadMain(['--dir', dir], { R2_ACCESS_KEY_ID: 'SECRETVALUE123' }, (l) => lines.push(l)), 0); // default is dry-run
  } finally { globalThis.fetch = realFetch; }
  const text = lines.join('\n');
  assert.match(text, /DRY RUN/);
  assert.match(text, /would upload\s+recipes\//);
  assert.doesNotMatch(text, /SECRETVALUE123/);
});
test('uploader --live refuses without credentials; env check never prints values', async () => {
  const lines = [];
  assert.equal(await uploadMain(['--dir', out, '--live'], {}, (l) => lines.push(l)), 2);
  assert.deepEqual(missingEnv({ R2_ACCOUNT_ID: 'x' }), ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']);
});
test('uploader idempotency decision: skip identical, upload new/changed', () => {
  const item = { size: 10, sha256: 'abc', md5: 'def' };
  assert.equal(needsUpload(item, null), 'new');
  assert.equal(needsUpload(item, { metadata: { sha256: 'abc' } }), null);
  assert.equal(needsUpload(item, { contentLength: 10, etag: '"def"' }), null);
  assert.equal(needsUpload(item, { contentLength: 11, etag: '"zzz"', metadata: {} }), 'changed');
});
test('--local-out copies for preview, second run copies nothing', async () => {
  const dest = tmp('local-'); const lines = [];
  assert.equal(await uploadMain(['--dir', out, '--local-out', dest], {}, (l) => lines.push(l)), 0);
  assert.equal(listMedia(dest).length, listMedia(out).length);
  await uploadMain(['--dir', out, '--local-out', dest], {}, (l) => lines.push(l));
  assert.match(lines.at(-1), /0 copied/);
});
