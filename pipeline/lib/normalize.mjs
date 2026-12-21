// FR-03: ingredient normalization engine.
// Maps free-form Italian / Japanese ingredient strings onto canonical keys.
import fs from 'node:fs';

/** Fold a string for matching: NFKC, lowercase, strip accents, hiragana→katakana, collapse punctuation. */
export function foldKey(input) {
  let s = String(input ?? '').normalize('NFKC').toLowerCase();
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC'); // accents (è → e)
  // hiragana → katakana so "なす" and "ナス" collide
  s = s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  s = s.replace(/[’'`´]/g, "'");
  s = s.replace(/[・･·]/g, ''); // middle dots inside katakana names
  s = s.replace(/[\s　]+/g, ' ');
  return s.trim();
}

/** Remove parentheticals and trailing quantity noise: "Guanciale (150 g)" → "Guanciale". */
export function stripNoise(raw) {
  let s = String(raw ?? '').normalize('NFKC');
  s = s.replace(/[（(][^）)]*[）)]/g, ' ');
  s = s.replace(/\bq\.?\s?b\.?\b/gi, ' ');
  s = s.replace(/\b\d+([.,]\d+)?\s?(g|gr|kg|ml|cl|l|cucchiai?|cucchiaini?|spicchi?|fette|foglie|rametti?|pizzico|mazzetto|bustina)\b/gi, ' ');
  s = s.replace(/[\d.,/]+\s?(g|kg|ml|個|本|枚|片|かけ|束|適量)/g, ' ');
  s = s.replace(/[,;:]+$/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

/** Italian singular/plural candidates for a folded key (generous, dictionary decides). */
export function pluralVariants(key) {
  const out = new Set([key]);
  const words = key.split(' ');
  const last = words[words.length - 1];
  const head = words.slice(0, -1).join(' ');
  const mk = (w) => (head ? `${head} ${w}` : w);
  if (/[a-z]{3,}/.test(last)) {
    const stem = last.slice(0, -1);
    const end = last.slice(-1);
    if (end === 'i') { out.add(mk(stem + 'o')); out.add(mk(stem + 'e')); out.add(mk(stem + 'a')); }
    if (end === 'e') { out.add(mk(stem + 'a')); out.add(mk(stem + 'i')); out.add(mk(stem + 'o')); }
    if (end === 'a' || end === 'o') { out.add(mk(stem + 'i')); out.add(mk(stem + 'e')); }
    if (last.endsWith('che')) out.add(mk(last.slice(0, -3) + 'ca'));
    if (last.endsWith('chi')) out.add(mk(last.slice(0, -3) + 'co'));
    if (last.endsWith('ghe')) out.add(mk(last.slice(0, -3) + 'ga'));
  }
  // "pomodori pelati" -> also fold both words
  if (words.length > 1) {
    const sing = words.map((w) => (w.length > 3 && w.endsWith('i') ? w.slice(0, -1) + 'o' : w)).join(' ');
    out.add(sing);
  }
  return [...out];
}

export function loadDictionary(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/**
 * Build the resolver. Returns { resolve(raw) -> canonical|null, index, collisions }.
 * collisions: alias keys claimed by two different canonicals (a dictionary bug).
 */
export function buildResolver(dictionary) {
  const index = new Map();
  const collisions = [];
  const claim = (key, canonical, source) => {
    if (!key) return;
    const prev = index.get(key);
    if (prev && prev !== canonical) collisions.push({ key, a: prev, b: canonical, source });
    else index.set(key, canonical);
  };
  for (const canonical of Object.keys(dictionary).sort()) {
    const e = dictionary[canonical];
    claim(foldKey(canonical.replace(/-/g, ' ')), canonical, 'canonical');
    claim(foldKey(e.label_ja), canonical, 'label_ja');
    claim(foldKey(e.label_it), canonical, 'label_it');
    for (const a of e.aliases ?? []) claim(foldKey(a), canonical, 'alias');
  }
  // Remove noise-only stripped keys too (e.g. "ベーコン（燻製）" handled at resolve time).
  function resolve(raw) {
    if (raw == null) return null;
    const direct = foldKey(raw);
    if (index.has(direct)) return index.get(direct);
    const cleaned = foldKey(stripNoise(raw));
    for (const cand of [cleaned, ...pluralVariants(cleaned)]) if (index.has(cand)) return index.get(cand);
    for (const cand of pluralVariants(direct)) if (index.has(cand)) return index.get(cand);
    return null;
  }
  return { resolve, index, collisions };
}

/**
 * Find ingredient mentions inside free text (used by extraction): longest alias wins.
 * Returns canonical or null.
 */
export function findInText(resolver, text) {
  const folded = foldKey(stripNoise(text));
  let best = null;
  for (const [key, canonical] of resolver.index) {
    if (key.length < 3) continue;
    const re = /[゠-ヿ一-鿿]/.test(key) ? null : new RegExp(`(^|[^a-z])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`);
    const hit = re ? re.test(folded) : folded.includes(key);
    if (hit && (!best || key.length > best.key.length)) best = { key, canonical };
  }
  return best?.canonical ?? null;
}
