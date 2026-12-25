#!/bin/bash
# The closed days, once. Needs OPENED.md.   HAIL_WORK=/some/folder bash closed.sh
set -eo pipefail
cd "$(dirname "$0")"; W=${HAIL_WORK:?}
[ -s OPENED.md ] || { echo "The closed days are shut: there's no OPENED.md."; exit 1; }
bash get.sh 2026
python3 cells.py closed
python3 storms.py closed
python3 sets.py closed
python3 fetch.py $W/used-closed.parquet $W/vol 4 | tail -1
python3 air.py $W/used-closed.parquet $W/air-closed.parquet 4
python3 signs.py closed 4 > $W/signs-closed.log
head -1 $W/signs-closed.log
python3 final.py closed 2000 > results/closed-days.txt
python3 falling.py closed > results/falling-closed-days.txt
