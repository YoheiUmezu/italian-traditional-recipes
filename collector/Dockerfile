# One-off, isolated collector image (FR-01). Playwright version pinned to match package.json.
FROM mcr.microsoft.com/playwright:v1.66.1-noble

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
COPY seeds.txt ./seeds.txt
COPY fixtures ./fixtures

# raw/ is bind-mounted at /data/raw by docker-compose; nothing secret is baked into the image.
ENV NODE_ENV=production
USER pwuser
# collect.mjs runs the Italian-VPN gate (vpn-check) itself and aborts (non-zero) before any request if it fails.
ENTRYPOINT ["node", "src/collect.mjs", "--seeds", "/app/seeds.txt", "--out", "/data/raw"]
