#!/usr/bin/env bash
# Sets up a second server beside the one with the web app (setup.sh): one that only does heavy work for it. There is no
# app here, no database and none of the app's settings or keys. It's for a bare Ubuntu 24.04, logged in as root.
#
# It makes the server safe to leave alone: a firewall that lets only SSH in, Ubuntu's security updates by
# themselves, a pause for whoever guesses passwords, a swap file, the clock on UTC, and a user without rights or a
# password for the work itself. How one logs in stays as it was: a key can be added, but the password goes on working, so
# nobody is locked out by it.
#
# The work: our own US forecast (forecast-server/) and the weather along a drive (drive-server/). They answer on this machine only.
# The app's server reaches them over an encrypted line that it makes itself (line.sh), once each server has the other's
# code: this script prints this one's, and asks for the other. In which order doesn't matter. What runs here follows
# main by itself (worker-update.sh).
#
# Running it again changes nothing that is right already, and finishes a run that was broken off:
#   curl -fsSL https://raw.githubusercontent.com/KingCreeper531/StormCentral/main/vps/worker.sh | sudo bash
set -euo pipefail

# Everything is in main(), so bash has read the whole script before running any of it (setup.sh says why).
main() {

SVC_USER=stormcentral
REPO=https://github.com/KingCreeper531/StormCentral.git
BRANCH=${STORMCENTRAL_BRANCH:-main}
SRC=/usr/local/lib/stormcentral-code
SETTINGS=/etc/stormcentral/worker.env
STEP="" PROBLEMS=()
say() { STEP=$*; printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Run it as root: curl -fsSL … | sudo bash" >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = ubuntu ] || { echo "This is made for Ubuntu 24.04, and here is ${PRETTY_NAME:-something else}. Nothing was changed." >&2; exit 1; }
[ "${VERSION_ID:-}" = 24.04 ] || warn "Made for Ubuntu 24.04; this is ${PRETTY_NAME:-another one}. Carrying on."
# The app's server has rules of its own (web traffic, no restarts by itself): it isn't to get these.
if [ -e /etc/stormcentral/app.env ] || [ -e /etc/stormcentral/setup.env ]; then
  echo "This server was set up with vps/setup.sh (the web app or one of its parts). This script is for another, empty one. Nothing was changed." >&2
  exit 1
fi
exec 9>/run/stormcentral-worker-setup.lock
flock -n 9 || { echo "It's running already, in another window. Nothing was changed." >&2; exit 1; }
# What is installed below may start services, which would hold the lock for good.
apt-get() { command apt-get -o DPkg::Lock::Timeout=600 "$@" 9>&-; }

stopped() {
  local code=$?
  rm -f "${LOG:-}"
  if [ "$code" = 0 ] || [ -z "$STEP" ]; then return; fi
  printf '\n\033[1;31mIt stopped before it was through, at: %s\033[0m\nRun the same command again to finish it.\n' "$STEP" >&2
}
trap stopped EXIT

# (A server can speak German: the answers read below have to be the ones they're compared with.)
unset LANGUAGE
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a LC_ALL=C.UTF-8
SSHD=$(command -v sshd || echo /usr/sbin/sshd)

# ── A key for logging in ────────────────────────────────────────────────────
# Asked first, so that nobody has to wait for a question. No terminal: no key, and nothing else is different.
KEYS_OF=root
if [ -n "${SUDO_USER:-}" ] && id "$SUDO_USER" >/dev/null 2>&1; then KEYS_OF=$SUDO_USER; fi
KEYS_HOME=$(getent passwd "$KEYS_OF" | cut -d: -f6)
KEYS=$KEYS_HOME/.ssh/authorized_keys
# One public key as OpenSSH reads it, on one line and without options in front.
is_key() { [[ $1 =~ ^(ssh-(ed25519|rsa)|ecdsa-sha2-nistp(256|384|521)|sk-(ssh-ed25519|ecdsa-sha2-nistp256)@openssh\.com)\ [A-Za-z0-9+/=]+(\ .*)?$ ]] && ssh-keygen -l -f /dev/stdin <<<"$1" >/dev/null 2>&1; }
NEW_KEY=""
if { : </dev/tty; } 2>/dev/null && ! grep -qsE '^[^#]*(ssh-|ecdsa-|sk-)' "$KEYS"; then
  echo "Your password goes on working for logging in, whatever you answer here."
  while :; do
    read -r -p "Your public SSH key, if you have one (one line that starts with ssh-; Enter for none): " NEW_KEY </dev/tty || NEW_KEY=""
    NEW_KEY=$(sed 's/^[[:space:]]*//; s/[[:space:]]*$//' <<<"$NEW_KEY")
    [ -n "$NEW_KEY" ] || break
    ! is_key "$NEW_KEY" || break
    # What else was pasted is thrown away: left lying, it would be typed into the terminal when this ends.
    while IFS= read -r -s -t 0.5 _ </dev/tty; do :; done
    case $NEW_KEY in
      *PRIVATE*) echo "That is a private key, which never leaves your computer. The public one is in the file whose name ends with .pub." ;;
      *) echo "That isn't a public SSH key." ;;
    esac
  done
fi

# What a server's code says (vps/line.sh makes them): CODE_IP, CODE_PORT and CODE_KEY. Or, in plain words, what's wrong with it. The same
# in setup.sh and worker.sh, which read one before the rest of the code is here.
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

# ── The app's server ────────────────────────────────────────────────────────
APP_CODE="" picked=$BRANCH
# shellcheck disable=SC1090
if [ -f "$SETTINGS" ]; then . "$SETTINGS"; fi
BRANCH=$picked
if { : </dev/tty; } 2>/dev/null; then
  while :; do
    read -r -p "The code that the app's server showed, if it did already (Enter for $([ -n "$APP_CODE" ] && echo "the one from last time; none takes it away" || echo none)): " answer </dev/tty || answer=""
    [ -n "$answer" ] || break
    if [ "${answer,,}" = none ]; then APP_CODE=""; break; fi
    whole_code "$answer"
    if read_code A "$CODE"; then APP_CODE=$CODE; break; fi
  done
fi
if [ -n "$APP_CODE" ] && ! read_code A "$APP_CODE"; then echo "(It's in $SETTINGS.)" >&2; exit 1; fi

# ── Packages ────────────────────────────────────────────────────────────────
say "Ubuntu's packages (a few minutes)"
# A new server is still busy with itself for a moment.
if command -v cloud-init >/dev/null; then timeout 300 cloud-init status --wait >/dev/null 2>&1 || true; fi
# Ubuntu's own updates may be at it, and hold what a try needs: tried again for ten minutes. What a run that was broken
# off left half installed is finished first.
LOG=$(mktemp)
dpkg_configure() { command dpkg --force-confdef --force-confold --configure -a 9>&-; }
again() {
  local n
  for n in $(seq 40); do
    if "$@" >"$LOG" 2>&1; then return 0; fi
    # (A run broken off in the middle of this very one: dpkg wants to finish that first.)
    if grep -q 'dpkg was interrupted' "$LOG"; then dpkg_configure >/dev/null 2>&1 || true; continue; fi
    if ! grep -qiE "could not get lock|locked by another|unable to (acquire|lock)" "$LOG"; then break; fi
    [ "$n" != 1 ] || echo "Ubuntu is installing something itself; waiting for it."
    sleep 15
  done
  tail -n 5 "$LOG" >&2
  return 1
}
again dpkg_configure || warn "Something from before couldn't be finished; going on."
again apt-get update -q || warn "Not every source of packages could be read. Going on with what is known from before."
again apt-get install -y -q --fix-broken || true
again apt-get upgrade -y -q -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold ||
  warn "Not everything could be brought up to date. The security updates below go on trying."
again apt-get install -y -q ca-certificates curl git gnupg iproute2 jq procps tzdata ufw openssh-server unattended-upgrades fail2ban python3-systemd

# ── Logging in ──────────────────────────────────────────────────────────────
if [ -n "$NEW_KEY" ]; then
  say "Your key"
  group=$(id -gn "$KEYS_OF")
  # As that user: its folder is its own, and root follows no link there.
  runuser -u "$KEYS_OF" -- sh -c 'umask 077; mkdir -p "$(dirname "$1")"; [ -z "$(tail -c 1 "$1" 2>/dev/null)" ] || echo >>"$1"; grep -qxF -- "$2" "$1" 2>/dev/null || printf "%s\n" "$2" >>"$1"; chmod 700 "$(dirname "$1")"; chmod 600 "$1"' sh "$KEYS" "$NEW_KEY"
  echo "It's in $KEYS (user $KEYS_OF, group $group). The password works as before."
fi
# The ports SSH is reached by here: the ones it's set to, and the one this very login came through.
mkdir -p /run/sshd
PORTS=$({ "$SSHD" -T 2>/dev/null | awk '$1 == "port" { print $2 }'; awk '{ print $4 }' <<<"${SSH_CONNECTION:-}"; } | grep -xE '[0-9]{1,5}' | sort -un) || PORTS=""
[ -n "$PORTS" ] || PORTS=22

say "Firewall: only SSH comes in (port $(paste -sd ' ' <<<"$PORTS"))"
# First the way in, then the door: nobody who is logged in is cut off.
for p in $PORTS; do ufw allow "$p/tcp" comment "SSH" >/dev/null; done
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
for p in $PORTS; do ufw show added | grep -E "^ufw allow $p/tcp( |$)" >/dev/null || { echo "The firewall didn't take the rule for SSH, so it stays as it was." >&2; exit 1; }; done
ufw --force enable >/dev/null
systemctl enable ufw >/dev/null 2>&1 || true

say "Whoever guesses passwords has to wait"
# Ten wrong ones within ten minutes, from one address: ten minutes without an answer, twice as long the next time, a day
# at most. For somebody who mistyped it that's over soon; a machine that tries thousands gets nowhere.
cat >/etc/fail2ban/jail.d/zz-stormcentral.local <<EOF
[sshd]
enabled = true
backend = systemd
port = $(paste -sd , <<<"$PORTS")
maxretry = 10
findtime = 10m
bantime = 10m
bantime.increment = true
bantime.maxtime = 1d
EOF
systemctl enable fail2ban >/dev/null 2>&1 || true
systemctl restart fail2ban 9>&- || true

# ── Updates ─────────────────────────────────────────────────────────────────
say "Ubuntu's security updates, by themselves"
# Written again each time, as in setup.sh. Unlike there, the server also restarts itself when an update needs it, in the
# early morning: the app goes on without it (that's how it's built), and nobody has to remember it.
cat >/etc/apt/apt.conf.d/90stormcentral <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
#clear Unattended-Upgrade::Allowed-Origins;
#clear Unattended-Upgrade::Origins-Pattern;
Unattended-Upgrade::Allowed-Origins {
  "${distro_id}:${distro_codename}";
  "${distro_id}:${distro_codename}-security";
  "${distro_id}ESMApps:${distro_codename}-apps-security";
  "${distro_id}ESM:${distro_codename}-infra-security";
};
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-WithUsers "true";
Unattended-Upgrade::Automatic-Reboot-Time "09:30";
EOF
systemctl unmask apt-daily.timer apt-daily-upgrade.timer apt-daily.service apt-daily-upgrade.service >/dev/null 2>&1 || true
systemctl enable --now apt-daily.timer apt-daily-upgrade.timer >/dev/null 2>&1 || true

# ── Clock, memory, user ─────────────────────────────────────────────────────
say "Clock on UTC"
timedatectl set-timezone UTC 2>/dev/null || { ln -sfn /usr/share/zoneinfo/Etc/UTC /etc/localtime; echo Etc/UTC >/etc/timezone; }
# A small image may have nothing that keeps the clock right, and an estimate is only as new as the clock says.
keeps_time() { local u; for u in systemd-timesyncd chrony ntpsec; do if systemctl is-enabled "$u" >/dev/null 2>&1; then return 0; fi; done; return 1; }
keeps_time || again apt-get install -y -q systemd-timesyncd || true
timedatectl set-ntp true 2>/dev/null || true

if [ -z "$(swapon --show --noheadings)" ]; then
  say "A 4 GB swap file"
  # One that isn't in use is from a run that was broken off, and may be half of one.
  rm -f /swapfile
  if [ "$(df --output=avail -BM / | tail -n 1 | tr -dc 0-9)" -lt 8000 ]; then
    warn "Less than 8 GB of disk is free, so there's no swap file."
  elif (umask 077 && { fallocate -l 4G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=4096 status=none; }) && mkswap /swapfile >/dev/null && swapon /swapfile; then
    grep -q '^/swapfile ' /etc/fstab || { [ -z "$(tail -c 1 /etc/fstab)" ] || echo >>/etc/fstab; echo '/swapfile none swap sw 0 0' >>/etc/fstab; }
  else
    rm -f /swapfile
    warn "The swap file couldn't be made. The server works without it, with less room for memory."
  fi
fi

say "A user for the work"
id "$SVC_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir /opt/stormcentral --shell /usr/sbin/nologin "$SVC_USER"
mkdir -p /etc/stormcentral
chmod 755 /etc/stormcentral
echo "$SVC_USER: no password, no login, no rights of root's"
printf '%s=%q\n' APP_CODE "$APP_CODE" BRANCH "$BRANCH" >"$SETTINGS"

# ── The work ────────────────────────────────────────────────────────────────
say "Getting Storm Central ($BRANCH)"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL --retry 3 https://deb.nodesource.com/setup_22.x | bash - >/dev/null 9>&-
  again apt-get install -y -q nodejs
fi
if git -C "$SRC" rev-parse -q --verify HEAD >/dev/null 2>&1; then
  git -C "$SRC" fetch -q --depth 1 origin "$BRANCH"
  git -C "$SRC" reset -q --hard FETCH_HEAD
else
  # (One that was broken off is only half there.)
  rm -rf "$SRC"
  git clone -q --depth 1 -b "$BRANCH" "$REPO" "$SRC"
fi
# shellcheck source=vps/line.sh
. "$SRC/vps/line.sh"
# shellcheck source=vps/forecast.sh
. "$SRC/vps/forecast.sh"

say "Our own forecast, and the weather along a drive"
[ "$(df --output=avail -BG /var/lib | tail -n 1 | tr -dc 0-9)" -ge 8 ] || warn "Less than 8 GB of disk is free; the forecast takes up to 5."
forecast_install 9>&-
drive_install 9>&-
git -C "$SRC" rev-parse HEAD >"$FC/updated"
rm -f "$FC/failed"

say "Its updates, by themselves"
install -m 755 "$SRC/vps/worker-update.sh" /usr/local/bin/stormcentral-worker-update
cat >/etc/systemd/system/stormcentral-worker-update.service <<'EOF'
[Unit]
Description=Keep Storm Central's work on this server on the newest version
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/stormcentral-worker-update
TimeoutStartSec=900
Nice=10
EOF
cat >/etc/systemd/system/stormcentral-worker-update.timer <<'EOF'
[Unit]
Description=Look for a new version of Storm Central's work every 10 minutes

[Timer]
OnBootSec=5min
OnUnitActiveSec=10min

[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now stormcentral-worker-update.timer >/dev/null 2>&1

say "The line to the app's server"
[ -s /etc/ssh/ssh_host_ed25519_key.pub ] || ssh-keygen -q -t ed25519 -N "" -f /etc/ssh/ssh_host_ed25519_key
if [ -n "$APP_CODE" ]; then
  line_answer "$CODE_IP" "$CODE_KEY"
  echo "The app's server ($CODE_IP) may ask what runs here, and nothing else."
else
  line_refuse
  echo "The app's server isn't known here yet."
fi

# ── Is it all as it should be? ──────────────────────────────────────────────
say "Looking whether everything is as it should be"
check() { # check "What is so" command...
  local what=$1
  shift
  if "$@" >/dev/null 2>&1; then echo "  ok   $what"; else
    echo "  NO   $what"
    PROBLEMS+=("$what")
  fi
}
firewall_is_right() {
  local p
  ufw status | grep '^Status: active' >/dev/null || return 1
  ufw status verbose | grep 'deny (incoming)' >/dev/null || return 1
  for p in $PORTS; do ufw status | grep -E "^$p/tcp +ALLOW" >/dev/null || return 1; done
}
guard_is_up() { for _ in $(seq 20); do if fail2ban-client status sshd; then return 0; fi; sleep 1; done; return 1; }
work_answers() {
  local n
  systemctl is-active "$2" || return 1
  for n in $(seq 40); do if curl -s -m 3 "http://127.0.0.1:$1/status" | jq -e 'type == "object"'; then return 0; fi; sleep 1; done
  return 1
}
line_is_right() {
  local set
  set=$("$SSHD" -T -C "user=$LINE_USER,host=app,addr=$CODE_IP") || return 1
  grep -qx 'allowtcpforwarding local' <<<"$set" && grep -qx 'allowstreamlocalforwarding no' <<<"$set" && grep -qx 'pubkeyauthentication yes' <<<"$set" && grep -qx 'hostkey /etc/ssh/ssh_host_ed25519_key' <<<"$set" &&
    runuser -u "$LINE_USER" -- test -r "$LINE_HOME/.ssh/authorized_keys"
}
updates_are_on() { systemctl is-enabled apt-daily.timer apt-daily-upgrade.timer && [ "$(apt-config dump | sed -n 's/^APT::Periodic::Unattended-Upgrade "\(.*\)";/\1/p')" = 1 ]; }
check "The firewall is on, and only SSH comes in" firewall_is_right
check "SSH takes logins" "$SSHD" -t
check "Guessing passwords is slowed down" guard_is_up
check "Security updates come by themselves" updates_are_on
check "The clock is on UTC" test "$(date +%Z)" = UTC
check "The clock is kept right" keeps_time
check "There is swap" grep -q '^/' <(swapon --show --noheadings)
check "Our own forecast runs" work_answers 8090 stormcentral-forecast-loader
if [ -s "$FC/roads.bin" ]; then check "The weather along a drive runs" work_answers 8091 stormcentral-drive; else
  echo "  --   The weather along a drive waits for its roads, which aren't published yet. It looks for them once a day"
fi
check "They follow new versions by themselves" systemctl is-active stormcentral-worker-update.timer
[ -z "$APP_CODE" ] || check "The app's server may use its line, and only that" line_is_right
check "The user for the work can't log in" test "$(getent passwd "$SVC_USER" | cut -d: -f7)" = /usr/sbin/nologin
echo "  This server: $(nproc) processor cores, $(awk '/^MemTotal/ { printf "%.1f", $2 / 1048576 }' /proc/meminfo) GB of memory, $(df --output=avail -BG / | tail -n 1 | tr -dc 0-9) GB of disk free"
if [ -e /run/reboot-required ]; then
  echo "  Ubuntu wants a restart to finish its updates. The server does that by itself at 09:30 UTC, or now with: reboot"
fi

if [ "${#PROBLEMS[@]}" -gt 0 ]; then
  say "NOT DONE: ${#PROBLEMS[@]} of these isn't as it should be"
  echo "Run the same command again. If the same line still says NO, send the lines above."
  STEP=""
  exit 1
fi
say "Done"
if [ "$(curl -s -m 3 http://127.0.0.1:8090/status | jq -r .ok 2>/dev/null)" != true ]; then echo "The first forecast is being loaded. It's there in about ten minutes."; fi
if [ -n "$APP_CODE" ] && pgrep -u "$LINE_USER" >/dev/null; then echo "The app's server is on the line."; fi
echo
echo "This server's code, for the app's server (it's no secret):"
echo
make_code W "$(own_ip "${CODE_IP:-}")" "$(sort -n <<<"$PORTS" | head -n 1)" "$(cat /etc/ssh/ssh_host_ed25519_key.pub)"
echo
STEP=""
}

main "$@"
