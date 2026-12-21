# 本場イタリアン伝統レシピ＆食材逆引きアプリ

手持ちの食材から、本場イタリアの伝統料理を逆引きできる個人用の静的 Web アプリ（要件定義: [docs/requirements.md](docs/requirements.md) v1.0）。
**このリポジトリのパイプラインは、同梱のサンプルデータ（23 皿 / 72 食材）だけで最後まで動作します。** VPN 接続・実スクレイピング・R2 への実アップロードは、
[docs/pre-live-checklist.md](docs/pre-live-checklist.md) を終えるまで行いません（すべて dry-run / ローカルプレビュー対応）。

## アーキテクチャ

```
 seeds.txt ─▶ collector (Docker+Playwright, 要 Italy VPN) ─▶ raw/ (HTML・text・meta・原画像 / gitignore)
                                                                   │  pipeline extract（JSON-LD → 下書き）
                                                                   ▼  ※ title_ja / steps_ja の翻訳・region/category は LLM / Claude Code で補完
 data/source/*.json  (正規化済みレシピ) ─┐
 data/ingredients.dictionary.json ───────┤  pipeline: 正統派フィルタ → 食材正規化 → 原語併記 → 検証 → SQLite upsert
                                         ▼
                           build/recipes.sqlite ──検証OK──▶ web/public/data/{recipes,ingredients,categories}.json
                                                                           │
 media/generate.mjs (WebP: 料理 720×540 / 食材 192×192 / fallbacks/) ──▶ web/public/media/
                                         │                                 ▼
          media/upload-r2.mjs ──▶ Cloudflare R2         vite build ──▶ web/dist ──▶ scripts/serve-tailscale.sh（Tailscale IPv4 のみ）
```

| ディレクトリ | 内容 | 要件 |
| --- | --- | --- |
| `collector/` | seeds、VPN 確認、取得（取得済みスキップ・待機）、Dockerfile / compose（ホスト VPN / gluetun）、取得後チェック | FR-01 |
| `pipeline/` | 正統派フィルタ、食材正規化、原語併記、SQLite、検証、決定的 JSON 出力、HTML 抽出 | FR-02/03/04 |
| `media/` | WebP 変換・プレースホルダ生成、R2 アップローダ | FR-05 |
| `web/` | 逆引き検索 UI（Vite・素の JS）、`public/config.js` で `R2_BASE_URL` 設定 | FR-06/07/08 |
| `scripts/` | `run-all.sh`、`serve-tailscale.sh`、スクリーンショット | — |
| `tests/` | `node --test`（41 テスト） | — |

技術スタック: Node.js ≥ 22.13（ESM、組み込み `node:sqlite`）、sharp、Vite、Playwright。Python は不要。

## すぐ試す（ローカル・ネットワーク不要）

```bash
npm install                      # 初回のみ
npx playwright install chromium  # スクリーンショット用（初回のみ）
bash scripts/run-all.sh          # 正規化 → SQLite → JSON → WebP → テスト → ビルド
bash scripts/run-all.sh --screenshots
npx vite preview web --host 127.0.0.1   # または: node scripts/serve-static.mjs web/dist 127.0.0.1 8080
```

個別実行: `make data` / `make media` / `make test` / `make web`（`Makefile` 参照）。

## データ

- `data/source/*.json` … 正規化済みレシピ（1 ファイルに配列可）。`ingredients[].name` は伊語・日本語・別名のどれでもよく、パイプラインが `canonical` に解決します。
- `data/ingredients.dictionary.json` … 食材マスタ（`label_ja` / `label_it` / `category` / `aliases`）。`image_key` は `ingredients/<canonical>.webp` に決まります。
- `data/categories.json` … 食材カテゴリ（16）と料理区分（7）の日本語ラベル。
- `99-excluded-samples.json` は **除外動作の確認用**に「veloce / light / 時短 / 冷凍…」を含む偽レコード 2 件。`build/excluded-report.md` に除外理由が出ます。
- **出典 URL について:** サンプルの `source_url` は各料理の参照ページ（主に it.wikipedia.org の項目）で、**このセッションではネットワーク確認をしていません**。実運用前に確認してください。ラグーのみ Accademia Italiana della Cucina を出典名にしていますが URL は Wikipedia です。
- 伝統度（1〜5）… 手動指定（`authenticity_score`）があればそれを採用、無ければ下記ヒューリスティクス。

### 伝統度スコアのヒューリスティクス（`pipeline/lib/authenticity.mjs`）

基準 1 点。＋1 地域が明確 / ＋1 出典が権威（`source_tier=reference`）/ ＋1 本文に伝統の根拠語（tradizionale, DOP, IGP, Accademia…）/ ＋1 必須食材が 10 以下（古典は簡素）/ −1 現代的バリエーション語（con panna, in versione…）/ ＋1 権威出典で規格化（DOP・IGP・Accademia）。1〜5 に丸め。

### 正統派フィルタ（除外）

`veloce, light, leggera, senza, furba/furbissima, microonde, 5 minuti, 10 minuti, in padella veloce, surgelat*`、代用・近道（substitut*, sostituto, quick, easy…）、再解釈（rivisitata, fusion, vegana…）、日本語の 時短・簡単・電子レンジ・ヘルシー・冷凍・アレンジ等。タイトルと導入文（`text_it`）は全パターン、工程は日本語の明確な語のみ検査。`notes_alt` は検査対象外（代替情報はここに置く）。

### 原語併記と notes_alt の分離

`steps_ja` はレシピごとに、食材（`グアンチャーレ（guanciale）`）と調理用語（ソフリット／アルデンテ／マンテカーレ…）を**最初の出現にだけ**自動で併記（`[[日本語|italiano]]` の明示記法も可、再実行しても同じ結果）。工程内に「代用」「※」「でも良い」等の代替表現が入ると検証エラー（`NOTES_IN_STEPS`）になり、代替は `notes_alt` にだけ置けます。UI では別枠で表示します。

### 検証（`node pipeline/cli.mjs validate`、失敗時は非 0 終了）

slug 重複 / 必須項目欠損 / 未登録 canonical / 別名衝突 / `authenticity_score` が 1〜5 の整数 / `image_key` 形式（`recipes/<slug>.webp`・`ingredients/<canonical>.webp`）/ 必須食材ゼロ / 工程への代替混入 を検査。レコード検証に通った場合のみ DB に投入し、DB 側でも SQL で再検証します。出力は決定的（キー・行ソート、2 スペース、LF、末尾改行）で、2 回実行してもバイト一致します。

## 画像（FR-05 / §5.3）

- 実写真は未取得のため、**写真ではないイラスト／タイポグラフィのプレースホルダ**（羊皮紙色・伊語ラベル）を `media/generate.mjs` が SVG→WebP で生成します（フォントは実行環境の serif に依存するため、環境が違うと文字の見た目が変わります）。
- 収集後は、`raw/images/` から選んだ写真を `media/originals/recipes/<slug>.jpg` / `media/originals/ingredients/<canonical>.jpg` に置いて `node media/generate.mjs` を再実行すると、**同名のプレースホルダを置き換えて**リサイズ・WebP 化されます（料理 720×540、食材 192×192）。写真の利用許諾は各出典サイトの規約を確認してください。
- 解決: `R2_BASE_URL + "/" + image_key`（`web/public/config.js`、既定 `"/media"`）。読込失敗時は `fallbacks/<category>.webp` → `fallbacks/recipe.webp`。

### R2 アップロード

```bash
node media/upload-r2.mjs --dry-run                 # 既定。ネットワーク通信なし、対象一覧のみ
node media/upload-r2.mjs --local-out /tmp/preview  # ローカルへコピー
R2_ACCOUNT_ID=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… R2_BUCKET=… node media/upload-r2.mjs --live   # 実アップロード（チェックリスト後）
```

資格情報は環境変数のみ。値は出力しません。HEAD ＋ sha256 メタデータで同一内容はスキップ、同一キーは上書き（冪等）。

## 収集（FR-01）— dry-run のみ実施済み

```bash
node collector/src/collect.mjs --dry-run --skip-vpn   # collector/fixtures のみ使用、通信なし → build/collector-dryrun/
node pipeline/cli.mjs extract --raw build/collector-dryrun --out-extracted /tmp/extracted   # JSON-LD Recipe → 下書き（無ければ DOM フォールバック）
```

- `--skip-vpn` は **`--dry-run` と併用時のみ**有効（単独は終了コード 2 で拒否）。
- 本番は `docker compose -f collector/docker-compose.yml --profile host|gluetun …`（compose 冒頭のコメント参照）。コンテナ内で `vpn-check` が出口国 = IT を確認し、満たさなければ取得前に非 0 で終了します。
- `raw/manifest.json` に成功済み URL を記録し、再実行時はスキップ（失敗分は再試行）。待機 5〜7.5 秒、robots.txt 確認、403/429 で即停止。
- 取得後: `node collector/src/post-collect.mjs`（切断の案内と、出口が IT/VPN でないことの確認。`--disconnect` を付けた時のみ `nordvpn disconnect` を実行）。
- 抽出した下書きには `title_ja` / `steps_ja` / `region` / `category` が無く、**LLM / Claude Code での翻訳・補完とレビュー後に `data/source/` へ**入れます。

## 閲覧（Tailscale）

```bash
bash scripts/serve-tailscale.sh [--port 8080] [--no-build] [--dry-run]
```

`tailscale ip -4` で実行時に解決した IPv4 にのみ bind（0.0.0.0 / 127.* は拒否、取得できなければエラー終了）。

## UI（Impeccable 適用）

方向性は [PRODUCT.md](PRODUCT.md) / [DESIGN.md](DESIGN.md)。羊皮紙・エスプレッソ・テラコッタ・オリーブ、Cormorant Garamond（自己ホスト）＋日本語明朝/ゴシック。検索はカテゴリ→サムネイル付きチップ、入力補完（日・伊・別名）、一致率バー、不足食材バッジ、インライン展開（材料・伝統工程・別枠の代替メモ・出典）。1280×800 / 390×844 で横スクロールなしを確認（`screenshots/`）。

## 既知の制約

- 実データは未収集（サンプルのみ）。食材辞書は 72 件で、要件の 100〜250 件には収集後の拡張が必要。
- 出典 URL は未確認（上記）。`config.js` の `R2_BASE_URL` は本番 R2 の公開ドメインに変更が必要。
- レシピ JSON の追加フィールド: `category`（料理区分、UI の絞り込み・フォールバック画像用）。要件 §5.1 の項目はすべて含みます。`categories.json` も追加出力します。
- Node の `node:sqlite` は Node 24 で ExperimentalWarning が出ることがあります。
