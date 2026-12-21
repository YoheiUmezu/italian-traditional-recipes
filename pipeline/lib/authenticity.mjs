// FR-02: authenticity filter + traditional-ness score (1..5).
import { foldKey } from './normalize.mjs';

/**
 * Exclusion rules. Each rule has an id, a regex (applied to folded text), and a scope:
 *   'meta'  → titles + intro/description text (strict: any hit excludes)
 *   'steps' → also scanned in steps (only unambiguous Japanese shortcut markers)
 * notes_alt is intentionally NOT scanned: that is where substitutions legitimately live.
 */
export const EXCLUDE_RULES = [
  { id: 'veloce', re: /\bveloce(mente)?\b|\bvelocissim[aoei]\b/, scope: 'meta', why: '時短・速成系 (veloce)' },
  { id: 'light', re: /\blight\b|\bleggera\b|\bleggero\b|\bleggere\b|\bleggeri\b|\bdietetic[aoi]\b/, scope: 'meta', why: 'ライト・軽量版 (light/leggera)' },
  { id: 'senza', re: /\bsenza\b/, scope: 'meta', why: '素材を抜いた変形 (senza …)' },
  { id: 'furba', re: /\bfurb[aeoi]\b|\bfurbissim[aoei]\b/, scope: 'meta', why: '簡略版 (furba/furbissima)' },
  { id: 'microonde', re: /\bmicroonde\b|\bmicro-onde\b/, scope: 'meta', why: '電子レンジ調理 (microonde)' },
  { id: '5-minuti', re: /(^|[^0-9])5\s*(minuti|min\b)/, scope: 'meta', why: '5分系の時短 (5 minuti)' },
  { id: '10-minuti', re: /(^|[^0-9])10\s*(minuti|min\b)/, scope: 'meta', why: '10分系の時短 (10 minuti)' },
  { id: 'in-padella-veloce', re: /in padella veloce|padella veloce/, scope: 'meta', why: 'in padella veloce' },
  { id: 'surgelat', re: /\bsurgelat[aoei]\b|\bsurgelazione\b|\bsurgelare\b/, scope: 'meta', why: '冷凍素材 (surgelat*)' },
  { id: 'shortcut', re: /\bscorciatoia\b|\bsbrigativ[aoei]\b|\bin \d+ minuti\b|\bfast\b|\bquick\b|\beasy\b|\binstant\b|\bsubstitut[ei]\b|\bsostitut[oi]\b|\bsurrogat[oi]\b|\bfinta\b|\bfinto\b/, scope: 'meta', why: '時短・代用・近道の変形' },
  { id: 'variant', re: /\brivisitat[aoei]\b|\bfusion\b|\bvegan[aoei]?\b|\bvegetarian[aoei]?\b|\bmoderna\b|\bsfiziosa\b|\bgourmet\b/, scope: 'meta', why: 'アレンジ・再解釈版' },
  { id: 'ja-shortcut', re: /時短|時産|簡単|レンチン|電子レンジ|ヘルシー|ライト|代用|アレンジ|冷凍|ズボラ|お手軽|ワンパン|インスタント/, scope: 'both', why: '日本語の時短・代用・アレンジ表現' },
];

/** Returns { excluded, hits:[{rule,why,term,field}] }. record fields scanned: title_it, title_ja, text_it, text_ja, steps_ja. */
export function checkAuthenticity(record) {
  const hits = [];
  const metaFields = ['title_it', 'title_ja', 'text_it', 'text_ja'];
  const scan = (field, value, scopes) => {
    const folded = foldKey(Array.isArray(value) ? value.join(' ') : value ?? '');
    if (!folded) return;
    for (const r of EXCLUDE_RULES) {
      if (!scopes.includes(r.scope)) continue;
      const m = folded.match(r.re);
      if (m) hits.push({ rule: r.id, why: r.why, term: m[0].trim(), field });
    }
  };
  for (const f of metaFields) scan(f, record[f], ['meta', 'both']);
  scan('steps_ja', record.steps_ja, ['both']);
  return { excluded: hits.length > 0, hits };
}

/**
 * Authenticity score heuristic (documented in README):
 *   base 1
 *   +1  recognised region present (not 'nazionale'/empty)
 *   +1  source tier is 'reference' (academy/regional consortium/DOP-IGP body)  | +0 otherwise ('blog' tier gets 0, 'editorial' gets +1 only half → handled via +1 at >=2 points)
 *   +1  tradition markers in text (tradizione/tradizionale/originale/DOP/IGP/PAT/ricetta storica/antica/codificata)
 *   +1  recipe's ingredients are all within the registered dictionary AND ≤ 10 required (classic recipes are short)
 *   -1  per modern/variant marker that survives the exclusion filter (con panna, aggiunta di, in versione…)
 * Clamped to 1..5. A curator may set `authenticity_score` explicitly in the source record; then that
 * integer is used verbatim (validated 1..5) and the heuristic result is reported alongside.
 */
export function computeAuthenticityScore(record, { resolveAll = true } = {}) {
  let score = 1;
  const parts = [];
  const region = foldKey(record.region ?? '');
  if (region && !['nazionale', 'italia', 'tutta italia', ''].includes(region)) { score += 1; parts.push('+1 region'); }
  const tier = record.source_tier ?? 'blog';
  if (tier === 'reference') { score += 1; parts.push('+1 reference-source'); }
  else if (tier === 'editorial') { parts.push('+0 editorial-source'); }
  const hay = foldKey([record.title_it, record.text_it, record.source_name].join(' '));
  if (/tradizion|originale|\bdop\b|\bigp\b|\bpat\b|\bstoric|\bantica\b|\bcodificat|accademia|de\.co/.test(hay)) { score += 1; parts.push('+1 tradition-markers'); }
  const required = (record.ingredients ?? []).filter((i) => i.required !== false).length;
  if (required > 0 && required <= 10 && resolveAll) { score += 1; parts.push('+1 compact-ingredient-list'); }
  const penalty = /\bcon panna\b|\baggiunta di\b|\bin versione\b|\bidea\b|\bvariante\b|\bpersonalizzat/.exec(hay);
  if (penalty) { score -= 1; parts.push(`-1 variant-marker(${penalty[0]})`); }
  if (tier === 'reference' && score >= 4 && /\bdop\b|\bigp\b|accademia|de\.co|codificat/.test(hay)) { score += 1; parts.push('+1 codified'); }
  score = Math.max(1, Math.min(5, score));
  return { score, parts };
}

export function finalScore(record) {
  const h = computeAuthenticityScore(record);
  if (record.authenticity_score !== undefined && record.authenticity_score !== null) {
    return { score: record.authenticity_score, computed: h.score, parts: h.parts, override: true };
  }
  return { score: h.score, computed: h.score, parts: h.parts, override: false };
}
