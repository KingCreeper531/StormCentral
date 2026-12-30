#!/usr/bin/env bash
# The radar pictures of other countries (radar-server/) as a service on the second server. Read by worker.sh. Beside the app
# there's no need for it: without an address for it the app makes them itself.
#
# From whoever reads it: SRC (the code) and FC (forecast.sh), whose esbuild it uses. jsfive reads the
# files of OPERA and INPE. It has no settings, no key and no data:
# it rests while there is a file /run/stormcentral-europe-rests (some 50 MB then), for when the server needs the room;
# which countries there are is the app's to say (ABROAD_RADAR in its app.env); here it makes whatever it's asked for.
EU=/usr/local/lib/stormcentral-europe
EU_USER=stormcentral-europe
# What it may have of the memory, in MB. The one place for this number: the service's limit is set with it, and the program
# told, which keeps as many pictures as fit and says in /status when it's too little.
EU_MEMORY_MB=500

europe_install() {
  id "$EU_USER" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$EU_USER"
  mkdir -p "$EU"
  npm install --prefix "$EU" --no-audit --no-fund --silent jsfive@0.4.2
  # (server-only is for Next's build and does nothing here; the package isn't installed on this server.)
  (cd "$SRC" && NODE_PATH=$EU/node_modules "$FC/node_modules/.bin/esbuild" radar-server/serve.ts --bundle --platform=node --format=esm --target=node22 --alias:server-only=node:path --outfile="$EU/radar.mjs" --log-level=warning)
  cat >/etc/systemd/system/stormcentral-europe.service <<EOF
[Unit]
Description=Storm Central's radar pictures of other countries
After=network-online.target
Wants=network-online.target

[Service]
User=$EU_USER
ExecStart=$(command -v node) --max-old-space-size=128 $EU/radar.mjs
# On this machine only (127.0.0.1): the app's server comes in by the line (line.sh).
Environment=NODE_ENV=production RADAR_HOST=127.0.0.1 RADAR_PORT=8092 RADAR_MEMORY_MB=$EU_MEMORY_MB ABROAD_RADAR=opera,brazil,italy,singapore
Restart=always
RestartSec=10
Nice=5
CPUWeight=50
# 0.2 to 0.26 GB at most in tries with the whole loops of Europe, Brazil and Italy; Singapore's adds 2 MB. From MemoryHigh on it's slowed down, over
# MemoryMax it's started anew: then the loops are made again as they're asked for.
MemoryHigh=$((EU_MEMORY_MB * 4 / 5))M
MemoryMax=${EU_MEMORY_MB}M
# Before the forecast's answers: a map without Europe is less of a loss.
OOMScoreAdjust=700
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable stormcentral-europe >/dev/null 2>&1
  systemctl restart stormcentral-europe
}
