#!/usr/bin/env bash
# Build (optional) and serve web/dist bound STRICTLY to this machine's Tailscale IPv4 — never 0.0.0.0.
# The address is resolved at runtime with `tailscale ip -4`; nothing is hardcoded.
#
#   scripts/serve-tailscale.sh [--port 8080] [--no-build] [--dry-run]
#   PORT=9000 scripts/serve-tailscale.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-8080}"
BUILD=1
DRY=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="${2:?--port needs a value}"; shift 2 ;;
    --no-build) BUILD=0; shift ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

[[ "$PORT" =~ ^[0-9]+$ ]] && (( PORT >= 1 && PORT <= 65535 )) || { echo "error: invalid port '$PORT'" >&2; exit 2; }

if ! command -v tailscale >/dev/null 2>&1; then
  echo "error: 'tailscale' CLI not found. Install Tailscale and sign in, then retry." >&2; exit 1
fi
IP="$(tailscale ip -4 2>/dev/null | head -n1 || true)"
if [[ ! "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]]; then
  echo "error: could not get a Tailscale IPv4 address from 'tailscale ip -4'." >&2
  echo "       Is Tailscale running and logged in?  Check: tailscale status" >&2
  exit 1
fi
if [[ "$IP" == "0.0.0.0" || "$IP" == 127.* ]]; then
  echo "error: refusing to bind to '$IP' (must be a Tailscale address)." >&2; exit 1
fi

if (( BUILD )); then
  echo "→ building web/dist (npm run all-less build: pipeline outputs + vite)"
  (cd "$ROOT" && npx vite build web)
fi
[[ -f "$ROOT/web/dist/index.html" ]] || { echo "error: web/dist/index.html missing; run without --no-build" >&2; exit 1; }

echo "→ serving web/dist on http://${IP}:${PORT}/  (bound to the Tailscale interface only)"
if (( DRY )); then echo "(dry-run: not starting the server)"; exit 0; fi
exec node "$ROOT/scripts/serve-static.mjs" "$ROOT/web/dist" "$IP" "$PORT"
