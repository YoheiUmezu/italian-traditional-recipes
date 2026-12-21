#!/usr/bin/env node
// FR-01: one-off collector. Reads seeds.txt, skips URLs already in raw/manifest.json, waits politely between requests,
// stores raw HTML + extracted text + metadata JSON, and downloads original images.
//
//   Live (inside Docker, after VPN check):  node src/collect.mjs --seeds seeds.txt --out /data/raw
//   Offline dry-run (fixtures only):        node collector/src/collect.mjs --dry-run --skip-vpn
//
// raw/ layout: manifest.json · html/<id>.html · text/<id>.txt · meta/<id>.json · images/<id>/<n>.<ext>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseSeeds, makeId, extractText, extractTitle, extractImageUrls, readManifest, writeManifest, isFetched, robotsAllows } from './lib.mjs';
import { main as vpnMain } from './vpn-check.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COLLECTOR = path.resolve(HERE, '..');
const ROOT = path.resolve(COLLECTOR, '..');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36 recipe-archive-oneoff';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function save(rawDir, id, seed, html, extra) {
  const rel = { html: `html/${id}.html`, text: `text/${id}.txt`, meta: `meta/${id}.json` };
  for (const r of Object.values(rel)) fs.mkdirSync(path.join(rawDir, path.dirname(r)), { recursive: true });
  fs.writeFileSync(path.join(rawDir, rel.html), html);
  fs.writeFileSync(path.join(rawDir, rel.text), extractText(html) + '\n');
  const meta = { url: seed.url, source_name: seed.source_name, source_tier: seed.source_tier, title: extractTitle(html), fetched_at: extra.fetched_at, http_status: extra.http_status, final_url: extra.final_url ?? seed.url, content_sha256: sha(html), mode: extra.mode };
  fs.writeFileSync(path.join(rawDir, rel.meta), JSON.stringify(meta, null, 2) + '\n');
  return rel;
}

async function downloadImages(rawDir, id, urls, fetchImage) {
  const out = [];
  let n = 0;
  for (const url of urls) {
    try {
      const { buf, ext } = await fetchImage(url);
      n++;
      const rel = `images/${id}/${n}${ext}`;
      fs.mkdirSync(path.join(rawDir, path.dirname(rel)), { recursive: true });
      fs.writeFileSync(path.join(rawDir, rel), buf);
      out.push({ url, file: rel, bytes: buf.length, sha256: sha(buf) });
    } catch (e) { out.push({ url, error: String(e?.message ?? e).slice(0, 120) }); }
  }
  return out;
}

/**
 * Core loop (exported for tests). `fetchPage(url) → {html, status, finalUrl}`; `fetchImage(url) → {buf, ext}`.
 * Returns stats { fetched, skipped, failed, aborted }.
 */
export async function runCollect({ seeds, rawDir, fetchPage, fetchImage, delayMs = 0, jitterMs = 0, limit = Infinity, force = false, mode = 'live', log = console.log, robots = null, sleepFn = sleep }) {
  const manifestFile = path.join(rawDir, 'manifest.json');
  const manifest = readManifest(manifestFile);
  const stats = { fetched: 0, skipped: 0, failed: 0, aborted: false };
  let networkCalls = 0;
  for (const seed of seeds) {
    if (!force && isFetched(manifest, seed.url, rawDir)) { stats.skipped++; log(`  = skip (already fetched) ${seed.url}`); continue; }
    if (stats.fetched >= limit) { log(`  limit ${limit} reached`); break; }
    if (robots && !(await robots(seed.url))) { manifest.entries[seed.url] = { status: 'skipped-robots', fetched_at: new Date().toISOString() }; writeManifest(manifestFile, manifest); log(`  ! robots.txt disallows ${seed.url}`); stats.failed++; continue; }
    if (networkCalls > 0 && delayMs > 0) await sleepFn(delayMs + Math.floor(Math.random() * (jitterMs + 1)));
    networkCalls++;
    const id = makeId(seed.url);
    try {
      const page = await fetchPage(seed.url);
      if (page.status === 403 || page.status === 429) { stats.aborted = true; log(`  ✖ HTTP ${page.status} on ${seed.url} — stopping to stay polite (try later / reduce rate)`); manifest.entries[seed.url] = { status: 'error', error: `HTTP ${page.status}`, fetched_at: new Date().toISOString() }; writeManifest(manifestFile, manifest); break; }
      if (page.status >= 400 || !page.html) throw new Error(`HTTP ${page.status}`);
      const fetched_at = new Date().toISOString();
      const rel = save(rawDir, id, seed, page.html, { fetched_at, http_status: page.status, final_url: page.finalUrl, mode });
      const images = await downloadImages(rawDir, id, extractImageUrls(page.html, page.finalUrl ?? seed.url), fetchImage);
      manifest.entries[seed.url] = { id, status: 'ok', fetched_at, ...rel, images };
      stats.fetched++;
      log(`  + ${seed.url}  (${images.filter((i) => i.file).length} image(s))`);
    } catch (e) {
      manifest.entries[seed.url] = { status: 'error', error: String(e?.message ?? e).slice(0, 160), fetched_at: new Date().toISOString() };
      stats.failed++;
      log(`  ✖ ${seed.url}: ${manifest.entries[seed.url].error}`);
    }
    writeManifest(manifestFile, manifest);
  }
  return stats;
}

/** Dry-run: serve pages & images from collector/fixtures via fixtures/index.json (no network at all). */
export function fixtureFetchers(fixturesDir) {
  const index = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'index.json'), 'utf8'));
  return {
    fetchPage: async (url) => {
      const e = index[url];
      if (!e) return { status: 404, html: '' };
      return { status: 200, html: fs.readFileSync(path.join(fixturesDir, e.html), 'utf8'), finalUrl: url };
    },
    fetchImage: async (url) => {
      const hit = Object.values(index).flatMap((e) => Object.entries(e.images ?? {})).find(([u]) => u === url);
      if (!hit) throw new Error('no fixture image');
      return { buf: fs.readFileSync(path.join(fixturesDir, hit[1])), ext: path.extname(hit[1]) };
    },
  };
}

async function liveFetchers(log) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
  const ctx = await browser.newContext({ userAgent: UA, locale: 'it-IT', timezoneId: 'Europe/Rome', viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const robotsCache = new Map();
  return {
    close: () => browser.close(),
    fetchPage: async (url) => {
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      return { status: res?.status() ?? 0, html: await page.content(), finalUrl: page.url() };
    },
    fetchImage: async (url) => {
      const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 15 * 1024 * 1024) throw new Error('image too large');
      const ct = r.headers.get('content-type') ?? '';
      return { buf, ext: ct.includes('png') ? '.png' : ct.includes('webp') ? '.webp' : ct.includes('avif') ? '.avif' : '.jpg' };
    },
    robots: async (url) => {
      const u = new URL(url);
      if (!robotsCache.has(u.origin)) {
        try { const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10000) }); robotsCache.set(u.origin, r.ok ? await r.text() : ''); } catch { robotsCache.set(u.origin, ''); }
      }
      return robotsAllows(robotsCache.get(u.origin), u.pathname);
    },
  };
}

export async function main(argv = process.argv.slice(2)) {
  const { values: o } = parseArgs({ args: argv, options: {
    seeds: { type: 'string' }, out: { type: 'string' }, fixtures: { type: 'string', default: path.join(COLLECTOR, 'fixtures') },
    'dry-run': { type: 'boolean', default: false }, 'skip-vpn': { type: 'boolean', default: false }, force: { type: 'boolean', default: false },
    'delay-ms': { type: 'string' }, 'jitter-ms': { type: 'string' }, limit: { type: 'string' },
  } });
  const dry = o['dry-run'];
  if (o['skip-vpn'] && !dry) { console.error('REFUSED: --skip-vpn is only permitted together with --dry-run.'); return 2; }
  const seedsFile = o.seeds ?? path.join(COLLECTOR, dry ? 'fixtures/seeds.fixture.txt' : 'seeds.txt');
  const rawDir = path.resolve(o.out ?? (dry ? path.join(ROOT, 'build/collector-dryrun') : path.join(ROOT, 'raw')));
  const delayMs = Number(o['delay-ms'] ?? process.env.COLLECT_DELAY_MS ?? (dry ? 0 : 5000));
  const jitterMs = Number(o['jitter-ms'] ?? process.env.COLLECT_JITTER_MS ?? (dry ? 0 : 2500));
  const limit = Number(o.limit || process.env.COLLECT_LIMIT || Infinity);
  const seeds = parseSeeds(fs.readFileSync(seedsFile, 'utf8'));
  console.log(`collector: ${seeds.length} seed(s) from ${path.relative(process.cwd(), seedsFile)} → ${path.relative(process.cwd(), rawDir)} [${dry ? 'DRY-RUN: fixtures, no network' : 'LIVE'}]`);

  // Gate: VPN (Italy) must be verified before ANY live request.
  const vpnArgs = [];
  if (o['skip-vpn']) vpnArgs.push('--skip-vpn', '--dry-run');
  if (!dry || !o['skip-vpn']) {
    if (dry) console.log('dry-run without --skip-vpn: still verifying VPN country (use --skip-vpn for fully offline fixtures)');
    const code = await vpnMain(vpnArgs);
    if (code !== 0) { console.error('Aborting before any collection (VPN gate).'); return code; }
  } else await vpnMain(vpnArgs);

  let fetchers, live = null;
  if (dry) fetchers = fixtureFetchers(o.fixtures);
  else fetchers = live = await liveFetchers(console.log);
  let stats;
  try {
    stats = await runCollect({ seeds, rawDir, fetchPage: fetchers.fetchPage, fetchImage: fetchers.fetchImage, delayMs, jitterMs, limit, force: o.force, mode: dry ? 'dry-run' : 'live', robots: live?.robots ?? null });
  } finally { await live?.close(); }
  console.log(`collector: fetched=${stats.fetched} skipped=${stats.skipped} failed=${stats.failed}${stats.aborted ? ' ABORTED(rate-limit)' : ''}`);
  if (!dry) console.log('Next: disconnect the VPN → node collector/src/post-collect.mjs');
  return stats.aborted ? 3 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main());
