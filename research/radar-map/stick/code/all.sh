#!/bin/bash
# every frame: raw files, our first version, NOAA's maps; raw files are deleted again
cd "$(dirname "$0")"; mkdir -p ../tmp ../maps/v1
for f in ${@:-$(python3 -c "import json;print(*[f['id'] for f in json.load(open('../frames.json'))['frames']])")}; do
  [ -s ../truth/$f.json.gz ] || { echo "$f: no truth yet"; continue; }
  if [ ! -s ../maps/v1/$f.npz ]; then
    rm -rf ../tmp/raw; nice -n 19 python3 l3.py $f ../tmp/raw || continue
    python3 -c "
import gzip,json,sys;d=json.load(gzip.open('../truth/$f.json.gz'));json.dump([[s['id'],s['lat'],s['lon']] for s in d['stations']],open('../tmp/pts.json','w'))"
    nice -n 19 node --max-old-space-size=2500 out/v1.mjs ../tmp/raw ../tmp/v1.bin ../tmp/pts.json && nice -n 19 python3 pack.py $f ../tmp/v1.bin; rm -rf ../tmp/raw ../tmp/v1.bin*
  fi
  nice -n 19 python3 noaa.py $f
done
