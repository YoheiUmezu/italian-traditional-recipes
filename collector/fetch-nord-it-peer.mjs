#!/usr/bin/env node
// Fetch a LIVE Italy WireGuard peer (endpoint IP + server public key) from NordVPN's public API (no auth).
// gluetun's bundled NordVPN server list can be stale, so we pin gluetun to a current peer via custom WireGuard.
// Outputs ONLY public server info (never any private key).
//
//   node collector/fetch-nord-it-peer.mjs                  # human-readable list of candidates
//   node collector/fetch-nord-it-peer.mjs --prefer it510.nordvpn.com --export   # shell exports for eval
const API = 'https://api.nordvpn.com/v1/servers/recommendations?filters[country_id]=106&filters[servers_technologies][identifier]=wireguard_udp&limit=200';

export function pickPeers(servers, prefer) {
  const peers = [];
  for (const s of servers ?? []) {
    const country = s.locations?.[0]?.country?.code;
    const tech = (s.technologies ?? []).find((t) => t.identifier === 'wireguard_udp');
    const pk = tech?.metadata?.find((m) => m.name === 'public_key')?.value;
    if (country !== 'IT' || s.status !== 'online' || !s.station || !pk) continue;
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(s.station) || !/^[A-Za-z0-9+/]{43}=$/.test(pk)) continue;
    peers.push({ hostname: s.hostname, ip: s.station, publicKey: pk, load: s.load ?? null });
  }
  if (prefer) peers.sort((a, b) => (b.hostname === prefer) - (a.hostname === prefer));
  return peers;
}

async function main() {
  const args = process.argv.slice(2);
  const prefer = args.includes('--prefer') ? args[args.indexOf('--prefer') + 1] : process.env.NORD_PREFER_HOST || '';
  const res = await fetch(API, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) { console.error(`NordVPN API HTTP ${res.status}`); return 1; }
  const peers = pickPeers(await res.json(), prefer);
  if (!peers.length) { console.error('No online Italy WireGuard peer found'); return 1; }
  const p = peers[0];
  if (args.includes('--export')) {
    console.log(`export NORD_PEER_HOST='${p.hostname}'`);
    console.log(`export VPN_ENDPOINT_IP='${p.ip}'`);
    console.log(`export VPN_ENDPOINT_PORT='51820'`);
    console.log(`export WIREGUARD_PUBLIC_KEY='${p.publicKey}'`);
  } else {
    for (const q of peers.slice(0, 8)) console.log(`${q.hostname}\t${q.ip}\tload=${q.load}\t${q.publicKey}`);
  }
  return 0;
}
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) process.exit(await main());
