.PHONY: all data media test web screenshots serve-tailscale collect-dry upload-dry clean
all:            ; bash scripts/run-all.sh
data:           ; node pipeline/cli.mjs all
media:          ; node media/generate.mjs
test:           ; npm test
web:            ; npx vite build web
screenshots:    ; node scripts/screenshots.mjs
serve-tailscale:; bash scripts/serve-tailscale.sh
collect-dry:    ; node collector/src/collect.mjs --dry-run --skip-vpn
upload-dry:     ; node media/upload-r2.mjs --dry-run
clean:          ; rm -rf web/dist build
