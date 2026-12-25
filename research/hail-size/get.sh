#!/bin/bash
# Reports, storm lists and people: one file at a time from each server, with a pause, never twice.  bash get.sh <folder>
set -u
cd "${1:?}" && mkdir -p lsr swdi spc
(for y in $(seq 2016 2025); do for m in 01 02 03 04 05 06 07 08 09 10 11 12; do
  f=lsr/$y$m.csv; [ -s $f ] && continue
  n=$(date -u -d "$y-$m-01 +1 month" +%Y-%m-01)
  curl -s --retry 3 -m 300 "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?wfo=ALL&sts=$y-$m-01T00:00Z&ets=${n}T00:00Z&fmt=csv" -o $f.part && mv $f.part $f; sleep 1.5
done; done) &
(for y in $(seq 2016 2025); do
  [ -s swdi/hail-$y.ok ] && continue
  curl -s --retry 5 -C - -o swdi/hail-$y.csv.gz https://www.ncei.noaa.gov/pub/data/swdi/database-csv/v2/hail-$y.csv.gz && echo ok > swdi/hail-$y.ok; sleep 1
 done) &
([ -s spc/1955-2025_hail.csv ] || { curl -s -o spc/h.zip https://www.spc.noaa.gov/wcm/data/1955-2025_hail.csv.zip; unzip -o -q spc/h.zip -d spc; }
 [ -s people.txt ] || curl -s -o people.txt https://www2.census.gov/geo/docs/reference/cenpop2020/blkgrp/CenPop2020_Mean_BG.txt) &
wait
