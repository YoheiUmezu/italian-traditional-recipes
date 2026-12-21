import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseSeeds, robotsAllows, makeId } from '../collector/src/lib.mjs';
import { runCollect, fixtureFetchers } from '../collector/src/collect.mjs';
import { decide, main as vpnMain, parseCountry } from '../collector/src/vpn-check.mjs';
import { assess } from '../collector/src/post-collect.mjs';
import { ROOT, tmp } from './helpers.mjs';

const FIX = path.join(ROOT, 'collector/fixtures');
const seeds = () => parseSeeds(fs.readFileSync(path.join(FIX, 'seeds.fixture.txt'), 'utf8'));

test('parseSeeds: comments, metadata directives, dedupe; real seeds.txt parses', () => {
  const s = seeds();
  assert.equal(s.length, 4);
  assert.equal(s[0].source_tier, 'reference');
  assert.equal(s[1].source_tier, 'editorial');
  const real = parseSeeds(fs.readFileSync(path.join(ROOT, 'collector/seeds.txt'), 'utf8'));
  assert.ok(real.length >= 30 && real.every((x) => x.url.startsWith('https://')));
});
test('dry-run collection reads fixtures, writes raw files + manifest, and skips on re-run', async () => {
  const raw = tmp('raw-'); const f = fixtureFetchers(FIX); const log = [];
  const run = () => runCollect({ seeds: seeds(), rawDir: raw, ...f, mode: 'dry-run', log: (l) => log.push(l) });
  const a = await run();
  assert.deepEqual([a.fetched, a.skipped, a.failed], [3, 0, 1]);
  const manifest = JSON.parse(fs.readFileSync(path.join(raw, 'manifest.json'), 'utf8'));
  const ok = Object.values(manifest.entries).filter((e) => e.status === 'ok');
  assert.equal(ok.length, 3);
  for (const e of ok) for (const k of ['html', 'text', 'meta']) assert.ok(fs.existsSync(path.join(raw, e[k])));
  assert.equal(ok.flatMap((e) => e.images).filter((i) => i.file).length, 2);
  assert.ok(fs.existsSync(path.join(raw, ok.find((e) => e.images.length).images[0].file)));
  const b = await run();
  assert.deepEqual([b.fetched, b.skipped, b.failed], [0, 3, 1], 'successes skipped, failure retried');
  const c = await runCollect({ seeds: seeds(), rawDir: raw, ...f, force: true, log: () => {} });
  assert.equal(c.fetched, 3);
});
test('polite delay is applied between network fetches only', async () => {
  const raw = tmp('raw-'); const sleeps = [];
  await runCollect({ seeds: seeds(), rawDir: raw, ...fixtureFetchers(FIX), delayMs: 1234, sleepFn: async (ms) => sleeps.push(ms), log: () => {} });
  assert.equal(sleeps.length, 3); // 4 fetch attempts → 3 waits (first needs none)
  assert.ok(sleeps.every((ms) => ms >= 1234));
});
test('429 aborts the run politely', async () => {
  const raw = tmp('raw-'); let n = 0;
  const s = await runCollect({ seeds: seeds(), rawDir: raw, fetchPage: async () => (++n === 2 ? { status: 429, html: '' } : { status: 200, html: '<h1>x</h1>', finalUrl: 'https://x.example/' }), fetchImage: async () => { throw new Error('none'); }, log: () => {} });
  assert.equal(s.aborted, true); assert.equal(n, 2);
});
test('robots.txt and id helpers', () => {
  const r = 'User-agent: *\nDisallow: /private\nAllow: /private/ok\n';
  assert.equal(robotsAllows(r, '/ricette/x'), true);
  assert.equal(robotsAllows(r, '/private/a'), false);
  assert.equal(robotsAllows(r, '/private/ok/a'), true);
  assert.notEqual(makeId('https://a.example/x'), makeId('https://a.example/y'));
});
test('vpn-check decision logic', () => {
  assert.equal(parseCountry('IT\n'), 'IT'); assert.equal(parseCountry('{"country":"jp"}'), 'JP'); assert.equal(parseCountry('<html>'), null);
  assert.equal(decide([{ country: 'IT' }, { country: 'IT' }]).ok, true);
  assert.equal(decide([{ country: 'JP' }]).ok, false);
  assert.equal(decide([{ country: 'IT' }, { country: 'DE' }]).ok, false);
  assert.equal(decide([{ error: 'timeout' }]).ok, false);
});
test('vpn-check --skip-vpn is refused outside --dry-run, allowed with it', async () => {
  const io = { log: () => {}, err: () => {} };
  assert.equal(await vpnMain(['--skip-vpn'], {}, io), 2);
  assert.equal(await vpnMain(['--skip-vpn', '--dry-run'], {}, io), 0);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'collector/src/collect.mjs'), '--skip-vpn'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});
test('vpn-check against a local fake geolocation endpoint (no internet)', async () => {
  const mk = (cc) => new Promise((res) => { const s = http.createServer((q, r) => r.end(cc + '\n')).listen(0, '127.0.0.1', () => res(s)); });
  const [it, jp] = [await mk('IT'), await mk('JP')];
  const io = { log: () => {}, err: () => {} };
  try {
    assert.equal(await vpnMain(['--endpoint', `http://127.0.0.1:${it.address().port}/`], {}, io), 0);
    assert.equal(await vpnMain(['--endpoint', `http://127.0.0.1:${jp.address().port}/`], {}, io), 1);
    assert.equal(await vpnMain(['--endpoint', 'http://127.0.0.1:1/'], {}, io), 1, 'unreachable → abort');
  } finally { it.close(); jp.close(); }
});
test('post-collect assessment flags a still-active VPN', () => {
  assert.ok(assess({ country: 'IT', org: 'AS9009 M247 Europe SRL' }).length >= 2);
  assert.deepEqual(assess({ country: 'JP', org: 'AS2516 KDDI CORPORATION' }, 'JP'), []);
});
