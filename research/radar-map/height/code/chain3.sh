#!/bin/bash
cd "$(dirname "$0")"
nice -n 19 node out/feed.mjs ../data/feed_practice50.json ../data/case ../data/feed_practice_log.json > ../tmp/feed_practice.log 2>&1
SIZES=0.5 nice -n 19 node out/feed.mjs ../data/feed_tops.json ../data/tops ../data/feed_tops_log.json > ../tmp/feed_tops.log 2>&1
nice -n 19 node out/feed.mjs ../data/feed_exam50.json ../data/case ../data/feed_exam_log.json > ../tmp/feed_exam.log 2>&1
