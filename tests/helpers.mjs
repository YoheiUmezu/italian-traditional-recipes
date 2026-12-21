import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const tmp = (p = 'irt-') => fs.mkdtempSync(path.join(os.tmpdir(), p));
export const dict = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ingredients.dictionary.json'), 'utf8'));
export const categories = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'data/categories.json'), 'utf8'));
export function cli(args, env = {}) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'pipeline/cli.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** A minimal valid source record. */
export const goodRecord = (over = {}) => ({
  slug: 'test-dish', title_ja: 'テスト料理', title_it: 'Piatto di prova', region: 'ラツィオ（Lazio）', category: 'primo',
  source_url: 'https://it.wikipedia.org/wiki/Test', source_name: 'Test', source_tier: 'reference', text_it: 'Ricetta tradizionale.',
  ingredients: [{ name: 'Guanciale', required: true, amount_label: '100 g' }, { name: 'spaghetti', required: true, amount_label: '200 g' }],
  steps_ja: ['グアンチャーレを炒める。', 'スパゲッティを茹でる。'], notes_alt: [], ...over,
});
export function writeSource(dir, records) { fs.writeFileSync(path.join(dir, 'recs.json'), JSON.stringify(records)); }
export function pipelineArgs(dirs, extra = []) {
  return ['all', '--quiet', '--source', dirs.source, '--db', path.join(dirs.work, 'db.sqlite'), '--out', path.join(dirs.work, 'out'), '--build', path.join(dirs.work, 'build'), ...extra];
}
