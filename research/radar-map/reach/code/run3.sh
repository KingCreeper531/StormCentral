#!/bin/bash
# the other end of the list, so two jobs meet in the middle
for f in $(python3 -c "
import json; print(' '.join(x['id'] for x in json.load(open('../../stick-reach/frames.json'))['frames'] if x['set']=='check'))" | tr ' ' '\n' | tac); do
  [ -f ../data/x/$f.npz ] && continue
  nice -n 19 ../venv/bin/python extract.py ../../stick-reach $f
done
