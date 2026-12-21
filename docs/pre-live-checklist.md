# ライブ実行前チェックリスト

次の 3 つは **このリポジトリでは未実施**（dry-run のみ）。実行前に上から順に確認する。

## A. 実収集（NordVPN / Docker / Playwright）
- [ ] `collector/seeds.txt` の URL を目視確認（初期シードであり未検証）。対象サイトの利用規約・robots.txt を確認した。
- [ ] 実行場所は手元 PC / Docker（**既存 Lightsail 4 アプリのインスタンスでは実行しない**）。
- [ ] Tailscale の挙動を確認: `tailscale status`。ホストで NordVPN を使う場合は、Tailscale 経路（100.64.0.0/10・MagicDNS）と競合しないか、NordVPN の LAN 許可/split 設定を先に確認。迷う場合は **gluetun モード**（ホストの経路を一切変更しない）を使う。
- [ ] `raw/` を作成し書込可: `mkdir -p raw && chmod 777 raw`（コンテナの `pwuser` が書けること）。
- [ ] gluetun モード: `cp collector/.env.example collector/.env` に NordVPN WireGuard 秘密鍵を記入（**コミット禁止**、`.gitignore` 済みを `git check-ignore collector/.env` で確認）。
- [ ] 先にコンテナの dry-run: `docker compose -f collector/docker-compose.yml --profile host run --rm collector-host --dry-run --skip-vpn`
- [ ] 本番は小さく: `COLLECT_LIMIT=3` で 1 回試し、出口国 IT 確認ログと `raw/manifest.json` を確認してから全件。
- [ ] 終了後: `docker compose … down` → `nordvpn disconnect`（ホストモード）→ `node collector/src/post-collect.mjs`（出口が IT/VPN でないこと）→ `tailscale status`。

## B. Cloudflare R2
- [ ] バケット作成・公開ドメイン（カスタムドメイン推奨）を設定。**R2 API トークンは当該バケットのみ書込権限**。
- [ ] `node media/upload-r2.mjs --dry-run` の対象一覧を確認。
- [ ] 環境変数 `R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET` をシェルで設定（ファイルに書かない / 履歴に残さない）→ `--live`。再実行は冪等（スキップ表示を確認）。
- [ ] `web/public/config.js` の `R2_BASE_URL` を公開 URL（末尾スラッシュなし）にして再ビルド。ブラウザで画像が R2 から読めること、404 時にフォールバックに切り替わることを確認。
- [ ] 実写真を使う場合は利用許諾を確認し、`media/originals/` に置いて `node media/generate.mjs`。

## C. Tailscale 配信
- [ ] `tailscale status` が Connected。`bash scripts/serve-tailscale.sh --dry-run` が自分の Tailscale IPv4 を表示する。
- [ ] 起動後、別端末（PC・スマホ）の Tailscale 経由で検索・カード展開が動く。`lsof -iTCP:<port> -sTCP:LISTEN` が Tailscale IP のみで待受（0.0.0.0 でない）。
- [ ] NordVPN 切断状態で閲覧できる（REQ-VPN-03）。
- [ ] 既存 Lightsail の 4 アプリの稼働・応答に変化がない（受け入れ基準 5）。

## D. データ品質
- [ ] 抽出下書きの `title_ja` / `steps_ja` / `region` / `category` を補完・レビュー、`source_url` が実在。
- [ ] `node pipeline/cli.mjs all` が 0 終了、`build/excluded-report.md` の除外が妥当。
- [ ] 食材辞書を 100〜250 件へ拡張（未登録 canonical は検証で必ず失敗する）。
- [ ] `bash scripts/run-all.sh` が通る。
