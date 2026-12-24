#!/bin/bash
# map.sh <model.json> <folder> <variants> <grids> <id>
i=$5; mkdir -p $2; [ -s $2/$i.json ] && exit 0
python3 - $i <<'P'
import sys,json,gzip,os
i=sys.argv[1]; o=f"pts/{i}.st.json"
if not os.path.exists(o) and os.path.exists(f"truth/{i}.json.gz"): t=json.load(gzip.open(f"truth/{i}.json.gz")); json.dump([[s["lat"],s["lon"]] for s in t["stations"] if s["line"][t["back"]+10]!="?"],open(o,"w"))
P
[ -s pts/$i.st.json ] && p=pts/$i.st.json || p=-
nice -n 5 node out/map.mjs raw/$i tab $1 $2/$i $p $3 $4
