#!/bin/bash
# like maps.sh, but the next moment downloads while this one is worked out (never more than 2 waiting)
cd "$(dirname "$0")"; export OMP_NUM_THREADS=1; ROOT=$1; shift
( for f in "$@"; do [ -s ../maps/safe/$f.npz ] && continue; d=../data/raw/$f; [ -e $d.ok ] && continue
  while [ $(ls ../data/raw/*.ok 2>/dev/null | wc -l) -ge 2 ]; do sleep 3; done
  rm -rf $d; nice -n 19 ../venv/bin/python raw.py $ROOT $f $d && touch $d.ok || touch $d.bad; done ) &
for f in "$@"; do
  [ -s ../maps/safe/$f.npz ] && continue
  d=../data/raw/$f; while [ ! -e $d.ok ] && [ ! -e $d.bad ]; do sleep 2; done; [ -e $d.bad ] && { echo "$f: download failed"; continue; }
  python3 -c "
import gzip,json;d=json.load(gzip.open('$ROOT/truth/$f.json.gz'));json.dump([[s['id'],s['lat'],s['lon']] for s in d['stations']],open('../data/raw/pts-$f.json','w'))"
  nice -n 19 node --max-old-space-size=3000 ../out/map3.mjs $d ../data/F_ours.json ../data/tab ../data/raw/$f.bin ../data/raw/pts-$f.json && nice -n 19 python3 pack3.py $f ../data/raw/$f.bin; rm -rf $d $d.ok ../data/raw/$f.bin* ../data/raw/pts-$f.json
done
wait
