// SQLite store (node:sqlite). Idempotent upsert; foreign keys declared and checked by validateDb.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS ingredients (
  canonical   TEXT PRIMARY KEY,
  label_ja    TEXT NOT NULL,
  label_it    TEXT NOT NULL,
  category    TEXT NOT NULL,
  image_key   TEXT NOT NULL,
  aliases_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS recipes (
  slug        TEXT PRIMARY KEY,
  title_ja    TEXT NOT NULL,
  title_it    TEXT NOT NULL,
  region      TEXT NOT NULL,
  category    TEXT NOT NULL,
  authenticity_score INTEGER NOT NULL CHECK (typeof(authenticity_score) = 'integer' AND authenticity_score BETWEEN 1 AND 5),
  source_url  TEXT NOT NULL,
  image_key   TEXT NOT NULL,
  steps_json  TEXT NOT NULL,
  notes_alt_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS recipe_ingredients (
  recipe_slug TEXT NOT NULL REFERENCES recipes(slug) ON DELETE CASCADE,
  canonical   TEXT NOT NULL REFERENCES ingredients(canonical),
  position    INTEGER NOT NULL,
  required    INTEGER NOT NULL CHECK (required IN (0,1)),
  amount_label TEXT NOT NULL,
  PRIMARY KEY (recipe_slug, canonical)
);
CREATE TABLE IF NOT EXISTS raw_sources (
  slug        TEXT PRIMARY KEY,
  source_url  TEXT NOT NULL,
  source_name TEXT NOT NULL,
  score_computed INTEGER,
  score_parts TEXT
);
CREATE INDEX IF NOT EXISTS idx_ri_canonical ON recipe_ingredients(canonical);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = OFF;');
  db.exec(SCHEMA);
  return db;
}

/** Upsert dictionary + recipes in one transaction; prunes rows no longer in the input (full sync). */
export function upsertAll(db, { dictionary, recipes, metas = {} }) {
  const insIng = db.prepare(`INSERT INTO ingredients (canonical,label_ja,label_it,category,image_key,aliases_json) VALUES (?,?,?,?,?,?)
    ON CONFLICT(canonical) DO UPDATE SET label_ja=excluded.label_ja,label_it=excluded.label_it,category=excluded.category,image_key=excluded.image_key,aliases_json=excluded.aliases_json`);
  const insRec = db.prepare(`INSERT INTO recipes (slug,title_ja,title_it,region,category,authenticity_score,source_url,image_key,steps_json,notes_alt_json) VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(slug) DO UPDATE SET title_ja=excluded.title_ja,title_it=excluded.title_it,region=excluded.region,category=excluded.category,authenticity_score=excluded.authenticity_score,source_url=excluded.source_url,image_key=excluded.image_key,steps_json=excluded.steps_json,notes_alt_json=excluded.notes_alt_json`);
  const delRI = db.prepare('DELETE FROM recipe_ingredients WHERE recipe_slug = ?');
  const insRI = db.prepare('INSERT INTO recipe_ingredients (recipe_slug,canonical,position,required,amount_label) VALUES (?,?,?,?,?)');
  const insRaw = db.prepare(`INSERT INTO raw_sources (slug,source_url,source_name,score_computed,score_parts) VALUES (?,?,?,?,?)
    ON CONFLICT(slug) DO UPDATE SET source_url=excluded.source_url,source_name=excluded.source_name,score_computed=excluded.score_computed,score_parts=excluded.score_parts`);
  db.exec('BEGIN');
  try {
    for (const [canonical, e] of Object.entries(dictionary)) {
      insIng.run(canonical, e.label_ja, e.label_it, e.category, e.image_key ?? `ingredients/${canonical}.webp`, JSON.stringify([...(e.aliases ?? [])]));
    }
    for (const r of recipes) {
      insRec.run(r.slug, r.title_ja, r.title_it, r.region, r.category, r.authenticity_score, r.source_url, r.image_key, JSON.stringify(r.steps_ja), JSON.stringify(r.notes_alt));
      delRI.run(r.slug);
      r.ingredients.forEach((i, idx) => insRI.run(r.slug, i.canonical, idx, i.required ? 1 : 0, i.amount_label));
      const m = metas[r.slug]?.[0];
      if (m) insRaw.run(r.slug, r.source_url, m.source_name, m.computed_score, JSON.stringify(m.score_parts));
    }
    // prune
    const slugs = recipes.map((r) => r.slug);
    const canon = Object.keys(dictionary);
    const ph = (a) => a.map(() => '?').join(',') || "''";
    db.prepare(`DELETE FROM recipe_ingredients WHERE recipe_slug NOT IN (${ph(slugs)})`).run(...slugs);
    db.prepare(`DELETE FROM raw_sources WHERE slug NOT IN (${ph(slugs)})`).run(...slugs);
    db.prepare(`DELETE FROM recipes WHERE slug NOT IN (${ph(slugs)})`).run(...slugs);
    db.prepare(`DELETE FROM ingredients WHERE canonical NOT IN (${ph(canon)})`).run(...canon);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function counts(db) {
  const n = (t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
  return { recipes: n('recipes'), ingredients: n('ingredients'), recipe_ingredients: n('recipe_ingredients') };
}

/** Read the dataset back from SQLite (this is what gets exported, so export reflects the validated DB). */
export function readDataset(db) {
  const ingredients = {};
  for (const r of db.prepare('SELECT * FROM ingredients ORDER BY canonical').all()) {
    ingredients[r.canonical] = { label_ja: r.label_ja, label_it: r.label_it, category: r.category, image_key: r.image_key, aliases: JSON.parse(r.aliases_json) };
  }
  const recipes = [];
  const ri = db.prepare('SELECT canonical, required, amount_label FROM recipe_ingredients WHERE recipe_slug = ? ORDER BY position');
  for (const r of db.prepare('SELECT * FROM recipes ORDER BY slug').all()) {
    recipes.push({
      slug: r.slug, title_ja: r.title_ja, title_it: r.title_it, region: r.region, category: r.category,
      authenticity_score: r.authenticity_score, source_url: r.source_url, image_key: r.image_key,
      ingredients: ri.all(r.slug).map((i) => ({ canonical: i.canonical, required: i.required === 1, amount_label: i.amount_label })),
      steps_ja: JSON.parse(r.steps_json), notes_alt: JSON.parse(r.notes_alt_json),
    });
  }
  return { ingredients, recipes };
}
