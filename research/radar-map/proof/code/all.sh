#!/bin/bash
# all new moments: NOAA's maps, then ours in three versions. The next moment's files load while this one is worked out.
cd "$(dirname "$0")"; B=$PWD/../..; F=$(python3 -c "import json;print(*[f['id'] for f in json.load(open('$B/stick-proof/frames.json'))['frames']])")
( for f in $F; do d=$PWD/../tmp/raw-$f; [ -s ../maps/B+est/$f.npz ] && continue
  while [ $(ls ../tmp/*.ok 2>/dev/null | wc -l) -ge 2 ]; do sleep 3; done
  (cd $B/reach/code && nice -n 19 python3 raw.py ../../stick-proof $f $d) && touch $d.ok || touch $d.bad; done ) &
for f in $F; do [ -s ../maps/B+est/$f.npz ] && continue; d=$PWD/../tmp/raw-$f
  until [ -s $B/stick-proof/truth/$f.json.gz ]; do sleep 5; done
  (cd $B/stick-proof/code && nice -n 19 python3 noaa.py $f)
  while [ ! -e $d.ok ] && [ ! -e $d.bad ]; do sleep 2; done; [ -e $d.bad ] && { echo "$f failed"; continue; }
  python3 -c "
import gzip,json;d=json.load(gzip.open('$B/stick-proof/truth/$f.json.gz'));json.dump([[s['id'],s['lat'],s['lon']] for s in d['stations']],open('$d/pts.json','w'))"
  nice -n 19 node --max-old-space-size=3000 ../out/map_proof.mjs $d $B/reach/data/F_ours.json ../data/tab ../tmp/$f.bin $d/pts.json && nice -n 19 python3 pack.py $f ../tmp/$f.bin; rm -rf $d $d.ok ../tmp/$f.bin*
done; wait; echo ALLDONE
