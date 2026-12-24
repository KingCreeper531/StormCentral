#!/bin/bash
cd "$(dirname "$0")"
while pgrep -f "feed.mjs ../data/feed_practice50" >/dev/null; do sleep 5; done
run() { nice -n 19 node out/casecalc.mjs practice "$@" >> ../tmp/hailvars.log 2>&1; }
run a near50 '{"join":"near","within":50}' 240
run a m50w '{"L":50,"within":50}' 240
run b near50b '{"join":"near","within":50}' 240
run a tau50 '{"L":70,"tau":240,"within":50}' 120
