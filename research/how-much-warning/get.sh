#!/bin/sh
# The data for "how much warning":  sh get.sh <folder>
# One file at a time with a pause, nothing after 2022, nothing twice.
set -eu
cd "$1"; mkdir -p se iem ref
get() { [ -s "$1" ] || { curl -fsS -m 300 -o "$1.part" "$2" && mv "$1.part" "$1"; sleep 1; }; }
N=https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles
I=https://mesonet.agron.iastate.edu
get ref/nexrad.json "$I/geojson/network/NEXRAD.geojson"
# the versions used on December 28, 2026
for v in 2008_c20260323 2009_c20261119 2010_c20261119 2011_c20261119 2012_c20261119 2013_c20260323 2014_c20260323 2015_c20260323 2016_c20261119 2017_c20261119 2018_c20261119 2019_c20261119 2020_c20261119 2021_c20261119 2022_c20261119; do
  y=${v%%_*}
  get "se/$y.csv.gz" "$N/StormEvents_details-ftp_v1.0_d$v.csv.gz"
  get "ref/spc$y.csv" "https://www.spc.noaa.gov/wcm/data/${y}_torn.csv"
  get "iem/TO_$y.zip" "$I/cgi-bin/request/gis/watchwarn.py?accept=shapefile&addsvs=1&limitps=1&phenomena=TO&significance=W&sts=$y-01-01T00:00Z&ets=$((y + 1))-01-01T00:00Z"
done
# ref/days-first.txt and ref/days-second.txt: research/night-warnings on the branch question-night-warnings
