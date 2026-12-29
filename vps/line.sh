#!/usr/bin/env bash
# The encrypted line between the app's server (setup.sh) and the second one that works for it (worker.sh), over the SSH
# that is open there anyway. The app's server calls, never the other way round: the second one gets nothing that opens
# anything there. Its key may do one thing on the second server: reach the two addresses below. To the app, what runs there
# looks as if it ran here:
#   127.0.0.1:8190 here is 127.0.0.1:8090 there (our own forecast), 8191 is 8091 (the weather along a drive)
#
# What each server has to know of the other is in a code of 72 characters that the other one shows: address, port and
# public key. Nothing in it is a secret. A sum in it finds every mistake in copying.
#
# As a command, on either of the two servers (`sudo stormcentral-line`):
#   (nothing)   how the line is, and asks for the other server's code
#   <code>      takes that code
#   none        ends the line and forgets the other server
# and on the app's server only, the switch:
#   on          the app uses our own forecast from now on, from the second server: when Open-Meteo refuses or is silent
#               (on choice: and in the list of sources; on all: and as the first choice). The app is built once more for it.
#   off         and back: as if there were no second server
# Taking a code changes nothing for the app. For the first time, on the app's server:
#   curl -fsSL https://raw.githubusercontent.com/KingCreeper531/StormCentral/main/vps/line.sh | sudo bash
LINE_USER=stormcentral-line
LINE_PORTS=(8190:8090 8191:8091)
# In front of an ed25519 key's own 32 bytes, as OpenSSH writes them.
KEY_HEAD=0000000b7373682d6564323535313900000020

# What a server's code says: CODE_IP, CODE_PORT and CODE_KEY. Or, in plain words, what's wrong with it.
tidy() { tr -d "[:space:]\"'\`" <<<"$1" | tr '[:lower:]' '[:upper:]'; }
# A window that isn't wide enough may have broken a code in two: then the rest comes as a line of its own.
whole_code() { # whole_code TEXT, sets CODE
  local more
  CODE=$(tidy "$1")
  while [[ $CODE == SC[WA]* ]] && [ "${#CODE}" -lt 72 ] && IFS= read -r -t 3 more </dev/tty; do CODE+=$(tidy "$more"); done
}
read_code() { # read_code W|A TEXT
  local t body sum
  t=$(tidy "$2")
  case $t in
    SC"$1"*) ;;
    SCW* | SCA*) echo "That is the code of this server itself. It's for the other one; here goes the one that the other one shows."; return 1 ;;
    *) echo "That isn't a server's code. One starts with SC$1 and has 72 letters and numbers."; return 1 ;;
  esac
  [ "${#t}" = 72 ] || { echo "The code isn't whole: it has ${#t} letters and numbers, and 72 are needed. Copy it again from its beginning to its end."; return 1; }
  body=$(printf '%s===' "${t:3}" | base32 -d 2>/dev/null | od -An -v -tx1 | tr -d ' \n') || body=""
  sum=$({ sed 's/../\\x&/g' <<<"${body:0:76}" | while IFS= read -r h; do printf '%b' "$h"; done; printf '%s' "$1"; } | sha256sum | cut -c1-10)
  [ "${#body}" = 86 ] && [ "${body:76}" = "$sum" ] || { echo "Something in the code isn't as it was made: a letter is wrong or two have changed places. Copy it again; don't type it."; return 1; }
  CODE=$t
  CODE_IP=$((16#${body:0:2})).$((16#${body:2:2})).$((16#${body:4:2})).$((16#${body:6:2}))
  CODE_PORT=$((16#${body:8:4}))
  CODE_KEY="ssh-ed25519 $({ printf '\0\0\0\013ssh-ed25519\0\0\0 '; sed 's/../\\x&/g' <<<"${body:12:64}" | while IFS= read -r h; do printf '%b' "$h"; done; } | base64 -w 0)"
}

hex() { od -An -v -tx1 | tr -d ' \n'; }
unhex() { local h=$1 out="" i; for ((i = 0; i < ${#h}; i += 2)); do out+="\\x${h:i:2}"; done; printf '%b' "$out"; }

# make_code W|A IP PORT "ssh-ed25519 AAAA…": the code of the second server (W) or the app's (A).
make_code() {
  local key body a b c d
  key=$(cut -d' ' -f2 <<<"$4" | base64 -d | hex)
  [ "${key:0:${#KEY_HEAD}}" = "$KEY_HEAD" ] && [ "${#key}" = 102 ] || { echo "That isn't an ed25519 key." >&2; return 1; }
  IFS=. read -r a b c d <<<"$2"
  body=$(printf '%02x%02x%02x%02x%04x%s' "$a" "$b" "$c" "$d" "$3" "${key:38}")
  printf 'SC%s%s\n' "$1" "$(unhex "$body$(unhex "$body" | cat - <(printf '%s' "$1") | sha256sum | cut -c1-10)" | base32 -w 0 | tr -d =)"
}

# The address this server is reached at from outside: the one it calls others from.
own_ip() { ip -4 route get "${1:-1.1.1.1}" 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1; }

# Puts a file in its place only when it's another one. Says so: 0 when it was changed.
put() { # put FILE MODE OWNER < content
  local new
  new=$(mktemp "$1.XXXXXX")
  cat >"$new"
  chmod "$2" "$new"
  chown "$3" "$new"
  if cmp -s "$new" "$1"; then rm -f "$new"; return 1; fi
  mv -f "$new" "$1"
}

line_user() { # line_user HOME
  id "$LINE_USER" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$1" --shell /usr/sbin/nologin "$LINE_USER"
}

# ── On the app's server ─────────────────────────────────────────────────────
LINE_DIR=/etc/stormcentral-line

# Its key, made once and never shown. Prints the public half.
line_key() {
  line_user "$LINE_DIR"
  mkdir -p "$LINE_DIR"
  chmod 755 "$LINE_DIR"
  if [ ! -s "$LINE_DIR/key" ] || [ ! -s "$LINE_DIR/key.pub" ]; then
    rm -f "$LINE_DIR/key" "$LINE_DIR/key.pub"
    ssh-keygen -q -t ed25519 -N "" -C "$LINE_USER" -f "$LINE_DIR/key" >/dev/null
  fi
  chown "$LINE_USER" "$LINE_DIR/key"
  chmod 400 "$LINE_DIR/key"
  cat "$LINE_DIR/key.pub"
}

# line_call IP PORT "ssh-ed25519 …": keeps the line to the second server up. One that works isn't touched.
line_call() {
  local p l r forwards="" changed="" unit=/etc/systemd/system/stormcentral-line.service
  line_key >/dev/null
  for p in "${LINE_PORTS[@]}"; do l=${p%:*} r=${p#*:} forwards+=" -L 127.0.0.1:$l:127.0.0.1:$r"; done
  if put "$LINE_DIR/known" 644 root:root <<<"stormcentral-worker $3"; then changed=yes; fi
  if put "$unit" 644 root:root <<EOF; then changed=yes; fi
[Unit]
Description=Storm Central's line to its second server
After=network-online.target
Wants=network-online.target
# However often it fails, it's tried again, after 1 to 15 seconds.
StartLimitIntervalSec=0

[Service]
User=$LINE_USER
# Without a word for 6 seconds the line counts as dead and is made anew. Only the server with the right key counts as the second one.
ExecStart=/usr/bin/ssh -N -T -4 -F /dev/null -i $LINE_DIR/key -p $2 -o IdentitiesOnly=yes -o BatchMode=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=10 -o ServerAliveInterval=2 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=yes -o HostKeyAlias=stormcentral-worker -o HostKeyAlgorithms=ssh-ed25519 -o UserKnownHostsFile=$LINE_DIR/known -o GlobalKnownHostsFile=/dev/null -o UpdateHostKeys=no -o Compression=yes$forwards $LINE_USER@$1
Restart=always
RestartSec=1
RestartSteps=4
RestartMaxDelaySec=15
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
CapabilityBoundingSet=
MemoryMax=100M

[Install]
WantedBy=multi-user.target
EOF
  if [ -n "$changed" ]; then systemctl daemon-reload; fi
  systemctl enable stormcentral-line >/dev/null 2>&1 || true
  if [ -n "$changed" ] || ! systemctl is-active -q stormcentral-line; then systemctl restart stormcentral-line || true; fi
}

line_hang_up() {
  [ -e /etc/systemd/system/stormcentral-line.service ] || return 0
  systemctl disable --now stormcentral-line >/dev/null 2>&1 || true
  rm -f /etc/systemd/system/stormcentral-line.service "$LINE_DIR/known"
  systemctl daemon-reload
  systemctl reset-failed stormcentral-line >/dev/null 2>&1 || true
}

# Whether the forecast on the second server answers through the line, for as long as it takes to come up.
line_answers() {
  local n
  for n in $(seq "${1:-10}"); do
    if curl -s -m 3 http://127.0.0.1:8190/status | jq -e 'has("ok")' >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}

# ── On the second server ────────────────────────────────────────────────────
LINE_HOME=/var/lib/stormcentral-line
LINE_RULES=/etc/ssh/sshd_config.d/90-stormcentral-line.conf

# line_answer IP "ssh-ed25519 …": lets the app's server in, for these addresses only and from its own address only. No
# shell, no files, nothing else. (root's file in root's folder: whoever comes in by it can't change it.)
line_answer() {
  local p may=""
  line_user "$LINE_HOME"
  for p in "${LINE_PORTS[@]}"; do may+=",permitopen=\"127.0.0.1:${p#*:}\""; done
  mkdir -p "$LINE_HOME/.ssh"
  chown root:root "$LINE_HOME" "$LINE_HOME/.ssh"
  chmod 755 "$LINE_HOME" "$LINE_HOME/.ssh"
  put "$LINE_HOME/.ssh/authorized_keys" 644 root:root <<<"from=\"$1\",restrict,port-forwarding$may,permitlisten=\"127.0.0.1:1\",command=\"/usr/sbin/nologin\" $2" || true
  # permitopen says nothing about a port of one's own there (the port above is one that only root may open) or about the
  # system's sockets, so sshd itself is told, for this user alone. Whoever is logged in notices nothing.
  if put "$LINE_RULES" 644 root:root <<EOF; then
Match User $LINE_USER
	AllowTcpForwarding local
	AllowStreamLocalForwarding no
	AuthenticationMethods publickey
EOF
    mkdir -p /run/sshd
    if ! sshd -t; then rm -f "$LINE_RULES"; echo "sshd doesn't take the rules for the line." >&2; return 1; fi
    if systemctl is-active -q ssh; then systemctl reload ssh; fi
  fi
  # It may have tried for hours before it was let in, which looks like somebody guessing.
  if put /etc/fail2ban/jail.d/zz-stormcentral-line.local 644 root:root <<<"[sshd]
ignoreip = 127.0.0.1/8 ::1 $1"; then systemctl reload-or-restart fail2ban >/dev/null 2>&1 9>&- || true; fi
  fail2ban-client unban "$1" >/dev/null 2>&1 || true
}
line_refuse() { rm -rf "$LINE_HOME/.ssh/authorized_keys" "$LINE_RULES" /etc/fail2ban/jail.d/zz-stormcentral-line.local; pkill -u "$LINE_USER" 2>/dev/null || true; }
line_is_right() {
  local set
  set=$(sshd -T -C "user=$LINE_USER,host=app,addr=$1") || return 1
  grep -qx 'allowtcpforwarding local' <<<"$set" && grep -qx 'allowstreamlocalforwarding no' <<<"$set" && grep -qx 'pubkeyauthentication yes' <<<"$set" && grep -qx 'hostkey /etc/ssh/ssh_host_ed25519_key' <<<"$set" &&
    runuser -u "$LINE_USER" -- test -r "$LINE_HOME/.ssh/authorized_keys"
}

line_is_up() { pgrep -u "$LINE_USER" sshd >/dev/null 2>&1; }

# What the owner does next, with the words that both servers use.
line_next_app() {
  local from=${BRANCH:-main}
  echo "Now on the app's server. Type or paste this there, and give it the code above when it asks:"
  printf '\n  curl -fsSL https://raw.githubusercontent.com/KingCreeper531/StormCentral/%s/vps/line.sh | sudo %sbash\n\n' "$from" "$([ "$from" = main ] || echo "STORMCENTRAL_BRANCH=$from ")"
}

line_show_worker() { # line_show_worker [asks]: the code is asked for right after
  local port
  mkdir -p /run/sshd
  port=$(sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }' | sort -n | head -n 1) || port=""
  echo
  if [ -n "$OTHER" ] && line_is_up; then echo "Connected: the app's server is on the line."; fi
  echo "This server's code, for the app's server (it's no secret):"
  printf '\n%s\n\n' "$(make_code W "$(own_ip "${CODE_IP:-}")" "${port:-22}" "$(cat /etc/ssh/ssh_host_ed25519_key.pub)")"
  [ -z "$OTHER" ] || { line_is_up || echo "The app's server isn't on the line right now. It calls again by itself."; return 0; }
  [ "${1:-}" = asks ] || line_next_app
}

# ── As a command ────────────────────────────────────────────────────────────
# What this server knows of the other: OTHER (its code), and on the app's server FORECAST (on or off: the switch) and ADDED (yes: the
# line in the app's settings is the switch's).
LINE_STATE=/etc/stormcentral-line/state
line_load() {
  OTHER="" FORECAST=off ADDED=""
  # shellcheck disable=SC1090
  if [ -f "$LINE_STATE" ]; then . "$LINE_STATE"; fi
}
line_save() {
  mkdir -p "${LINE_STATE%/*}"
  printf 'OTHER=%q\nFORECAST=%q\nADDED=%q\n' "$OTHER" "$FORECAST" "$ADDED" >"$LINE_STATE.new"
  mv -f "$LINE_STATE.new" "$LINE_STATE"
}

CONF=${CONF:-/etc/stormcentral}
DROP_IN=/etc/systemd/system/stormcentral-app.service.d/workers.conf
LOCAL_UNITS=(stormcentral-forecast.service stormcentral-forecast-loader.service stormcentral-drive.service stormcentral-drive-roads.timer)
app_health() { curl -s -m 5 http://127.0.0.1:3000/api/health; }
# Starts the app anew and waits until it says so itself. Caddy keeps visitors waiting meanwhile.
app_again() { # app_again here|second [started]: it has just been started
  local n
  systemctl daemon-reload
  [ -n "${2:-}" ] || systemctl restart stormcentral-app
  for n in $(seq 40); do
    if app_health | jq -e --arg on "$1" '.ok and (($on == "here" and .workers.forecast.on != "second") or (.workers.forecast.on == $on and .workers.forecast.answers))' >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}
local_units() { # local_units enable|disable: the ones that setup.sh installed here, if it did
  local u
  for u in "${LOCAL_UNITS[@]}"; do if [ -e "/etc/systemd/system/$u" ]; then systemctl "$1" --now "$u" >/dev/null 2>&1 || true; fi; done
}

# ── The switch ──────────────────────────────────────────────────────────────
APP=/opt/stormcentral/app
APP_USER=stormcentral
SETTING=NEXT_PUBLIC_OWN_FORECAST_FOR
as_app_user() { runuser -u "$APP_USER" -- "$@"; }
# How the app that runs now uses our own forecast: that's built into it. Nothing: not at all.
app_use() { app_health | jq -r '.workers.forecast.use // ""' 2>/dev/null || true; }
app_setting() { sed -n "s/^$SETTING=//p" "$CONF/app.env" | tail -n 1 | tr -d "\"'[:space:]"; }
# Written beside it and put in its place whole: it holds the app's keys.
set_app_setting() { # set_app_setting VALUE, or nothing to take it out
  local new=$CONF/app.env.new
  (umask 077 && { grep -v "^$SETTING=" "$CONF/app.env" || true; [ -z "$1" ] || printf '%s=%s\n' "$SETTING" "$1"; } >"$new")
  # (The last line of a file saved without a line break: grep puts one there.)
  chown --reference="$CONF/app.env" "$new"
  chmod --reference="$CONF/app.env" "$new"
  mv -f "$new" "$CONF/app.env"
}

# Builds the version that runs once more, with the settings as they are now. An update builds into the folder that carries the
# version's name, and there the app is running: so it goes on in a copy of it first (hard links: no room, no time).
rebuild() {
  local cur
  (
    flock -w 1200 8 || { echo "An update of the app has been running for 20 minutes."; exit 1; }
    cur=$(as_app_user readlink -f "$APP/current") || exit 1
    case $cur in *-before) ;; *)
      as_app_user rm -rf "$cur-before"
      as_app_user cp -al "$cur" "$cur-before" || exit 1
      # Its files under /_next/static, as app-deploy.sh keeps them for each version.
      as_app_user rm -rf "$APP/static/${cur##*/}-before"
      as_app_user cp -al "$APP/static/${cur##*/}" "$APP/static/${cur##*/}-before" || true
      as_app_user ln -sfn "$cur-before" "$APP/current.new" && as_app_user mv -Tf "$APP/current.new" "$APP/current" || exit 1
      systemctl restart stormcentral-app
      as_app_user rm -f "$cur/.built"
      ;;
    esac
  ) 8>>/run/stormcentral-app-deploy.lock || return 1
  /usr/local/bin/stormcentral-app-deploy --force 8>&-
}

# What looks for trouble on this server once a minute has to ask for the forecast where it is. Got from where this script
# comes from, never out of the app's own folder: root runs it.
trouble_knows() {
  local tool=/usr/local/bin/stormcentral-trouble new
  if [ ! -e "$tool" ] || grep -q workers.env "$tool"; then return 0; fi
  new=$(mktemp)
  if curl -fsSL -m 30 --retry 3 "https://raw.githubusercontent.com/KingCreeper531/StormCentral/${STORMCENTRAL_BRANCH:-main}/vps/trouble.sh" -o "$new" && bash -n "$new" && grep -q workers.env "$new"; then
    install -m 755 "$new" "$tool"
    rm -f "$new"
    return 0
  fi
  rm -f "$new"
  return 1
}

switch_on() { # switch_on [stand-in|choice|all]
  local use=${1:-} was started="" drives=""
  was=$(app_setting)
  case $was in stand-in | choice | all) ;; *) was="" ;; esac
  use=${use:-${was:-stand-in}}
  case $use in stand-in | choice | all) ;; *) echo "It can be: on stand-in, on choice, or on all. Nothing was changed."; return 1 ;; esac
  if [ -z "$OTHER" ]; then echo "There's no second server yet. Take its code first: sudo stormcentral-line"; return 1; fi
  line_answers 10 || { echo "The second server doesn't answer right now. Nothing was changed."; return 1; }
  if [ "$(curl -s -m 3 http://127.0.0.1:8190/status | jq -r .ok)" != true ]; then
    echo "The second server has no recent forecast yet; the first one takes about ten minutes. Nothing was changed."
    return 1
  fi
  if ! as_app_user test -f "$APP/current/src/lib/server/workers.ts"; then
    echo "The app that runs here doesn't know of a second server yet: it's older than that. Nothing was changed."
    return 1
  fi
  if grep -qE '^NEXT_PUBLIC_DRIVES=["'"'"']?on' "$CONF/app.env"; then
    if ! curl -s -m 5 http://127.0.0.1:8191/status | jq -e .roads >/dev/null 2>&1; then
      echo "The app has the weather along a drive (NEXT_PUBLIC_DRIVES), and the second server doesn't answer for that yet. Nothing was changed."
      return 1
    fi
    drives=yes
  fi
  if ! trouble_knows; then
    echo "This server's own look for trouble (vps/trouble.sh) couldn't be brought up to date, and would tell of a forecast that is missing here. Nothing was changed."
    return 1
  fi
  mkdir -p "${DROP_IN%/*}"
  printf 'OWN_FORECAST_SERVER=http://127.0.0.1:8190\nDRIVE_SERVER=http://127.0.0.1:8191\n' >"$CONF/workers.env"
  printf '[Service]\nEnvironmentFile=-%s/workers.env\n' "$CONF" >"$DROP_IN"
  systemctl daemon-reload
  # Whose line it is, for the way back: only what this wrote is taken out again.
  if [ "$was" != "$use" ]; then
    [ -n "$was" ] || ADDED=yes
    set_app_setting "$use"
  fi
  # From here on it's under way: broken off, "on" goes on and "off" goes back.
  FORECAST=on
  line_save
  if [ "$(app_use)" != "$use" ]; then
    echo "The app is built once more, with our own forecast in it ($use). That takes 3 to 10 minutes; it goes on running meanwhile."
    if ! rebuild; then
      echo "That didn't work, so it's as before again."
      if [ -n "$was" ]; then set_app_setting "$was"; fi
      switch_off quietly
      return 1
    fi
    started=yes
  fi
  if app_again second "$started" && [ "$(app_use)" = "$use" ]; then
    # Never on both.
    local_units disable
    echo "Done. The app uses the forecast of the second server ($use). Back again: sudo stormcentral-line off"
    if [ -n "$drives" ]; then echo "The weather along a drive comes from there too."; else echo "The weather along a drive is off, as before (NEXT_PUBLIC_DRIVES)."; fi
  else
    echo "The app didn't get an answer from there, so it's as before again."
    if [ -n "$was" ]; then set_app_setting "$was"; fi
    switch_off quietly
    return 1
  fi
}
switch_off() {
  rm -f "$CONF/workers.env" "$DROP_IN"
  # Not built again for that: with nobody to ask, the app does what it did before, and its next update is without it.
  if [ "$ADDED" = yes ]; then set_app_setting ""; ADDED=""; fi
  FORECAST=off
  line_save
  local_units enable
  app_again here || echo "The app isn't back after 40 seconds. Why: journalctl -u stormcentral-app -n 40"
  [ -n "${1:-}" ] || echo "Done. The app is as it was without a second server."
}

# The switch works on when the window is closed: as a service of its own, whose words are shown here.
SWITCH=stormcentral-switch
switch_apart() {
  local said=/run/$SWITCH.said result=/run/$SWITCH.result shows
  if ! systemctl is-active -q "$SWITCH"; then
    rm -f "$result"
    : >"$said"
    # With the limits that an update of the app has (setup.sh).
    systemd-run --quiet --collect --unit "$SWITCH" -p StandardOutput="append:$said" -p StandardError="append:$said" -p MemoryMax=2400M -p OOMPolicy=continue -p OOMScoreAdjust=800 -p CPUWeight=10 -p IOWeight=10 \
      ${STORMCENTRAL_BRANCH:+-E "STORMCENTRAL_BRANCH=$STORMCENTRAL_BRANCH"} \
      /bin/bash -c '"$0" apart "$@"; echo $? >'"$result" /usr/local/bin/stormcentral-line "$@"
  else
    echo "It's under way already, from another window. This is what it says:"
  fi
  tail -n +1 -f "$said" &
  shows=$!
  while systemctl is-active -q "$SWITCH"; do sleep 1; done
  sleep 1
  kill "$shows" 2>/dev/null || true
  wait "$shows" 2>/dev/null || true
  [ "$(cat "$result" 2>/dev/null)" = 0 ]
}

line_status() {
  local said
  read_code W "$OTHER" || return 1
  if line_answers 5; then
    said=$(curl -s -m 3 http://127.0.0.1:8190/status)
    echo "Connected to the second server ($CODE_IP). Its forecast: $(jq -r 'if .ok then "from " + .run + ", " + (.ageHours * 10 | round / 10 | tostring) + " hours old" else "none yet" end' <<<"$said")."
    if curl -s -m 3 http://127.0.0.1:8191/status | jq -e .roads >/dev/null 2>&1; then echo "The weather along a drive answers there too."; else echo "The weather along a drive doesn't run there (yet)."; fi
  else
    echo "Not connected to the second server ($CODE_IP). It tries again by itself every few seconds. Why: journalctl -u stormcentral-line -n 20"
  fi
  if [ "$FORECAST" = on ]; then echo "The app uses it ($(app_use)). Back again: sudo stormcentral-line off"; else echo "The app doesn't use it. To switch: sudo stormcentral-line on"; fi
}

line_command() {
  local what=${1:-} role other tool
  [ "$(id -u)" = 0 ] || { echo "Run it as root: sudo stormcentral-line" >&2; return 1; }
  if [ -e "$CONF/app.env" ]; then role=app other=W; elif [ -e "$CONF/worker.env" ]; then role=worker other=A; else
    echo "This is neither the app's server nor one set up with vps/worker.sh. Nothing was changed." >&2
    return 1
  fi
  line_load
  # shellcheck disable=SC1091
  if [ "$role" = worker ]; then . "$CONF/worker.env"; fi
  for tool in ssh:openssh-client jq:jq curl:curl ip:iproute2; do command -v "${tool%:*}" >/dev/null || apt-get -o DPkg::Lock::Timeout=300 install -y -q "${tool#*:}" >/dev/null; done
  case $what in
    on | off)
      if [ "$role" = worker ]; then echo "That is switched on the app's server."; return 1; fi
      # The command that runs may be newer than the one that is installed, or only piped in.
      if [ "$(readlink -f "$0")" != /usr/local/bin/stormcentral-line ]; then install -m 755 "$0" /usr/local/bin/stormcentral-line; fi
      switch_apart "$@"
      return
      ;;
    apart)
      shift
      if [ "$1" = on ]; then switch_on "${2:-}"; else switch_off; fi
      return
      ;;
    none)
      if [ "$role" = worker ]; then line_refuse; else
        [ "$FORECAST" != on ] || switch_off
        line_hang_up
      fi
      OTHER=""
      line_save
      echo "The other server is forgotten here."
      return 0
      ;;
    "")
      if [ -n "$OTHER" ]; then if [ "$role" = app ]; then line_status; echo; fi; elif [ "$role" = worker ]; then line_show_worker asks; fi
      if [ -z "$OTHER" ] || [ "$role" = worker ]; then
        while { : </dev/tty; } 2>/dev/null; do
          read -r -p "The code that the other server showed (Enter to leave it as it is): " what </dev/tty || what=""
          [ -n "$what" ] || break
          whole_code "$what"
          if read_code "$other" "$CODE"; then what=$CODE; break; fi
        done
      fi
      if [ -z "$what" ]; then
        if [ "$role" = app ] && [ -n "$OTHER" ] && ! line_answers 1; then line_show_app; fi
        return 0
      fi
      ;;
  esac
  read_code "$other" "$what" || return 1
  OTHER=$CODE
  line_save
  if [ "$role" = app ]; then
    line_call "$CODE_IP" "$CODE_PORT" "$CODE_KEY"
    echo "For the app nothing has changed."
    echo
    if line_answers 3; then echo "Connected to the second server ($CODE_IP). There's nothing more to do on either server."; else line_show_app; fi
    return 0
  fi
  line_answer "$CODE_IP" "$CODE_KEY"
  line_is_right "$CODE_IP" || { echo "SSH on this server doesn't let the line through as it should. Send the output of: sshd -T | grep -i -E 'forward|pubkey|hostkey'"; return 1; }
  echo "Waiting for the app's server to call (up to a minute) ..."
  for _ in $(seq 60); do if line_is_up; then echo "Connected. That was the last step: there's nothing more to do on either server."; return 0; fi; sleep 1; done
  echo "It hasn't called yet. This server has done its part. Now on the app's server, to see how the line is there:"
  printf '\n  sudo stormcentral-line\n\n'
}
line_show_app() {
  echo "This server's code, for the second server (it's no secret):"
  printf '\n%s\n\n' "$(make_code A "$(own_ip "$CODE_IP")" 22 "$(line_key)")"
  echo "Now on the second server. Type this there, and give it the code above when it asks:"
  printf '\n  stormcentral-line\n\n'
}

# Read by another script it only brings its functions; as a command, or piped into bash, it runs.
if [ "${BASH_SOURCE[0]:-$0}" = "$0" ] || [ -z "${BASH_SOURCE[0]:-}" ]; then
  set -euo pipefail
  if [ "${0##*/}" = bash ] && [ "$(id -u)" = 0 ]; then
    # Piped: it puts itself in its place first.
    new=$(mktemp)
    curl -fsSL --retry 3 "https://raw.githubusercontent.com/KingCreeper531/StormCentral/${STORMCENTRAL_BRANCH:-main}/vps/line.sh" -o "$new"
    bash -n "$new"
    install -m 755 "$new" /usr/local/bin/stormcentral-line
    rm -f "$new"
    exec /usr/local/bin/stormcentral-line "$@"
  fi
  line_command "$@"
fi
