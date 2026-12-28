#!/bin/bash
# Reads days nothing was learned from and scores them with version 4's models, without the truth:
#   bash read_new.sh <scratch folder> <list of days> <name of the work folder> "<who released the days, when, where it is written>"
# Without the fourth argument it only checks and says what it would do. Started again, it goes on where it stopped.
set -u
S=$1 LIST=$2 W=$1/$3 WORD=${4:-}
cd "$(dirname "$0")" || exit 1
python3 - "$LIST" <<'P' || exit 1
import json, sys
r = lambda f: open(f).read().split()
days, off = r(sys.argv[1]), json.load(open("../tornado-proof/off-limits.json"))
spans = [s for v in off.values() if isinstance(v, list) for s in v]
bad = [d for d in days if d >= "2026" or any(a <= d <= b for a, b in spans) or d in set(r("closed-days.txt")) | set(r("../tornado-proof/compare-days.txt")) or d not in set(r("../tornado-proof/free-days.txt")) or d not in set(r("to-read/version-2.txt"))]
if bad or len(days) != len(set(days)):
    sys.exit(f"not allowed or twice: {bad}")
print(len(days), "days, all allowed, in the drawn order" if days == [d for d in r("to-read/version-2.txt") if d in set(days)] else "days, NOT in the drawn order")
P
(cd "$S/models4" && sha256sum -c --quiet "$OLDPWD/results/models-4.sha256") || { echo "the models aren't version 4's"; exit 1; }
echo "models fit; free: $(df -h --output=avail "$S" | tail -1), memory $(free -g | awk 'NR==2{print $7}') GB"
[ -n "$WORD" ] || { echo "Nothing read: these days need a written release (fourth argument)."; exit 0; }
mkdir -p "$W/fields" "$W/tables" "$W/env"
echo "$(date -u +'%Y-%m-%d %H:%M') UTC released: $WORD" | tee -a "$W/released.txt"
export MALLOC_ARENA_MAX=1 MALLOC_MMAP_MAX_=0 MALLOC_TRIM_THRESHOLD_=8000000000 MALLOC_TOP_PAD_=268435456
tables() {
  PROCESSES=1 python3 -W ignore places.py "$W/fields" "$W/tables" "" "$LIST"
  python3 -W ignore surroundings.py "$W/tables" "$W/env" "$LIST" 2
}
(for i in $(seq 200); do python3 -W ignore fields.py "$W/fields" "$LIST" "${PROCESSES:-4}" && break; echo again; rm -f "$W"/fields/*.part; sleep 5; done) &
READER=$!
while kill -0 $READER 2>/dev/null; do sleep 180; tables; done
tables
for d in $(cat "$LIST"); do for k in fields tables env; do [ -s "$W/$k/$d.parquet" ] || { echo "missing: $k $d"; exit 1; }; done; done
unset MALLOC_ARENA_MAX MALLOC_MMAP_MAX_ MALLOC_TRIM_THRESHOLD_ MALLOC_TOP_PAD_
"$S/net/bin/python" -W ignore score.py "$S/models4" "$W/fields" "$W/tables" "$LIST" "$W/chances" && date -u && echo "all scored"
