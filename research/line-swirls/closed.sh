#!/bin/bash
# The closed days, once, after the reader of FINAL-RULES.md has said OPEN.
#   bash closed.sh <tornadoes.pkl> <storm events folder> <work folder> <tracts.txt> lines|signs|verdict
# tornadoes.pkl: truth.tornadoes() of 2013 to 2025.
# lines: finds the lines and swirls and draws the blind pictures. Then two blind readers write eye/A.csv and eye/B.csv.
# signs: the tables, the check for real swirls, and pictures of every real swirl, mixed; prints no result. Then two blind readers write look/A.csv and look/B.csv, before any result.
# verdict: final.py and everything shown beside it.
set -eo pipefail
cd "$(dirname "$0")"
[ "$OPEN_CLOSED_DAYS" = yes ] || { echo "The closed days stay closed."; exit 1; }
T=$1 E=$2 W=$3 C=$4
if [ "$5" = lines ]; then
  mkdir -p "$W"
  python3 lines.py "$T" "$E" "$W/lines" 0 100000 closed
  python3 sets.py make "$T" "$W/lines" "$W/sets"
  python3 closed_eye.py draw "$W"
  python3 sheets.py "$W/eye/in" "$W/eye/sheets"
fi
if [ "$5" = signs ]; then
  python3 closed_eye.py read "$W"
  cat closed-early-spells.txt closed-spells.txt > "$W/spells.txt"
  Y="$W/eye.csv"
  python3 signs.py wind "$W/sets" "$W/wind.json" "$Y"
  python3 rivals.py warnings "$W/sets" "$W/warn" "$Y"
  python3 follow.py "$W/sets" "$Y" "$W/follow"
  python3 real.py measure "$W/sets" "$Y" "$W/real"
  python3 signs.py table "$W/sets" "$W/wind.json" "$W/spells.txt" "$W/t.parquet" "$Y"
  python3 rivals.py table "$W/sets" "$W/warn" "$C" "$W/r.parquet" "$Y"
  python3 getting.py "$W/t.parquet" "$W/follow" "$W/sets" "$Y" "$W/t2.parquet" table
  python3 real.py keep "$W/t2.parquet" "$W/real" "$W/t2r.parquet" "$W/only.csv"
  python3 real_pics.py "$W/sets" "$Y" "$W/real" "$W/look/in" "$W/look/key.json" all 31 "" "$W/only.csv"
fi
if [ "$5" = verdict ]; then
  [ -f "$W/look/A.csv" ] && [ -f "$W/look/B.csv" ] || { echo "The pictures are not read yet."; exit 1; }
  python3 closed_eye.py look "$W"
  python3 final.py "$W/t2r.parquet" "$W/r.parquet" "$W/read.csv" | tee closed-final.txt
  python3 getting.py "$W/t.parquet" "$W/follow" "$W/sets" "$W/eye.csv" > closed-getting.txt
  python3 main.py "$W/t2r.parquet" "$W/r.parquet" > closed-main.txt
fi
