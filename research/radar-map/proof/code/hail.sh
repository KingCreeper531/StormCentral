#!/bin/bash
# after the maps: the new hail hours. Radar files -> packed volumes -> our hail map; NOAA's; scored with the height job's own program
cd "$(dirname "$0")/../h3/code"; until grep -q NOWDONE ../../../fresh-proof/fetch.log; do sleep 5; done
V=../../../height/venv/bin/python
SIZES=1 nice -n 19 node out/feed.mjs ../data/feed50.json ../data/case ../data/feed_log.json
nice -n 19 $V noaacase.py; nice -n 19 $V env.py $(python3 -c "import json;print(' '.join(c['hour'][:13].replace('-','').replace('T','') for c in json.load(open('../data/cases.json'))))")
nice -n 19 node out/casecalc.mjs big,small a fill1 '{"join":"near","within":50,"fill":1}' 180
IDS=$(python3 -c "import json;print(','.join(c['id'] for c in json.load(open('../data/cases.json'))))")
nice -n 19 node out/casecalc.mjs $IDS a fill1 '{"join":"near","within":50,"fill":1}' 180
for s in big small; do nice -n 19 $V hail_score.py $s fill1; done > ../data/hail_new.txt; echo HAILDONE
