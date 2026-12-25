#!/bin/bash
# Warnings with every change of their outline (the ready yearly files have only the first one), radar marks, tornadoes.
# One file at a time from each server, never twice.  bash get.sh <folder>
cd "${1:?}" && mkdir -p sbw swdi
ask() { [ -s sbw/$1.zip ] || { curl -s --retry 3 -m 900 -o sbw/$1.part "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=shapefile&sts=$2&ets=$3&limit1=yes&limitps=yes&phenomena=TO&significance=W&addsvs=yes" && mv sbw/$1.part sbw/$1.zip; sleep 2; }; }
(for y in $(seq 2008 2025); do ask ${y}a $y-01-01T00:00Z $y-07-01T00:00Z; ask ${y}b $y-07-01T00:00Z $((y+1))-01-01T06:00Z; done) &
(for k in tvs mda; do for y in $(seq 2008 2025); do f=swdi/$k-$y.csv.gz; [ -s $f ] || { curl -s --retry 3 -m 1800 -o $f.part https://www.ncei.noaa.gov/pub/data/swdi/database-csv/v2/$k-$y.csv.gz && mv $f.part $f; sleep 1; }; done; done) &
[ -s tornadoes.csv ] || curl -s -o tornadoes.csv https://www.spc.noaa.gov/wcm/data/1950-2025_actual_tornadoes.csv
wait
