// Non-photographic placeholder art: authored SVG (warm parchment palette, Italian labels), rendered by sharp.
// Real photos from raw/images replace these when supplied (see media/generate.mjs --originals).
export const PALETTE = {
  parchment: '#f3ead8', parchmentDeep: '#e6d9bd', espresso: '#2a1b12', terracotta: '#b0502a', olive: '#5a6132',
  ochre: '#b4842a', wine: '#6c2b32', sea: '#2f6064', wheat: '#a98a52', rose: '#a4585a', umber: '#6b4a32',
};
const FONT = "'Cormorant Garamond', Georgia, 'Times New Roman', serif";

export const CATEGORY_TONE = {
  carne: PALETTE.wine, salumi: PALETTE.terracotta, pesce: PALETTE.sea, verdura: PALETTE.olive, frutta: PALETTE.ochre,
  formaggio: PALETTE.ochre, 'latticini-uova': PALETTE.umber, 'pasta-riso': PALETTE.wheat, farine: PALETTE.wheat,
  erbe: PALETTE.olive, spezie: PALETTE.terracotta, 'olio-aceto': PALETTE.olive, legumi: PALETTE.umber, dispensa: PALETTE.umber,
  vino: PALETTE.wine, pasticceria: PALETTE.rose,
  antipasto: PALETTE.olive, primo: PALETTE.terracotta, secondo: PALETTE.wine, contorno: PALETTE.olive, zuppa: PALETTE.umber, lievitato: PALETTE.wheat, dolce: PALETTE.rose,
};

// 100×100 line icons (stroke only, with a light tint fill where a mass is implied).
const ICONS = {
  carne: (t) => `<path d="M22 58c-6-16 6-32 26-34 20-2 34 8 30 26-3 14-18 24-34 22-10-1-19-5-22-14z" fill="${t}22"/><circle cx="46" cy="46" r="8"/><path d="M70 28l10-8m-4 14l12-2"/>`,
  salumi: (t) => `<rect x="14" y="38" width="70" height="26" rx="13" transform="rotate(-18 50 50)" fill="${t}22"/><path d="M36 33l6 34M54 28l6 34M72 24l6 32" /><path d="M16 70l-4 6m10-4l-2 8"/>`,
  pesce: (t) => `<path d="M12 50c14-22 40-26 60-8l16-14v44L72 58c-20 18-46 14-60-8z" fill="${t}22"/><circle cx="32" cy="46" r="2.6"/><path d="M48 38c4 8 4 16 0 24M58 40c3 6 3 14 0 20"/>`,
  verdura: (t) => `<path d="M50 24c14 12 26 24 26 40 0 12-10 20-26 20S24 76 24 64c0-16 12-28 26-40z" fill="${t}22"/><path d="M50 24v8M38 40c-4 12-4 26 2 40M62 40c4 12 4 26-2 40M50 84v8M44 90l-6 4M56 90l6 4"/>`,
  frutta: (t) => `<path d="M18 52c0-16 14-28 32-28s32 12 32 28-14 28-32 28-32-12-32-28z" fill="${t}22"/><path d="M12 50l6 2M88 50l-6 2"/><path d="M50 24c6-8 14-10 22-8-2 8-10 12-22 8z"/>`,
  formaggio: (t) => `<path d="M14 62l66-30 8 26v14H14z" fill="${t}22"/><path d="M14 62l74-4"/><circle cx="40" cy="70" r="4"/><circle cx="62" cy="68" r="3"/><circle cx="52" cy="53" r="3"/>`,
  'latticini-uova': (t) => `<path d="M50 14c-16 0-26 24-26 40 0 16 12 28 26 28s26-12 26-28c0-16-10-40-26-40z" fill="${t}22"/><path d="M38 40c2-8 6-14 12-16"/>`,
  'pasta-riso': (t) => `<ellipse cx="50" cy="58" rx="34" ry="20" fill="${t}22"/><path d="M26 56c0-10 10-16 24-16s24 6 24 16-10 14-24 14-20-4-20-10 8-10 18-10 16 4 14 8"/>`,
  farine: (t) => `<path d="M50 90V30"/><path d="M50 30c-8-4-10-12-8-18 8 2 12 8 8 18zM50 30c8-4 10-12 8-18-8 2-12 8-8 18z" fill="${t}22"/><path d="M50 50c-10-2-16-8-16-16 10 0 16 6 16 16zM50 50c10-2 16-8 16-16-10 0-16 6-16 16zM50 70c-10-2-16-8-16-16 10 0 16 6 16 16zM50 70c10-2 16-8 16-16-10 0-16 6-16 16z" fill="${t}22"/>`,
  erbe: (t) => `<path d="M50 90c0-24 2-44 6-64"/><path d="M50 74c-14-2-22-10-22-20 12 0 22 6 22 20zM52 58c14-2 20-10 20-20-12 0-20 6-20 20zM54 42c-10-2-16-8-16-16 10 0 16 6 16 16z" fill="${t}22"/>`,
  spezie: (t) => `<circle cx="36" cy="58" r="16" fill="${t}22"/><circle cx="64" cy="58" r="16" fill="${t}22"/><circle cx="50" cy="36" r="16" fill="${t}22"/><circle cx="36" cy="58" r="2"/><circle cx="64" cy="58" r="2"/><circle cx="50" cy="36" r="2"/>`,
  'olio-aceto': (t) => `<path d="M42 16h16v14l8 12v40c0 4-4 8-8 8H42c-4 0-8-4-8-8V42l8-12z" fill="${t}22"/><path d="M42 30h16M34 58h32"/><path d="M50 66c-4 5-4 9 0 9s4-4 0-9z"/>`,
  legumi: (t) => `<path d="M16 66C20 36 50 20 84 24c-4 30-34 48-68 42z" fill="${t}22"/><circle cx="36" cy="54" r="5"/><circle cx="52" cy="46" r="5"/><circle cx="68" cy="38" r="5"/>`,
  dispensa: (t) => `<rect x="26" y="34" width="48" height="52" rx="8" fill="${t}22"/><rect x="30" y="20" width="40" height="14" rx="3"/><path d="M26 52h48M26 70h48"/>`,
  vino: (t) => `<path d="M30 14h40c2 22-4 40-20 42-16-2-22-20-20-42z" fill="${t}22"/><path d="M30 34h40M50 56v28M34 86h32"/>`,
  pasticceria: (t) => `<path d="M22 44h48v14c0 14-10 24-24 24s-24-10-24-24z" fill="${t}22"/><path d="M70 48h6c6 0 8 14-4 16M16 90h60"/><path d="M36 36c-4-5 4-8 0-14M50 36c-4-5 4-8 0-14M62 36c-4-5 4-8 0-14"/>`,
  // courses
  antipasto: (t) => ICONS.verdura(t), primo: (t) => ICONS['pasta-riso'](t), secondo: (t) => ICONS.carne(t),
  contorno: (t) => ICONS.erbe(t), zuppa: (t) => `<path d="M14 50h72c0 20-14 32-36 32S14 70 14 50z" fill="${t}22"/><path d="M34 40c-4-6 4-8 0-14M50 40c-4-6 4-8 0-14M66 40c-4-6 4-8 0-14"/>`, lievitato: (t) => ICONS.farine(t), dolce: (t) => ICONS.pasticceria(t),
  recipe: (t) => `<circle cx="50" cy="52" r="32" fill="${t}18"/><circle cx="50" cy="52" r="20"/><path d="M14 20v22M20 20v22M26 20v22M20 42v38M86 20c-8 6-8 20 0 26v34"/>`,
};

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function wrap(text, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

function icon(key, tone, x, y, size) {
  const fn = ICONS[key] ?? ICONS.dispensa;
  return `<g transform="translate(${x} ${y}) scale(${size / 100})" fill="none" stroke="${tone}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${fn(tone)}</g>`;
}

/** Square ingredient thumbnail. */
export function ingredientSvg({ label_it, category }, size = 192) {
  const tone = CATEGORY_TONE[category] ?? PALETTE.umber;
  const lines = wrap(label_it, 21).slice(0, 2);
  const ty = size - 14 - (lines.length - 1) * 17;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<rect width="${size}" height="${size}" fill="${PALETTE.parchment}"/>
<rect x="6" y="6" width="${size - 12}" height="${size - 12}" rx="10" fill="none" stroke="${tone}" stroke-opacity=".45" stroke-width="1.4"/>
${icon(category, tone, size / 2 - 46, 24, 92)}
${lines.map((l, i) => `<text x="${size / 2}" y="${ty + i * 17}" text-anchor="middle" font-family="${FONT}" font-style="italic" font-weight="600" font-size="16" fill="${PALETTE.espresso}">${esc(l)}</text>`).join('')}
</svg>`;
}

/** Category fallback (ingredient category or recipe course). */
export function fallbackSvg({ key, label_it, kind }, w, h) {
  const tone = CATEGORY_TONE[key] ?? PALETTE.umber;
  const big = kind === 'recipe' || kind === 'course';
  const sz = Math.min(w, h) * (big ? 0.34 : 0.46);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="${PALETTE.parchmentDeep}"/>
<rect x="10" y="10" width="${w - 20}" height="${h - 20}" fill="none" stroke="${tone}" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="2 5"/>
${icon(key, tone, w / 2 - sz / 2, h / 2 - sz / 2 - (big ? 16 : 8), sz)}
<text x="${w / 2}" y="${h - (big ? 52 : 18)}" text-anchor="middle" font-family="${FONT}" font-style="italic" font-weight="600" font-size="${big ? 28 : 15}" fill="${PALETTE.espresso}">${esc(label_it)}</text>
</svg>`;
}

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/** 720×540 recipe placeholder: typographic plate card. */
export function recipeSvg({ slug, title_it, region, category }, w = 720, h = 540) {
  const tone = CATEGORY_TONE[category] ?? PALETTE.terracotta;
  const tones = [PALETTE.terracotta, PALETTE.olive, PALETTE.wine, PALETTE.ochre, PALETTE.sea];
  const accent = tones[hash(slug) % tones.length];
  const lines = wrap(title_it, 20).slice(0, 3);
  const regionIt = (region.match(/（([^）]+)）/) ?? [, region])[1];
  const y0 = 330 - (lines.length - 1) * 22;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="${PALETTE.parchment}"/>
<rect x="18" y="18" width="${w - 36}" height="${h - 36}" fill="none" stroke="${accent}" stroke-width="2"/>
<rect x="28" y="28" width="${w - 56}" height="${h - 56}" fill="none" stroke="${accent}" stroke-opacity=".5" stroke-width="1"/>
<circle cx="${w / 2}" cy="170" r="92" fill="${accent}" fill-opacity=".10"/>
<circle cx="${w / 2}" cy="170" r="92" fill="none" stroke="${accent}" stroke-width="1.6"/>
<circle cx="${w / 2}" cy="170" r="74" fill="none" stroke="${accent}" stroke-opacity=".5" stroke-width="1"/>
${icon(category, tone, w / 2 - 55, 115, 110)}
${lines.map((l, i) => `<text x="${w / 2}" y="${y0 + i * 46}" text-anchor="middle" font-family="${FONT}" font-style="italic" font-weight="600" font-size="42" fill="${PALETTE.espresso}">${esc(l)}</text>`).join('')}
<path d="M${w / 2 - 50} ${y0 + lines.length * 46 - 10}h100" stroke="${accent}" stroke-width="1.5"/>
<text x="${w / 2}" y="${h - 62}" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="20" letter-spacing="3" fill="${accent}">${esc(regionIt.toUpperCase())}</text>
</svg>`;
}
