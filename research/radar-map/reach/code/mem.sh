#!/bin/bash
cd "$(dirname "$0")"; export OMP_NUM_THREADS=1; d=../data/raw/mem; echo '[]' > ../data/raw/none.json; nice -n 19 ../venv/bin/python raw.py ../../stick spring-260405-15 $d
for h in 160 256; do PIECES=1 nice -n 19 node --max-old-space-size=$h ../out/map_cost.mjs $d ../data/F_ours.json ../data/tab ../data/raw/z.bin ../data/raw/none.json 2>&1 | tail -1 | sed "s/^/heap $h: /"; done; rm -rf $d ../data/raw/z.bin* ../data/raw/none.json; echo done
