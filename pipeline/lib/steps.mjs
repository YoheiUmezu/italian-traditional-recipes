// Bilingual step formatting (FR-03): Japanese steps with Italian culinary terms inline,
// e.g. "グアンチャーレ（guanciale）". Notes/alternatives live ONLY in notes_alt.
import { foldKey } from './normalize.mjs';

/** Italian culinary technique glossary: Japanese term → Italian term. */
export const TERM_GLOSSARY = {
  'ソフリット': 'soffritto',
  'アルデンテ': 'al dente',
  'マンテカーレ': 'mantecare',
  'ラグー': 'ragù',
  'ベシャメッラ': 'besciamella',
  'グレモラータ': 'gremolata',
  'パスタの茹で汁': "acqua di cottura",
};

const NOTE_LEAK = /代用|代替|アレンジ|※|substitut|in alternativa|oppure puoi|variante|お好みで.*(?:代わり|置き換え)|でも可|でもよい|でも良い/;

/** Strip explicit markers: [[グアンチャーレ|guanciale]] → グアンチャーレ（guanciale） */
function expandMarkers(text) {
  return text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$1（$2）');
}

/** Does text at index end already carry a (…) gloss? */
function alreadyGlossed(text, endIdx) {
  return text.slice(endIdx, endIdx + 1) === '（';
}

/**
 * Format steps for one recipe.
 * @param {string[]} steps raw Japanese steps (may include [[ja|it]] markers)
 * @param {Array<{ja:string,it:string}>} terms ingredient label pairs for this recipe (+ glossary)
 * @returns {string[]} formatted steps (idempotent: running twice yields the same text)
 */
export function formatSteps(steps, terms) {
  const glossary = [...terms, ...Object.entries(TERM_GLOSSARY).map(([ja, it]) => ({ ja, it }))]
    .filter((t) => t.ja && t.it && [...t.ja].length >= 3)
    .sort((a, b) => b.ja.length - a.ja.length);
  const done = new Set(); // gloss each term once per recipe, at first occurrence
  const out = [];
  for (const raw of steps) {
    let text = expandMarkers(String(raw).normalize('NFC').trim());
    // register markers already expanded so we do not gloss them again
    for (const t of glossary) if (text.includes(`${t.ja}（${t.it}）`)) done.add(t.ja);
    for (const t of glossary) {
      if (done.has(t.ja)) continue;
      let from = 0;
      for (;;) {
        const i = text.indexOf(t.ja, from);
        if (i < 0) break;
        const end = i + t.ja.length;
        if (alreadyGlossed(text, end)) { done.add(t.ja); break; }
        text = `${text.slice(0, end)}（${t.it}）${text.slice(end)}`;
        done.add(t.ja);
        break;
      }
    }
    out.push(text);
  }
  return out;
}

/** True when a step line looks like it carries substitution/alternative commentary. */
export function leaksAlternative(step) {
  return NOTE_LEAK.test(foldKey(step)) || NOTE_LEAK.test(step);
}
