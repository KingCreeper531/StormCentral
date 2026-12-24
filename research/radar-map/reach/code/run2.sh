#!/bin/bash
cd "$(dirname "$0")"; export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
for f in $(python3 -c "import json;print(*[f['id'] for f in json.load(open('../../stick-reach/frames.json'))['frames'] if f['set']!='practice'])"); do
  while [ ! -s ../../stick-reach/truth/$f.json.gz ]; do sleep 20; done
  nice -n 19 ../venv/bin/python extract.py ../../stick-reach $f; nice -n 19 ../venv/bin/python sat.py $f
done
