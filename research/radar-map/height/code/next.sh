#!/bin/bash
# waits for the hour, plays it four ways, then loads the cases, one after another
cd "$(dirname "$0")"
while pgrep -f "out/feed.mjs ../data/hour.json" >/dev/null; do sleep 5; done
for x in "plain a" "stormy a" "plain b" "stormy b"; do set -- $x; nice -n 19 node out/replay.mjs $1 $2 10800 14400 120 13800 > ../tmp/replay_$1_$2.log 2>&1; done
nice -n 19 node out/feed.mjs ../data/feed_practice.json ../data/case ../data/feed_practice_log.json > ../tmp/feed_practice.log 2>&1
SIZES=0.5 nice -n 19 node out/feed.mjs ../data/feed_tops.json ../data/tops ../data/feed_tops_log.json > ../tmp/feed_tops.log 2>&1
