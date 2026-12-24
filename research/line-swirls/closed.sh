#!/bin/bash
# The closed days, once, after the reader of FINAL-RULES.md has said OPEN.
#   bash closed.sh <tornadoes.pkl> <storm events folder> <work folder> <tracts.txt> lines|eye|rest
# lines: finds the lines and swirls and draws the blind pictures. Then two readers write A.csv and B.csv. rest: everything after.
set -e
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
if [ "$5" = rest ]; then
  python3 closed_eye.py read "$W"
  Y="$W/eye.csv"
  python3 signs.py wind "$W/sets" "$W/wind.json" "$Y"
  python3 rivals.py warnings "$W/sets" "$W/warn" "$Y"
  python3 follow.py "$W/sets" "$Y" "$W/follow"
  python3 signs.py table "$W/sets" "$W/wind.json" closed-spells.txt "$W/t.parquet" "$Y"
  python3 rivals.py table "$W/sets" "$W/warn" "$C" "$W/r.parquet" "$Y"
  python3 getting.py "$W/t.parquet" "$W/follow" "$W/sets" "$Y" "$W/t2.parquet" > closed-getting.txt
  python3 final.py "$W/t2.parquet" "$W/r.parquet" | tee closed-final.txt
  python3 main.py "$W/t.parquet" "$W/r.parquet" > closed-main.txt
fi
