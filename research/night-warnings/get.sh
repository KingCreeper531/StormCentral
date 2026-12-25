#!/bin/bash
# One file at a time from each server, never twice.  bash get.sh <folder>
cd "${1:?}" && mkdir -p sbw swdi
(for y in $(seq 2008 2025); do f=sbw/$y.zip; [ -s $f ] || { curl -s --retry 3 -m 900 -o $f.part https://mesonet.agron.iastate.edu/pickup/wwa/${y}_tsmf_sbw.zip && mv $f.part $f; sleep 1; }; done) &
(for k in tvs mda; do for y in $(seq 2008 2025); do f=swdi/$k-$y.csv.gz; [ -s $f ] || { curl -s --retry 3 -m 1800 -o $f.part https://www.ncei.noaa.gov/pub/data/swdi/database-csv/v2/$k-$y.csv.gz && mv $f.part $f; sleep 1; }; done; done) &
[ -s tornadoes.csv ] || curl -s -o tornadoes.csv https://www.spc.noaa.gov/wcm/data/1950-2025_actual_tornadoes.csv
wait
