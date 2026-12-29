#!/usr/bin/env bash
# The line to the second server across an ocean: two network namespaces, 55 ms and some loss each way, the SSH of vps/line.sh
# between them. Does a burst of radar tiles hold up the forecast's answers?   sudo run.sh LOSS% cubic|bbr SECONDS
set -euo pipefail
LOSS=$1 CC=$2 SECONDS_EACH=$3
HERE=$(cd "$(dirname "$0")" && pwd)
NODE=$(command -v node)
T=$(mktemp -d); chmod 755 "$T"
trap 'kill $(jobs -p) 2>/dev/null || true; ip netns del app 2>/dev/null || true; ip netns del second 2>/dev/null || true' EXIT
ip netns add app; ip netns add second
ip link add a0 netns app type veth peer name s0 netns second
for x in "app a0 10.9.0.1" "second s0 10.9.0.2"; do
  read -r ns dev addr <<<"$x"
  ip -n "$ns" addr add "$addr/24" dev "$dev"; ip -n "$ns" link set "$dev" up; ip -n "$ns" link set lo up
  # One packet is one packet: else what's lost is 64 KB at a time.
  ip netns exec "$ns" ethtool -K "$dev" tso off gso off gro off >/dev/null
  ip netns exec "$ns" sysctl -qw net.ipv4.tcp_congestion_control="$CC" || echo "It stays $(ip netns exec "$ns" cat /proc/sys/net/ipv4/tcp_congestion_control)"
  if [ "$LOSS" != none ]; then ip netns exec "$ns" tc qdisc add dev "$dev" root netem delay 55ms loss "$LOSS%" rate 500mbit limit 50000; fi
done
ssh-keygen -q -t ed25519 -N "" -f "$T/host"; ssh-keygen -q -t ed25519 -N "" -f "$T/key"
mkdir -p /run/sshd; mkdir -m 700 "$T/in"; cp "$T/key.pub" "$T/in/keys"
ip netns exec second "$(command -v sshd)" -D -f /dev/null -h "$T/host" -o ListenAddress=10.9.0.2 -o AuthorizedKeysFile="$T/in/keys" -o StrictModes=no -o PermitRootLogin=prohibit-password -o PidFile=none 2>/dev/null &
ip netns exec second "$NODE" "$HERE/second.mjs" &
sleep 1
line() { ip netns exec app ssh -N -T -4 -F /dev/null -i "$T/key" -o IdentitiesOnly=yes -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=2 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR "$@" root@10.9.0.2 & }
line -L 8190:127.0.0.1:8090 -L 8192:127.0.0.1:8092
line -L 8292:127.0.0.1:8092
sleep 5
if [ "$LOSS" != none ]; then ip netns exec app ping -q -c 200 -i 0.02 10.9.0.2 | tail -2; fi
ip netns exec app "$NODE" "$HERE/ask.mjs" "$LOSS% $CC" "$SECONDS_EACH"
