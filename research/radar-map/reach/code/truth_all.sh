#!/bin/bash
# truth and NOAA's maps for my own moments, one after the other, patient with the station server
cd "$(dirname "$0")/../../stick-reach/code"
for f in $(python3 -c "import json;print(*[f['id'] for f in json.load(open('../frames.json'))['frames'] if f['set']!='practice'])"); do
  for k in 1 2 3 4; do [ -s ../truth/$f.json.gz ] && break; python3 stations.py $f 2>&1 | tail -1 | cut -c1-300; sleep $((6*k)); done
  python3 noaa.py $f 2>&1 | tail -1
done
