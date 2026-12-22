// Extraction step: raw HTML → draft source record. Prefers schema.org JSON-LD Recipe, falls back to DOM heuristics.
import * as cheerio from 'cheerio';

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function findRecipeNode(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) { for (const n of node) { const f = findRecipeNode(n); if (f) return f; } return null; }
  const t = asArray(node['@type']);
  if (t.includes('Recipe')) return node;
  if (node['@graph']) return findRecipeNode(node['@graph']);
  return null;
}

function flattenInstructions(ins) {
  const out = [];
  for (const i of asArray(ins)) {
    if (typeof i === 'string') out.push(...i.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý])/).map(clean));
    else if (i?.itemListElement) out.push(...flattenInstructions(i.itemListElement));
    else if (i?.text) out.push(clean(i.text));
    else if (i?.name) out.push(clean(i.name));
  }
  return out.filter(Boolean);
}

const AMOUNT_RE = /^\s*((?:\d+[.,/]?\d*\s?(?:g|gr|kg|ml|cl|l|dl|cucchiai?|cucchiaini?|spicchi?|fette|foglie|rametti?|bustine?|bustina|pizzico|mazzetto|costa|coste)?\b\.?)|(?:q\.?\s?b\.?)|(?:un pizzico|una presa|mezzo|mezza|un po'?)|(?:\d+\s*[½¼¾]?))\s*(?:di\s+|d')?/i;

/** "150 g di guanciale" → { name: 'guanciale', amount_label: '150 g' } */
export function splitIngredientLine(line) {
  const s = clean(line);
  const m = s.match(AMOUNT_RE);
  if (m && m[0].trim()) return { name: clean(s.slice(m[0].length)) || s, amount_label: clean(m[1]) };
  return { name: s, amount_label: 'q.b.' };
}


const TRAIL_UNITS = "g|gr|kg|mg|ml|cl|l|dl|cucchiai|cucchiaio|cucchiaini|cucchiaino|spicchi|spicchio|fette|fetta|foglie|foglia|rametti|rametto|teste|testa|pizzico|pizzichi|mazzetto|costa|coste|bustina|bustine|filetti|ciuffi|ciuffo|bicchiere|bicchieri|q\\.?\\s?b\\.?";
const TRAIL_RE = new RegExp(`\\s+((?:\\d+(?:[.,/]\\d+)?|\\d+\\s*[½¼¾]|[½¼¾])(?:\\s*(?:${TRAIL_UNITS}))?|q\\.?\\s?b\\.|un pizzico|una presa)\\s*$`, 'i');
/** GialloZafferano JSON-LD lists the amount AFTER the name ("Abbacchio 450 g"). */
export function splitTrailingAmount(line) {
  let s = clean(String(line).replace(/&frac12;/g, ' 1/2').replace(/&frac14;/g, ' 1/4').replace(/&frac34;/g, ' 3/4'));
  const m = s.match(TRAIL_RE);
  if (!m) return null;
  const name = s.slice(0, m.index).replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  if (!name) return null;
  const amount = m[1].trim();
  return { name, amount_label: /^q\.?\s?b\.?$/i.test(amount) ? 'q.b.' : amount };
}

export function slugify(title) {
  return clean(title).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function extractRecipeFromHtml(html, { url = '', source_name = '', source_tier = 'blog' } = {}) {
  const $ = cheerio.load(html);
  let recipeNode = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (recipeNode) return;
    try { recipeNode = findRecipeNode(JSON.parse($(el).contents().text())); } catch { /* ignore broken blocks */ }
  });
  let method = 'jsonld';
  let title, description, ingredientLines, steps, region;
  if (recipeNode) {
    title = clean(recipeNode.name);
    description = clean(recipeNode.description);
    ingredientLines = asArray(recipeNode.recipeIngredient).map(clean);
    steps = flattenInstructions(recipeNode.recipeInstructions);
    region = clean(asArray(recipeNode.recipeCuisine)[0] ?? '');
  }
  if (!recipeNode || !title || !ingredientLines?.length) {
    method = 'fallback';
    title = title || clean($('h1').first().text()) || clean($('meta[property="og:title"]').attr('content')) || clean($('title').text());
    description = description || clean($('meta[name="description"]').attr('content')) || clean($('meta[property="og:description"]').attr('content'));
    const ingSel = '[class*="ingredient" i] li, [itemprop="recipeIngredient"], ul.ingredienti li, .ingredienti li';
    ingredientLines = ingredientLines?.length ? ingredientLines : $(ingSel).map((_, e) => clean($(e).text())).get();
    const stepSel = '[class*="preparazione" i] li, [class*="instruction" i] li, [class*="step" i] p, [itemprop="recipeInstructions"] li, ol.preparazione li, .preparazione p';
    steps = steps?.length ? steps : $(stepSel).map((_, e) => clean($(e).text())).get();
  }
  const images = [];
  const ld = asArray(recipeNode?.image).map((i) => (typeof i === 'string' ? i : i?.url)).filter(Boolean);
  images.push(...ld);
  const og = $('meta[property="og:image"]').attr('content');
  if (og) images.push(og);
  const slug = slugify(title);
  return {
    slug,
    title_it: title,
    title_ja: '',
    region: region || '',
    category: '',
    source_url: url,
    source_name,
    source_tier,
    text_it: description,
    ingredients: ingredientLines.map((l) => ({ ...(splitTrailingAmount(l) ?? splitIngredientLine(l)), required: true })),
    steps_it: steps,
    steps_ja: [],
    notes_alt: [],
    needs_review: true,
    extraction: method,
    image_urls: [...new Set(images)],
  };
}
