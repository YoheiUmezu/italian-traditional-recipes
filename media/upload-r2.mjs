#!/usr/bin/env node
// FR-05: idempotent Cloudflare R2 uploader (S3-compatible API).
//
//   node media/upload-r2.mjs --dry-run            (DEFAULT: no network, lists what would be uploaded)
//   node media/upload-r2.mjs --local-out <dir>    copy to a local directory for preview (no network)
//   node media/upload-r2.mjs --live               real upload; needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
//                                                 R2_SECRET_ACCESS_KEY, R2_BUCKET in the environment
//
// Idempotency: key = relative path under web/public/media. Each object carries metadata sha256 + size.
// A HEAD request is made first; the object is skipped when sha256 metadata (or ContentLength+ETag md5) matches.
// Credential values are never printed or logged.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_ENV = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];

export function listMedia(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.webp')) {
        const buf = fs.readFileSync(p);
        out.push({ key: path.relative(dir, p).split(path.sep).join('/'), file: p, size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), md5: crypto.createHash('md5').update(buf).digest('hex') });
      }
    }
  };
  walk(dir);
  return out;
}

export function missingEnv(env = process.env) {
  return REQUIRED_ENV.filter((k) => !env[k]);
}

/** Decide skip/upload given HEAD result (null = not found). */
export function needsUpload(item, head) {
  if (!head) return 'new';
  if (head.metadata?.sha256 === item.sha256) return null;
  if (head.contentLength === item.size && String(head.etag ?? '').replace(/"/g, '') === item.md5) return null;
  return 'changed';
}

export function copyLocal(items, outDir) {
  let copied = 0, skipped = 0;
  for (const it of items) {
    const dest = path.join(outDir, it.key);
    if (fs.existsSync(dest) && fs.statSync(dest).size === it.size && fs.readFileSync(dest).equals(fs.readFileSync(it.file))) { skipped++; continue; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(it.file, dest);
    copied++;
  }
  return { copied, skipped };
}

async function liveUpload(items, env, log) {
  const { S3Client, HeadObjectCommand, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
  });
  const stats = { uploaded: 0, skipped: 0, failed: 0 };
  for (const it of items) {
    try {
      let head = null;
      try {
        const h = await client.send(new HeadObjectCommand({ Bucket: env.R2_BUCKET, Key: it.key }));
        head = { contentLength: h.ContentLength, etag: h.ETag, metadata: h.Metadata };
      } catch (e) {
        if (!(e?.$metadata?.httpStatusCode === 404 || e?.name === 'NotFound')) throw e;
      }
      const why = needsUpload(it, head);
      if (!why) { stats.skipped++; log(`  = skip     ${it.key}`); continue; }
      await client.send(new PutObjectCommand({
        Bucket: env.R2_BUCKET, Key: it.key, Body: fs.readFileSync(it.file), ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable', Metadata: { sha256: it.sha256 },
      }));
      stats.uploaded++;
      log(`  ↑ ${why.padEnd(8)} ${it.key}`);
    } catch (e) {
      stats.failed++;
      log(`  ✖ failed   ${it.key}: ${e?.name ?? 'Error'}`); // never print e.message (could echo request details)
    }
  }
  return stats;
}

export async function main(argv = process.argv.slice(2), env = process.env, log = console.log) {
  const { values: o } = parseArgs({ args: argv, options: {
    dir: { type: 'string', default: path.join(ROOT, 'web/public/media') },
    'dry-run': { type: 'boolean', default: false },
    live: { type: 'boolean', default: false },
    'local-out': { type: 'string' },
  } });
  if (!fs.existsSync(o.dir)) { log(`media directory not found: ${o.dir} (run media/generate.mjs first)`); return 1; }
  const items = listMedia(o.dir);
  const bytes = items.reduce((a, i) => a + i.size, 0);
  if (o['local-out']) {
    const r = copyLocal(items, path.resolve(o['local-out']));
    log(`local-out: ${r.copied} copied, ${r.skipped} unchanged → ${o['local-out']} (no network)`);
    return 0;
  }
  if (!o.live || o['dry-run']) {
    log(`DRY RUN (no network calls). ${items.length} object(s), ${(bytes / 1024).toFixed(0)} KiB would be considered:`);
    for (const it of items) log(`  would upload  ${it.key}  (${it.size} B, sha256 ${it.sha256.slice(0, 12)}…)`);
    const miss = missingEnv(env);
    log(miss.length ? `env check: missing ${miss.join(', ')} (required for --live)` : 'env check: all R2_* variables are set (values not shown)');
    log('Use --live to perform the real upload. Existing identical objects are skipped via HEAD + sha256 metadata.');
    return 0;
  }
  const miss = missingEnv(env);
  if (miss.length) { log(`refusing live upload: missing environment variables: ${miss.join(', ')}`); return 2; }
  log(`LIVE upload to bucket "${env.R2_BUCKET}" (${items.length} objects)`);
  const s = await liveUpload(items, env, log);
  log(`done: uploaded=${s.uploaded} skipped=${s.skipped} failed=${s.failed}`);
  return s.failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main());
