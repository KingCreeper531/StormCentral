#!/bin/bash
cd "$(dirname "$0")"
while pgrep -f "out/replay.mjs plain b" >/dev/null; do sleep 2; done
nice -n 19 node out/replay.mjs stormy b 10800 12000 120 > ../tmp/replay_stormy_b.log 2>&1
rm -rf ../data/hour
nice -n 19 node out/feed.mjs ../data/feed_practice.json ../data/case ../data/feed_practice_log.json > ../tmp/feed_practice.log 2>&1
SIZES=0.5 nice -n 19 node out/feed.mjs ../data/feed_tops.json ../data/tops ../data/feed_tops_log.json > ../tmp/feed_tops.log 2>&1
