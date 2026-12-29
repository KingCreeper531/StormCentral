#!/usr/bin/env bash
# Puts a work folder together for the February counts: setup.sh WORK. Then, in it: day1.sh, on the next day day2.sh.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"; w="$1"; mkdir -p "$w/static"
cp "$here/argentina/safe.py" "$w/"; cp -r "$here/second/s2" "$w/s2"; cp -r "$here/india/in" "$w/in"; cp -r "$here/argentina/ar" "$w/ar"; cp -r "$here/southern-africa/sa" "$w/sa"
curl -fsS -o "$w/static/ecmwf_aifs025_single.om" https://openmeteo.s3.amazonaws.com/data/ecmwf_aifs025_single/static/HSURF.om
python3 -m venv "$w/v" && "$w/v/bin/pip" -q install "numpy==2.*" scipy pandas pyarrow requests s3fs omfiles
cat > "$w/day1.sh" <<'D1'
set -e; cd "$(dirname "$0")"; export OPENBLAS_NUM_THREADS=1   # about 93,000 requests
MAX=60500 v/bin/python s2/fetch.py in 2026-11-15 2027-02-06
MAX=33500 v/bin/python s2/fetch.py sa 2026-11-15 2027-02-06
D1
cat > "$w/day2.sh" <<'D2'
set -e; cd "$(dirname "$0")"; export OPENBLAS_NUM_THREADS=1   # about 43,000 requests, and the counts
for d in in sa ar; do MAX=43500 v/bin/python s2/fetch.py $d 2026-11-15 2027-02-06; done
for d in in ar sa; do v/bin/python s2/reports.py $d 2026-11-13 2026 2027; v/bin/python s2/daily.py $d 2026-11-15 2027-02-06 2027-02-07 $d/final.npz; done
v/bin/python in/trial.py in/final.npz 2027-01-11 2027-02-07 | tee first-india.txt
v/bin/python ar/trial.py ar/final.npz 2027-01-11 2027-02-07 | tee first-argentina.txt
v/bin/python s2/test.py 2027-01-11 2027-02-07 final.npz | tee second.txt
D2
echo "ready: $w"
