#!/usr/bin/env node
// Serves web/dist on 127.0.0.1 (free port), captures the four review screenshots with Playwright, and checks
// console errors, failed requests and horizontal overflow at both sizes. Non-zero exit on any problem.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startStaticServer } from './serve-static.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'web/dist');
const OUT = path.join(ROOT, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('web/dist missing — run the web build first'); process.exit(1); }

const { server, port } = await startStaticServer(DIST);
const base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();
const problems = [];
const report = [];

async function overflowCheck(page, label) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [...document.querySelectorAll('body *')].filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && (b.right > vw + 1 || b.left < -1) && !el.closest('.sr-only') && getComputedStyle(el).position !== 'absolute'; }).slice(0, 5).map((el) => `${el.tagName}.${el.className}`);
    return { scrollW: document.documentElement.scrollWidth, vw, bad };
  });
  const ok = r.scrollW <= r.vw && r.bad.length === 0;
  report.push(`${label}: scrollWidth=${r.scrollW} viewport=${r.vw} overflow=${ok ? 'none' : 'YES ' + r.bad.join(',')}`);
  if (!ok) problems.push(`horizontal overflow at ${label}`);
}

async function tapTargets(page, label) {
  const small = await page.evaluate(() => [...document.querySelectorAll('button, select, input, summary, a')].filter((el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && cs.visibility !== 'hidden' && !el.closest('[inert]') && !el.closest('.skip') && (b.height < 36) && !el.closest('.source'); }).map((el) => `${el.tagName}.${el.className}:${Math.round(el.getBoundingClientRect().height)}`).slice(0, 8));
  report.push(`${label}: interactive elements under 36px tall: ${small.length ? small.join(', ') : 'none'}`);
  if (small.length) problems.push(`small tap targets at ${label}`);
}

async function session(name, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: viewport.width < 700, locale: 'ja-JP' });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`console.${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => logs.push(`requestfailed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) logs.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForSelector('html[data-ready="true"]');
  await page.evaluate(() => document.fonts.ready);

  // type three ingredients through the real autocomplete (alias + Japanese + Italian input paths)
  const input = page.locator('#ing-input');
  for (const q of ['guanciale', 'pecorino', '卵']) { await input.fill(q); await page.waitForSelector('#ing-list .opt[data-add]'); await input.press('Enter'); }
  await page.waitForTimeout(900); // let the bar-fill animation settle
  await page.mouse.move(0, 0);
  const suffix = `${viewport.width}x${viewport.height}`;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(OUT, `${name}-search-${suffix}.png`) });
  await overflowCheck(page, `${name} search`);
  await tapTargets(page, `${name} search`);

  // expand the top result
  const first = page.locator('.card').first();
  const slug = await first.getAttribute('data-slug');
  await first.locator('[data-toggle]').click();
  await page.waitForTimeout(700);
  await first.scrollIntoViewIfNeeded();
  await page.evaluate((s) => { const el = document.querySelector(`[data-slug="${s}"]`); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 12); }, slug);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, `${name}-detail-${suffix}.png`) });
  await overflowCheck(page, `${name} detail`);
  report.push(`${name}: expanded recipe = ${slug}`);

  // image fallback chain: force a recipe image 404 in a fresh page and confirm category → recipe fallback
  if (name === 'desktop') {
    const p2 = await ctx.newPage();
    await p2.route('**/media/recipes/**', (r) => r.abort());
    await p2.route('**/recipes/*.webp', (r) => r.abort()); // images served from R2_BASE_URL
    await p2.route('**/media/ingredients/guanciale.webp', (r) => r.abort());
    await p2.goto(base, { waitUntil: 'networkidle' });
    await p2.waitForSelector('html[data-ready="true"]');
    await p2.waitForTimeout(500);
    const srcs = await p2.evaluate(() => [...document.querySelectorAll('.card__media img')].slice(0, 3).map((i) => i.currentSrc));
    const okFb = srcs.length > 0 && srcs.every((s) => /\/fallbacks\/[a-z-]+\.webp$/.test(s));
    report.push(`fallback check (recipe images blocked): ${okFb ? 'OK ' : 'FAILED '}${srcs.map((s) => s.split("/")[3]).join(', ')}`);
    if (!okFb) problems.push('image fallback chain failed');
    await p2.close();
  }
  for (const l of logs) problems.push(`${name}: ${l}`);
  report.push(`${name}: console/network problems: ${logs.length}`);
  await ctx.close();
}

try {
  await session('desktop', { width: 1280, height: 800 });
  await session('mobile', { width: 390, height: 844 });
} finally {
  await browser.close();
  server.close();
}
console.log(report.join('\n'));
console.log(`screenshots → ${path.relative(process.cwd(), OUT)}/ (${fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).join(', ')})`);
if (problems.length) { console.error(`\n✖ ${problems.length} problem(s):\n - ${problems.join('\n - ')}`); process.exit(1); }
console.log('✔ no console errors, no horizontal overflow');
