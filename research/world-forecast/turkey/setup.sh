#!/usr/bin/env bash
# Puts a work folder together for Turkey's final word: setup.sh WORK. Then, in it: day1.sh, on the next day day2.sh.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; w="$1"; mkdir -p "$w/static"
cp "$here/safe.py" "$w/"; cp -r "$here/tr" "$w/tr"; cp "$here/../second/s2/reports.py" "$w/tr/"
curl -fsS -o "$w/static/ecmwf_aifs025_single.om" https://openmeteo.s3.amazonaws.com/data/ecmwf_aifs025_single/static/HSURF.om
python3 -m venv "$w/v" && "$w/v/bin/pip" -q install "numpy==2.*" scipy pandas pyarrow requests s3fs omfiles
cat > "$w/day1.sh" <<'D1'
set -e; cd "$(dirname "$0")"; export OPENBLAS_NUM_THREADS=1   # about 60,000 requests, over some two hours: in the background, and again if it is stopped (what is there stays)
MAX=60000 PAUSE=20 v/bin/python tr/fetch.py tr 2026-11-15 2027-02-06
D1
cat > "$w/day2.sh" <<'D2'
set -e; cd "$(dirname "$0")"; export OPENBLAS_NUM_THREADS=1   # about 50,000 requests, then the count
MAX=60000 PAUSE=20 v/bin/python tr/fetch.py tr 2026-11-15 2027-02-06
v/bin/python tr/reports.py tr 2026-11-13 2026 2027
v/bin/python tr/daily.py tr 2026-11-15 2027-02-06 2027-02-07 tr/final.npz
v/bin/python tr/test.py 2027-01-11 2027-02-07 final.npz | tee final.txt
D2
echo "ready: $w"
