import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const defaults = {
  dictionary: path.join(ROOT, 'data', 'ingredients.dictionary.json'),
  categories: path.join(ROOT, 'data', 'categories.json'),
  source: path.join(ROOT, 'data', 'collected'), // curated records from the one-off collection (sample dataset kept in data/source)
  extracted: path.join(ROOT, 'data', 'extracted'),
  raw: path.join(ROOT, 'raw'),
  db: path.join(ROOT, 'build', 'recipes.sqlite'),
  buildDir: path.join(ROOT, 'build'),
  outData: path.join(ROOT, 'web', 'public', 'data'),
};
