#!/bin/bash
# after the maps: pieces only (cost and memory), the raw map and the map without a second look at always-echo places, all for one clear night
cd "$(dirname "$0")"; while pgrep -f "maps3.sh ../../stick|after_c.sh" >/dev/null; do sleep 5; done
f=cclear251005-251005-05; d=../data/raw_keep; echo '[]' > ../data/raw/none.json; mkdir -p ../maps/raw ../maps/skip
PIECES=1 nice -n 19 node ../out/map_cost.mjs $d ../data/F_ours.json ../data/tab ../data/raw/z.bin ../data/raw/none.json
RAW=1 nice -n 19 node --max-old-space-size=3000 ../out/map_cost.mjs $d ../data/F_ours.json ../data/tab ../data/raw/raw.bin ../data/raw/none.json > /dev/null
SKIP=1 nice -n 19 node --max-old-space-size=3000 ../out/map_cost.mjs $d ../data/F_ours.json ../data/tab ../data/raw/skip.bin ../data/raw/none.json > /dev/null
python3 - <<P
import numpy as np
for n in("raw","skip"):
    v=np.fromfile("../data/raw/"+n+".bin",np.uint8).reshape(7000,14000); np.savez_compressed("../maps/"+n+"/$f.npz",v=v,lat0=55-.0025,lon0=-130+.0025,dlat=.005,dlon=.005,age=np.zeros((350,700),np.uint16)); print(n,"echo %.4f"%((v>75)&(v<255)).mean())
P
rm -f ../data/raw/raw.bin* ../data/raw/skip.bin* ../data/raw/z.bin*
