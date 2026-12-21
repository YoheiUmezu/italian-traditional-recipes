import './styles.css';
import { buildIndex, suggest, matchRecipes, sortResults, SORTS, imageChain } from './search.js';

const CONFIG = { R2_BASE_URL: '/media', ...(window.APP_CONFIG ?? {}) };
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  pickCheck: '<svg class="pick__check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  ext: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};

const state = { recipes: [], ingredients: {}, categories: {}, index: [], selected: new Set(), region: '', course: '', sort: '', sortTouched: false, browseCat: '', expanded: new Set(), active: -1, suggestions: [] };

/* ---------- images: R2_BASE_URL + "/" + image_key → category fallback → recipe fallback ---------- */
function imgTag({ key, category, alt, cls = '', w, h, eager = false }) {
  const [src, fb1, fb2] = imageChain(CONFIG.R2_BASE_URL, key, category);
  return `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" width="${w}" height="${h}" ${eager ? '' : 'loading="lazy"'} decoding="async" data-fb1="${esc(fb1)}" data-fb2="${esc(fb2)}">`;
}
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const next = img.dataset.fb1 ? 'fb1' : img.dataset.fb2 ? 'fb2' : null;
  if (!next) { img.removeAttribute('src'); return; }
  const url = img.dataset[next];
  delete img.dataset[next];
  img.src = url;
}, true);

const ingThumb = (canonical, cls = 'thumb') => {
  const i = state.ingredients[canonical];
  return imgTag({ key: i.image_key, category: i.category, alt: '', cls, w: 44, h: 44 });
};

/* ---------- URL hash state (shareable, restores selection) ---------- */
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  for (const c of (p.get('i') ?? '').split(',').filter(Boolean)) if (state.ingredients[c]) state.selected.add(c);
  state.region = p.get('r') ?? '';
  state.course = p.get('c') ?? '';
  if (SORTS[p.get('s')]) { state.sort = p.get('s'); state.sortTouched = true; }
}
function writeHash() {
  const p = new URLSearchParams();
  if (state.selected.size) p.set('i', [...state.selected].join(','));
  if (state.region) p.set('r', state.region);
  if (state.course) p.set('c', state.course);
  if (state.sortTouched) p.set('s', state.sort);
  history.replaceState(null, '', p.toString() ? `#${p}` : location.pathname + location.search);
}

/* ---------- selection ---------- */
function toggleIngredient(c) {
  state.selected.has(c) ? state.selected.delete(c) : state.selected.add(c);
  renderAll();
}
function addIngredient(c) {
  state.selected.add(c);
  const input = $('#ing-input');
  input.value = '';
  closeList();
  renderAll();
  input.focus();
}

/* ---------- rendering: pantry ---------- */
function renderSelected() {
  const list = $('#selected-chips');
  list.innerHTML = [...state.selected].map((c) => {
    const i = state.ingredients[c];
    return `<li><button type="button" class="chip" data-remove="${esc(c)}" aria-label="${esc(i.label_ja)}を外す">${ingThumb(c)}<span>${esc(i.label_ja.replace(/（.*?）/g, ''))}</span>${ICON.x}</button></li>`;
  }).join('');
  $('#selected-empty').hidden = state.selected.size > 0;
  $('#clear-all').hidden = state.selected.size === 0;
  $('#selected-count').textContent = state.selected.size ? `${state.selected.size} 種` : '';
}

function renderBrowse() {
  const cats = state.categories.ingredient_categories;
  const used = new Set(Object.values(state.ingredients).map((i) => i.category));
  const keys = Object.keys(cats).filter((k) => used.has(k));
  if (!state.browseCat || !keys.includes(state.browseCat)) state.browseCat = keys.includes('salumi') ? 'salumi' : keys[0];
  $('#cat-tabs').innerHTML = keys.map((k) => `<button type="button" class="tab" data-cat="${k}" aria-pressed="${k === state.browseCat}">${esc(cats[k])}</button>`).join('');
  const items = Object.entries(state.ingredients).filter(([, i]) => i.category === state.browseCat).sort((a, b) => a[1].label_ja.localeCompare(b[1].label_ja, 'ja'));
  $('#cat-chips').innerHTML = items.map(([c, i]) => {
    const on = state.selected.has(c);
    return `<li><button type="button" class="pick" data-pick="${esc(c)}" aria-pressed="${on}">${ingThumb(c)}<span class="pick__label">${esc(i.label_ja.replace(/（.*?）/g, ''))}</span>${ICON.pickCheck}</button></li>`;
  }).join('');
}

/* ---------- autocomplete (combobox) ---------- */
function closeList() {
  const input = $('#ing-input');
  $('#ing-list').hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
  state.active = -1;
}
function renderList() {
  const input = $('#ing-input');
  const q = input.value;
  if (!q.trim()) return closeList();
  state.suggestions = suggest(state.index, q, state.selected, 8);
  const list = $('#ing-list');
  if (!state.suggestions.length) {
    list.innerHTML = `<li class="opt opt--none" role="option" aria-disabled="true">「${esc(q)}」に一致する食材がありません</li>`;
  } else {
    list.innerHTML = state.suggestions.map((s, n) => {
      const i = state.ingredients[s.canonical];
      const viaAlias = s.hit.kind === 'alias' ? `<b>${esc(s.hit.raw)}</b> · ` : '';
      return `<li id="opt-${n}" class="opt" role="option" aria-selected="${n === state.active}" data-add="${esc(s.canonical)}">${ingThumb(s.canonical)}<div><div class="opt__name">${esc(i.label_ja)}</div><div class="opt__sub">${viaAlias}${esc(i.label_it)}</div></div></li>`;
    }).join('');
  }
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}
function moveActive(delta) {
  if (!state.suggestions.length) return;
  state.active = (state.active + delta + state.suggestions.length) % state.suggestions.length;
  document.querySelectorAll('#ing-list .opt').forEach((el, n) => el.setAttribute('aria-selected', String(n === state.active)));
  $('#ing-input').setAttribute('aria-activedescendant', `opt-${state.active}`);
  $('#opt-' + state.active)?.scrollIntoView({ block: 'nearest' });
}

/* ---------- rendering: results ---------- */
const STEP_IT = (s) => esc(s).replace(/（([^）]*[A-Za-zÀ-ÿ][^）]*)）/g, '（<span class="it" lang="it">$1</span>）');

function cardHtml(m, hasSel) {
  const r = m.recipe;
  const open = state.expanded.has(r.slug);
  const dots = Array.from({ length: 5 }, (_, n) => `<i class="${n < r.authenticity_score ? 'on' : ''}"></i>`).join('');
  const pct = Math.round(m.rate * 100);
  const missing = m.missing.map((c) => `<li class="miss">${ingThumb(c)}<span>${esc(state.ingredients[c].label_ja.replace(/（.*?）/g, ''))}</span></li>`).join('');
  const match = hasSel
    ? `<div class="rate"><div class="rate__track" role="progressbar" aria-label="必須食材の一致率" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span class="rate__fill" style="--w:${pct}%"></span></div>
       <div class="rate__text">${pct}% <small>（${m.matchedRequired}/${m.totalRequired} 必須）</small></div></div>
       ${m.missing.length ? `<div class="missing"><span class="missing__label">不足 ${m.missing.length} 種</span><ul class="missing__items">${missing}</ul></div>` : `<p class="complete">${ICON.check}必須食材がすべて揃っています</p>`}`
    : `<p class="req-count">必須食材 ${m.totalRequired} 種・任意 ${m.totalOptional} 種</p>`;
  const ings = r.ingredients.map((x) => {
    const i = state.ingredients[x.canonical];
    const own = state.selected.has(x.canonical);
    return `<li>${ingThumb(x.canonical, 'thumb thumb--md')}<div><div class="ing__ja">${esc(i.label_ja)}${x.required ? '' : '<span class="ing__flag ing__flag--opt">任意</span>'}${own ? '<span class="ing__flag ing__flag--own">手持ち</span>' : ''}</div><div class="ing__it" lang="it">${esc(i.label_it)}</div></div><div class="ing__amt">${esc(x.amount_label)}</div></li>`;
  }).join('');
  const host = (() => { try { return new URL(r.source_url).hostname; } catch { return r.source_url; } })();
  const notes = r.notes_alt.length ? `<section class="notes" aria-labelledby="n-${r.slug}"><h4 id="n-${r.slug}">代替・補足メモ</h4><p class="notes__lead">伝統的な工程とは別枠の、参考情報です。</p><ul>${r.notes_alt.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>` : '';
  return `<li><article class="card" data-slug="${esc(r.slug)}">
    <div class="card__media">${imgTag({ key: r.image_key, category: r.category, alt: `${r.title_ja}のイメージ`, w: 184, h: 138 })}</div>
    <div class="card__head"><div class="card__titles"><h3 class="card__ja">${esc(r.title_ja)}</h3><p class="card__it" lang="it">${esc(r.title_it)}</p>
      <div class="tags"><span class="tag">${esc(r.region)}</span><span class="tag">${esc(state.categories.recipe_categories[r.category] ?? r.category)}</span></div></div>
      <div class="badge" role="img" aria-label="伝統度 ${r.authenticity_score}／5">伝統度 ${r.authenticity_score}／5<div class="badge__dots" aria-hidden="true">${dots}</div></div></div>
    <div class="card__match">${match}</div>
    <div class="card__actions"><button type="button" class="toggle" data-toggle="${esc(r.slug)}" aria-expanded="${open}" aria-controls="d-${esc(r.slug)}"><span>${open ? '閉じる' : '材料と作り方を見る'}</span>${ICON.chev}</button></div>
    <div class="detail" id="d-${esc(r.slug)}" data-open="${open}" ${open ? '' : 'inert'}><div class="detail__clip"><div class="detail__body">
      <section aria-label="材料"><h4>材料</h4><ul class="ings">${ings}</ul></section>
      <section aria-label="伝統的な作り方"><h4>伝統的な作り方</h4><ol class="steps">${r.steps_ja.map((s) => `<li><span>${STEP_IT(s)}</span></li>`).join('')}</ol></section>
      ${notes}
      <p class="source">出典: <a href="${esc(r.source_url)}" target="_blank" rel="noopener noreferrer">${esc(host)}${ICON.ext}<span class="sr-only">（新しいタブで開く）</span></a></p>
    </div></div></div>
  </article></li>`;
}

function renderResults() {
  const hasSel = state.selected.size > 0;
  if (!state.sortTouched) state.sort = hasSel ? 'match' : 'authenticity';
  $('#f-sort').value = state.sort;
  const matched = sortResults(matchRecipes(state.recipes, state.selected, { region: state.region, category: state.course }), state.sort);
  $('#result-count').textContent = `${matched.length} 件`;
  $('#match-note').textContent = hasSel
    ? `選んだ食材のどれかを使う料理を表示しています。一致率 = 手持ちの必須食材 ÷ 必須食材の総数。`
    : '食材を選ぶと、手持ちで作れる度合い（一致率）と不足食材が表示されます。';
  const status = $('#status');
  if (!matched.length) status.innerHTML = '<strong>一致する料理が見つかりませんでした</strong>食材を減らすか、地域・区分の絞り込みを解除してみてください。';
  else status.innerHTML = '';
  $('#cards').innerHTML = matched.map((m) => cardHtml(m, hasSel)).join('');
}

function renderAll() {
  renderSelected();
  renderBrowse();
  renderResults();
  writeHash();
}

/* ---------- init ---------- */
function fillFilters() {
  const regions = [...new Set(state.recipes.map((r) => r.region))].sort((a, b) => a.localeCompare(b, 'ja'));
  $('#f-region').innerHTML = `<option value="">すべての地域</option>${regions.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}`;
  const used = new Set(state.recipes.map((r) => r.category));
  const cats = Object.entries(state.categories.recipe_categories).filter(([k]) => used.has(k));
  $('#f-category').innerHTML = `<option value="">すべての区分</option>${cats.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}`;
  $('#f-sort').innerHTML = Object.entries(SORTS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  $('#f-region').value = state.region;
  $('#f-category').value = state.course;
}

function bind() {
  const input = $('#ing-input');
  input.addEventListener('input', () => { state.active = -1; renderList(); });
  input.addEventListener('focus', () => { if (input.value.trim()) renderList(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if ($('#ing-list').hidden) renderList(); moveActive(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const pick = state.suggestions[state.active >= 0 ? state.active : 0];
      if (pick && !$('#ing-list').hidden) addIngredient(pick.canonical);
    } else if (e.key === 'Escape') { closeList(); }
    else if (e.key === 'Backspace' && !input.value && state.selected.size) { toggleIngredient([...state.selected].at(-1)); }
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.combo')) closeList(); });
  $('#ing-list').addEventListener('pointerdown', (e) => e.preventDefault()); // keep input focus
  $('#ing-list').addEventListener('click', (e) => { const li = e.target.closest('[data-add]'); if (li) addIngredient(li.dataset.add); });
  $('#selected-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-remove]'); if (b) toggleIngredient(b.dataset.remove); });
  $('#clear-all').addEventListener('click', () => { state.selected.clear(); renderAll(); input.focus(); });
  $('#cat-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) { state.browseCat = b.dataset.cat; renderBrowse(); } });
  $('#cat-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) { const c = b.dataset.pick; toggleIngredient(c); document.querySelector(`[data-pick="${c}"]`)?.focus(); } });
  $('#f-region').addEventListener('change', (e) => { state.region = e.target.value; renderAll(); });
  $('#f-category').addEventListener('change', (e) => { state.course = e.target.value; renderAll(); });
  $('#f-sort').addEventListener('change', (e) => { state.sort = e.target.value; state.sortTouched = true; renderAll(); });
  $('#cards').addEventListener('click', (e) => {
    const b = e.target.closest('[data-toggle]');
    if (!b) return;
    const slug = b.dataset.toggle;
    const open = !state.expanded.has(slug);
    open ? state.expanded.add(slug) : state.expanded.delete(slug);
    const detail = document.getElementById(`d-${slug}`);
    detail.dataset.open = String(open);
    open ? detail.removeAttribute('inert') : detail.setAttribute('inert', '');
    b.setAttribute('aria-expanded', String(open));
    b.querySelector('span').textContent = open ? '閉じる' : '材料と作り方を見る';
  });
  window.addEventListener('hashchange', () => { /* manual hash edits: reload state */ location.reload(); });
}

async function load() {
  const get = async (name) => {
    const r = await fetch(`./data/${name}`);
    if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
    return r.json();
  };
  try {
    [state.recipes, state.ingredients, state.categories] = await Promise.all([get('recipes.json'), get('ingredients.json'), get('categories.json')]);
  } catch (e) {
    $('#status').innerHTML = `<strong>データを読み込めませんでした</strong>data/recipes.json などが配信されているか確認し、ページを再読み込みしてください。`;
    return;
  }
  state.index = buildIndex(state.ingredients);
  readHash();
  $('#catalog-count').textContent = `${state.recipes.length} 皿 · ${Object.keys(state.ingredients).length} 食材`;
  fillFilters();
  if (matchMedia('(max-width: 700px)').matches) { $('#browse').open = false; $('#filters').open = false; }
  bind();
  renderAll();
  document.documentElement.dataset.ready = 'true';
}
$('#status').textContent = '読み込み中…';
load();
