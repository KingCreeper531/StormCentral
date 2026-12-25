#!/bin/bash
# Reports and storm lists: one file at a time from each server, with a pause, never twice.
#   HAIL_WORK=/some/folder bash get.sh
set -u
cd "${HAIL_WORK:?}" && mkdir -p raw/lsr raw/swdi raw/spc && cd raw
(for y in $(seq 2014 2025); do for m in 01 02 03 04 05 06 07 08 09 10 11 12; do
  f=lsr/$y$m.csv; [ -s $f ] && continue
  n=$(date -u -d "$y-$m-01 +1 month" +%Y-%m-01)
  curl -s --retry 3 -m 300 "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?wfo=ALL&sts=$y-$m-01T00:00Z&ets=${n}T00:00Z&fmt=csv" -o $f; sleep 1.5
done; done) &
(f=1955-2025_hail.csv; [ -s spc/$f ] || { curl -s -O https://www.spc.noaa.gov/wcm/data/$f.zip; unzip -o -q $f.zip -d spc; }
 for y in $(seq 2014 2025); do
  [ -s swdi/hail-$y.ok ] && continue
  curl -s --retry 5 -C - -o swdi/hail-$y.csv.gz https://www.ncei.noaa.gov/pub/data/swdi/database-csv/v2/hail-$y.csv.gz && echo ok > swdi/hail-$y.ok; sleep 1
 done
 [ -s people.txt ] || curl -s -o people.txt https://www2.census.gov/geo/docs/reference/cenpop2020/blkgrp/CenPop2020_Mean_BG.txt) &
wait
# 2026, only with: bash get.sh 2026
[ "${1:-}" = 2026 ] || exit 0
[ -s spc/StormEvents_2026.csv.gz ] || curl -s -o spc/StormEvents_2026.csv.gz https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/StormEvents_details-ftp_v1.0_d2026_c20261119.csv.gz
for m in 01 02 03 04 05 06 07 08 09 10 11 12; do
  f=lsr/2026$m.csv; n=$(date -u -d "2026-$m-01 +1 month" +%Y-%m-01); [ $m = 12 ] && n=2026-12-17
  [ -s $f ] || { curl -s --retry 3 -m 300 "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?wfo=ALL&sts=2026-$m-01T00:00Z&ets=${n}T00:00Z&fmt=csv" -o $f; sleep 1.5; }
  [ -s swdi/hail-2026$m.ok ] || { curl -s --retry 5 -C - -o swdi/hail-2026$m.csv.gz https://www.ncei.noaa.gov/pub/data/swdi/database-csv/v2/hail-2026$m.csv.gz && echo ok > swdi/hail-2026$m.ok; sleep 1; }
done
