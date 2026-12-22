// Loads source records, applies authenticity filter, normalizes ingredients, formats steps.
import fs from 'node:fs';
import path from 'node:path';
import { buildResolver } from './normalize.mjs';
import { checkAuthenticity, finalScore } from './authenticity.mjs';
import { formatSteps } from './steps.mjs';

/** Read every *.json under dir (object or array of objects). Sorted for determinism. */
export function loadSourceRecords(dir) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  const records = [];
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const r of Array.isArray(data) ? data : [data]) records.push({ ...r, __file: f });
  }
  return records;
}

const stripParen = (s) => s.replace(/（[^）]*）/g, '').trim();

export function normalizeRecord(rec, dictionary, resolver) {
  const merged = new Map();
  const unresolved = [];
  for (const ing of rec.ingredients ?? []) {
    const canonical = ing.canonical ?? resolver.resolve(ing.name);
    if (!canonical) unresolved.push(ing.name ?? '(no name)');
    const key = canonical ?? `__unresolved:${ing.name}`;
    const required = ing.required !== false;
    if (merged.has(key)) {
      const m = merged.get(key);
      m.required = m.required || required;
      if (ing.amount_label && !m.amount_label.includes(ing.amount_label)) m.amount_label += `／${ing.amount_label}`;
    } else {
      merged.set(key, { canonical: canonical ?? null, required, amount_label: ing.amount_label ?? '', ...(canonical ? {} : { unresolved_name: ing.name }) });
    }
  }
  const ingredients = [...merged.values()];
  const terms = ingredients
    .filter((i) => i.canonical && dictionary[i.canonical])
    .map((i) => ({ ja: stripParen(dictionary[i.canonical].label_ja), it: dictionary[i.canonical].label_it }));
  const steps_ja = formatSteps(rec.steps_ja ?? [], terms);
  const sc = finalScore(rec);
  return {
    recipe: {
      slug: rec.slug,
      title_ja: rec.title_ja,
      title_it: rec.title_it,
      region: rec.region,
      category: rec.category,
      authenticity_score: sc.score,
      source_url: rec.source_url,
      image_key: rec.image_key ?? `recipes/${rec.slug}.webp`,
      ingredients,
      steps_ja,
      notes_alt: rec.notes_alt ?? [],
    },
    meta: { source_name: rec.source_name ?? '', computed_score: sc.computed, score_parts: sc.parts, score_override: sc.override, unresolved, file: rec.__file },
  };
}

/**
 * Full normalization stage.
 * @returns {{recipes, excluded, metas, collisions}}
 */
export function normalizeAll(sourceRecords, dictionary) {
  const resolver = buildResolver(dictionary);
  const recipes = [];
  const excluded = [];
  const metas = {};
  for (const rec of sourceRecords) {
    const verdict = checkAuthenticity(rec);
    // curator override: `"exclude": true` (+ optional `exclude_reason`) marks shortcut/light/substitute variants
    if (rec.exclude === true) verdict.hits.push({ rule: 'curated-exclude', why: rec.exclude_reason ?? '採録者判断による除外', term: 'exclude:true', field: 'curation' }), verdict.excluded = true;
    if (verdict.excluded) {
      excluded.push({ slug: rec.slug ?? '(none)', title_it: rec.title_it ?? '', title_ja: rec.title_ja ?? '', file: rec.__file, hits: verdict.hits });
      continue;
    }
    const { recipe, meta } = normalizeRecord(rec, dictionary, resolver);
    recipes.push(recipe);
    // duplicate slugs keep both entries (the validator must see and reject them)
    (metas[recipe.slug] ??= []).push(meta);
  }
  return { recipes, excluded, metas, collisions: resolver.collisions };
}

export function excludedReportMarkdown(excluded, total) {
  const lines = ['# 除外レポート（正統派フィルタ / FR-02）', '', `- 入力レコード: ${total}`, `- 除外: ${excluded.length}`, `- 採用: ${total - excluded.length}`, ''];
  if (!excluded.length) lines.push('除外対象はありません。');
  else {
    lines.push('| slug | イタリア語原題 | 除外理由（ルール: 検出語 @ フィールド） |', '| --- | --- | --- |');
    for (const e of excluded) lines.push(`| ${e.slug} | ${e.title_it} | ${e.hits.map((h) => `${h.rule}: “${h.term}” @ ${h.field}`).join('<br>')} |`);
  }
  return lines.join('\n') + '\n';
}
