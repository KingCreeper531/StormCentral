#!/bin/bash
# maps.sh <stick folder> <frame ...>: raw files -> whole map in TS -> ../maps/ours/<frame>.npz; raw files are deleted again
cd "$(dirname "$0")"; export OMP_NUM_THREADS=1; ROOT=$1; shift
for f in "$@"; do
  [ -s ../maps/ours/$f.npz ] && continue
  d=../data/raw/$f; rm -rf $d; nice -n 19 ../venv/bin/python raw.py $ROOT $f $d || continue
  python3 -c "
import gzip,json,sys;d=json.load(gzip.open('$ROOT/truth/$f.json.gz'));json.dump([[s['id'],s['lat'],s['lon']] for s in d['stations']],open('../data/raw/pts-$f.json','w'))"
  nice -n 19 node --max-old-space-size=3000 ../out/map2.mjs $d ../data/F_ours.json ../data/tab ../data/raw/$f.bin ../data/raw/pts-$f.json && nice -n 19 python3 pack2.py $f ../data/raw/$f.bin ours; rm -rf $d ../data/raw/$f.bin* ../data/raw/pts-$f.json
done
