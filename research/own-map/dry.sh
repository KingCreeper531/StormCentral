#!/bin/bash
cd "$(dirname "$0")"
U=https://build.protomaps.com/20261223.pmtiles
run(){ echo "== $*"; nice ./bin/pmtiles extract $U /tmp/x.pmtiles --dry-run "$@" > out.txt 2>&1 & p=$!; m=0; while kill -0 $p 2>/dev/null; do r=$(awk '/VmHWM/{print $2}' /proc/$p/status 2>/dev/null); [ -n "$r" ] && m=$r; sleep 0.1; done; grep -E "Region tiles|transferred|required|Completed|rror" out.txt | cut -d' ' -f3-; echo "peak ${m} KB"; }
for z in 5 6 7 9 10 11 12; do run --maxzoom=$z; done
for z in 11 12 13 14 15; do run --region=lower48.geojson --maxzoom=$z; done
run --region=us-all.geojson --maxzoom=15
run --region=ok.geojson --maxzoom=15
