#!/usr/bin/env bash
# The encrypted line between the app's server (setup.sh) and the second one that works for it (worker.sh), over the SSH
# that is open there anyway. Both read this file. The app's server calls, never the other way round: the second one gets nothing
# that opens anything there. Its key may do one thing on the second server: reach the two addresses below. To the app, what
# runs there looks as if it ran here:
#   127.0.0.1:8190 here is 127.0.0.1:8090 there (our own forecast), 8191 is 8091 (the weather along a drive)
#
# What each server has to know of the other is in a code of 72 characters that its script prints (`make_code`): address,
# port and public key. Nothing in it is a secret. A sum in it finds every mistake in copying.
LINE_USER=stormcentral-line
LINE_PORTS=(8190:8090 8191:8091)
# In front of an ed25519 key's own 32 bytes, as OpenSSH writes them.
KEY_HEAD=0000000b7373682d6564323535313900000020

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
ExecStart=/usr/bin/ssh -N -T -4 -F /dev/null -i $LINE_DIR/key -p $2 -o IdentitiesOnly=yes -o BatchMode=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=10 -o ServerAliveInterval=2 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=yes -o HostKeyAlias=stormcentral-worker -o HostKeyAlgorithms=ssh-ed25519 -o UserKnownHostsFile=$LINE_DIR/known -o GlobalKnownHostsFile=/dev/null -o UpdateHostKeys=no$forwards $LINE_USER@$1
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
