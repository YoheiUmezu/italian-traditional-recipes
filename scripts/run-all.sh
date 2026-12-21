#!/usr/bin/env bash
# normalize → SQLite upsert & integrity check → JSON export → WebP generation → tests → web production build
# (+ optional screenshots with --screenshots). Local only: no VPN, no scraping, no R2 upload.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
SHOTS=0; [[ "${1:-}" == "--screenshots" ]] && SHOTS=1

step() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }
step "1-3/6 normalize → SQLite upsert + integrity check → JSON export"
node pipeline/cli.mjs all
step "4/6 WebP generation (placeholders / originals)"
node media/generate.mjs
step "5/6 tests"
npm test --silent
step "6/6 web production build (dist/data + dist/media included)"
npx vite build web
test -s web/dist/data/recipes.json && test -s web/dist/data/ingredients.json && test -f web/dist/media/fallbacks/recipe.webp
echo "dist contains data/recipes.json, data/ingredients.json, media/**: OK"
if (( SHOTS )); then step "screenshots"; node scripts/screenshots.mjs; fi
echo; echo "✔ all steps passed"
