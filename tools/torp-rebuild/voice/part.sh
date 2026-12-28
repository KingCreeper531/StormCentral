#!/bin/bash
# One part of the reading for the third voice (voice.py holds the rule). Run it from a checkout of StormCentral, with a work folder outside of it:
#   bash part.sh test <work>      sets up, reads one volume, prints its chances: they must be equal on every machine
#   bash part.sh <1|2|3> <work>   the part itself, 4 to 5 hours on 4 cores; after a stop the same command goes on where it was
# Nothing here knows or shows an outcome.
set -e
what=$1; mkdir -p "$2"; W=$(cd "$2" && pwd); R=$(git rev-parse --show-toplevel); HERE=$(cd "$(dirname "$0")" && pwd)
cd "$R"
if [ ! -f "$W/ready" ]; then
  git fetch -q --depth 1 origin torp-rebuild-data && git show FETCH_HEAD:tested-forest.joblib > "$W/forest.joblib"
  git fetch -q origin torp-rebuild tornado-together
  git show 1dac79b8:tools/tornado-together/counted/places-for-a-third-voice.parquet > "$W/places.parquet"
  echo "ab67aa28834b873a9ff12867fec570394d2e68a053276f21369ae7953ac650cd  $W/forest.joblib
ae2392beb0de8a599c04f87ac94c991fbf0bf452a7760855e79485f79fe4e5b5  $W/places.parquet" | sha256sum -c --quiet
  mkdir -p "$W/code" && git archive 503735f8 tools/torp-rebuild tools/tornado-look/radars.json | tar -x -C "$W/code"
  uv venv -q --clear --python 3.13 "$W/venv" && uv pip install -q --python "$W/venv/bin/python" -r "$HERE/requirements.txt"
  touch "$W/ready"
fi
export PYTHONPATH="$W/code/tools/torp-rebuild"; P="$W/venv/bin/python"; cd "$PYTHONPATH"
if [ "$what" = test ]; then
  rm -rf "$W/test"; echo '{"key": "2025/04/24/KAMA/KAMA20250424_010639_V06", "t": 0, "points": []}' > "$W/test.jsonl"
  "$P" "$HERE/polite.py" run.py "$W/test.jsonl" "$W/test" 1 --every; "$P" "$HERE/voice.py" digits "$W/test" "$W/forest.joblib"; grep -m1 'model name' /proc/cpuinfo; exit
fi
"$P" "$HERE/voice.py" part "$W/places.parquet" "$HERE/parts.json" "$what" "$W/part.parquet"
[ -f "$W/jobs.jsonl" ] || { "$P" "$HERE/polite.py" "$HERE/voice.py" jobs "$W/part.parquet" "$W/jobs.tmp"; mv "$W/jobs.tmp" "$W/jobs.jsonl"; }
"$P" "$HERE/polite.py" run.py "$W/jobs.jsonl" "$W/run" 5 --every
"$P" "$HERE/voice.py" say "$W/part.parquet" "$W/run" "$W/forest.joblib" "$W/chances-$what.parquet"
sha256sum "$W/chances-$what.parquet"; echo "volumes that failed: $(cat "$W"/run/*.csv | awk -F, '$6!="" && $1!="key"' | wc -l)"
