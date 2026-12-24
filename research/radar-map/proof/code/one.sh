#!/bin/bash
# one.sh <stick folder name> <frame>: files, the three versions of our map, packed; raw files deleted again
cd "$(dirname "$0")"; B=$PWD/../..; f=$2; d=$PWD/../tmp/raw-$f; [ -s ../maps/B+est/$f.npz ] && exit 0
rm -rf $d; (cd $B/reach/code && nice -n 19 python3 raw.py ../../$1 $f $d) || exit 1
python3 -c "
import gzip,json;d=json.load(gzip.open('$B/$1/truth/$f.json.gz'));json.dump([[s['id'],s['lat'],s['lon']] for s in d['stations']],open('$d/pts.json','w'))"
nice -n 19 node --max-old-space-size=3000 ../out/map_proof.mjs $d $B/reach/data/F_ours.json ../data/tab ../tmp/$f.bin $d/pts.json && nice -n 19 python3 pack.py $f ../tmp/$f.bin; rm -rf $d ../tmp/$f.bin*
