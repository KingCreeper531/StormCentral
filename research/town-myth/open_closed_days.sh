#!/bin/sh
# Opens the closed weeks. To be run once, after a fresh reader has said OPEN to the pushed PLAN.md.
set -e
seq 2009 2026 | xargs -P4 -n1 python3 prep.py closed
seq 2009 2026 | xargs -P4 -n1 python3 tracks.py closed
for m in any fake real; do python3 crossings.py closed $m; done
python3 towns.py closed blind > /dev/null
python3 result.py closed > output-closed.txt; python3 result.py all > output-all.txt
cat "$TOWN_MYTH_DATA"/raw/str/structure-2026[01][0-9].csv.gz > "$TOWN_MYTH_DATA"/raw/str/structure-2026.csv.gz   # the months as one year
seq 2009 2026 | xargs -P3 -n1 python3 cells.py closed
python3 stormcheck.py closed > stormcheck-closed.txt; python3 stormcheck.py all > stormcheck-all.txt
python3 lasting.py closed > lasting-closed.txt; python3 lasting_map.py closed 300 > lasting-map-closed.txt
