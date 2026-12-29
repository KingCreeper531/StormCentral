#!/usr/bin/env bash
# Our own forecast (forecast-server/) and the weather along a drive (drive-server/) as services. Read by setup.sh, which
# runs them beside the web app, and by worker.sh, which runs them on a second server that has nothing else to do.
#
# From whoever reads it: SRC (the code), and beside the app APP_ENV (its settings, whose lines switch these on), DRIVES
# (0 or 1: whether the loader fetches what drives need) and FC_UPDATES. Without APP_ENV it's the second server.
FC=/usr/local/lib/stormcentral-forecast
FC_DATA=/var/lib/stormcentral-forecast
FC_USER=stormcentral-forecast

forecast_unit() { # forecast_unit NAME "Description" "arguments" < what else goes under [Service]
  {
    cat <<EOF
[Unit]
Description=$2
After=network-online.target
Wants=network-online.target

[Service]
User=$FC_USER
ExecStart=$(command -v node) $FC/serve.mjs$3
Environment=NODE_ENV=production FORECAST_DIR=$FC_DATA
StateDirectory=stormcentral-forecast
Restart=always
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
EOF
    [ -z "${APP_ENV:-}" ] || cat <<EOF
# Not without its line in the app's settings, also after a restart of the server. (+: read as root.)
ExecCondition=+/bin/grep -qE "^NEXT_PUBLIC_OWN_FORECAST_FOR=[\"']?(stand-in|choice|all)" $APP_ENV
EOF
    cat
    printf '\n[Install]\nWantedBy=multi-user.target\n'
  } >"/etc/systemd/system/$1.service"
}

forecast_install() {
  # A user of its own, which can read none of the app's settings.
  id "$FC_USER" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$FC_DATA" --shell /usr/sbin/nologin "$FC_USER"
  mkdir -p "$FC"
  npm install --prefix "$FC" --no-audit --no-fund --silent @photostructure/tz-lookup@11.8.0 esbuild@0.28.2
  (cd "$SRC" && NODE_PATH=$FC/node_modules "$FC/node_modules/.bin/esbuild" forecast-server/serve.ts --bundle --platform=node --format=esm --target=node22 --outfile="$FC/serve.mjs" --log-level=warning)
  # On this machine only (127.0.0.1): the app asks it and hands the answer on.
  forecast_unit stormcentral-forecast "Storm Central's own forecast (answers)" "" <<EOF
Environment=FORECAST_HOST=127.0.0.1 FORECAST_PORT=8090
Nice=5
CPUWeight=50
MemoryMax=$([ -n "${APP_ENV:-}" ] && echo 350M || echo 450M)
OOMScoreAdjust=500
EOF
  if [ -z "${APP_ENV:-}" ]; then
    # Here it's the main work: two cores and more memory, but still after whoever is waiting for an answer.
    forecast_unit stormcentral-forecast-loader "Storm Central's own forecast (loads NOAA's runs)" " loader" <<EOF
Environment=FORECAST_WORKERS=2 FORECAST_UPDATES=2 FORECAST_DRIVE=1
Nice=10
CPUWeight=30
CPUQuota=250%
IOWeight=20
MemoryMax=900M
OOMScoreAdjust=800
OOMPolicy=continue
EOF
  else
    # Loading comes after everything else here: it gets what nobody wants of the processor and the disk, one core at most,
    # goes first when memory runs out, and stops while a new version of the app is built.
    forecast_unit stormcentral-forecast-loader "Storm Central's own forecast (loads NOAA's runs)" " loader" <<EOF
Environment=FORECAST_YIELD_TO=/usr/local/bin/stormcentral-app-deploy FORECAST_UPDATES=$FC_UPDATES FORECAST_DRIVE=$DRIVES
Nice=19
CPUWeight=idle
CPUQuota=100%
IOWeight=1
IOSchedulingClass=idle
MemoryMax=450M
# The most there is. Linux counts size too, so a build over about 1 GB still goes before it; by then loading has stopped for the build.
OOMScoreAdjust=1000
# A load stopped for its memory has failed, but the loader goes on: it notes that, and waits before the next try.
OOMPolicy=continue
EOF
  fi
  systemctl daemon-reload
  systemctl enable stormcentral-forecast stormcentral-forecast-loader >/dev/null 2>&1
  systemctl restart stormcentral-forecast stormcentral-forecast-loader
}

drive_install() {
  (cd "$SRC" && NODE_PATH=$FC/node_modules "$FC/node_modules/.bin/esbuild" drive-server/serve.ts --bundle --platform=node --format=esm --target=node22 --outfile="$FC/drive.mjs" --log-level=warning)
  # The roads (some 40 MB) come from a release here, made by .github/workflows/drive-roads.yml. A file that isn't what its
  # sum says is never used, and the one before stays.
  cat >/usr/local/bin/stormcentral-drive-roads <<EOF
#!/usr/bin/env bash
set -euo pipefail
FROM=\${DRIVE_ROADS_FROM:-https://github.com/KingCreeper531/StormCentral/releases/download/drive-roads}
TO=$FC/roads.bin
want=\$(curl -fsSL -m 60 --retry 3 "\$FROM/roads.bin.sha256" | cut -c1-64)
[[ "\$want" =~ ^[0-9a-f]{64}\$ ]] || { echo "No sum for the roads"; exit 1; }
[ -f "\$TO" ] && [ "\$(sha256sum "\$TO" | cut -c1-64)" = "\$want" ] && exit 0
trap 'rm -f "\$TO.new"' EXIT
curl -fsSL -m 900 --retry 3 "\$FROM/roads.bin.gz" | gunzip >"\$TO.new"
[ "\$(sha256sum "\$TO.new" | cut -c1-64)" = "\$want" ] || { echo "The roads aren't what their sum says; keeping the ones from before"; exit 1; }
chmod 644 "\$TO.new"
mv "\$TO.new" "\$TO"
# Also when it has never run: it waits for these.
systemctl restart stormcentral-drive
EOF
  chmod 755 /usr/local/bin/stormcentral-drive-roads
  forecast_unit stormcentral-drive "Storm Central's weather along a drive" "" <<EOF
Environment=DRIVE_HOST=127.0.0.1 DRIVE_PORT=8091 DRIVE_ROADS=$FC/roads.bin
# Not without the roads.
ExecCondition=/usr/bin/test -s $FC/roads.bin
Nice=5
CPUWeight=50
MemoryMax=$([ -n "${APP_ENV:-}" ] && echo 400M || echo 450M)
# Before the forecast, after a build of the app.
OOMScoreAdjust=650
EOF
  sed -i "s#^ExecStart=.*#ExecStart=$(command -v node) --max-old-space-size=96 $FC/drive.mjs#" /etc/systemd/system/stormcentral-drive.service
  cat >/etc/systemd/system/stormcentral-drive-roads.service <<EOF
[Unit]
Description=Fetch newer roads for Storm Central's weather along a drive

[Service]
Type=oneshot
ExecStart=/usr/local/bin/stormcentral-drive-roads
EOF
  cat >/etc/systemd/system/stormcentral-drive-roads.timer <<EOF
[Unit]
Description=Look for newer roads once a day

[Timer]
OnCalendar=*-*-* 10:40
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  /usr/local/bin/stormcentral-drive-roads || warn "The roads couldn't be fetched, so there's no weather along a drive yet; it tries again every day."
  systemctl enable stormcentral-drive >/dev/null 2>&1
  systemctl enable --now stormcentral-drive-roads.timer >/dev/null 2>&1
  [ ! -s "$FC/roads.bin" ] || systemctl restart stormcentral-drive
}

drive_remove() {
  say "Taking the weather along a drive away"
  systemctl disable --now stormcentral-drive-roads.timer stormcentral-drive >/dev/null 2>&1 || true
  rm -f /etc/systemd/system/stormcentral-drive.service /etc/systemd/system/stormcentral-drive-roads.{service,timer} /usr/local/bin/stormcentral-drive-roads "$FC/roads.bin" "$FC/drive.mjs"
  systemctl daemon-reload
  systemctl reset-failed stormcentral-drive stormcentral-drive-roads >/dev/null 2>&1 || true
}

forecast_remove() {
  say "Taking the forecast server away"
  systemctl disable --now stormcentral-forecast-loader stormcentral-forecast >/dev/null 2>&1 || true
  rm -rf /etc/systemd/system/stormcentral-forecast.service /etc/systemd/system/stormcentral-forecast-loader.service "$FC" "$FC_DATA"
  systemctl daemon-reload
  systemctl reset-failed stormcentral-forecast stormcentral-forecast-loader >/dev/null 2>&1 || true
  if id "$FC_USER" >/dev/null 2>&1; then userdel "$FC_USER"; fi
}
