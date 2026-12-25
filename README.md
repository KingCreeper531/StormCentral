# What our rebuild of TORP's published recipe has read
Tables of rotating objects in the lowest scans of NOAA radars, made by `tools/torp-rebuild/run.py` on the branch `torp-rebuild`. Kept apart because of their size; never to be merged into main.

- `train-NN`, `test-NN`: the scans of 2011 to 2016 and of 2017 and 2018, a part for every 10,000 volumes. **Nobody has looked at a result of `test` yet.**
- `*.jsonl.gz`: the lists of scans. `rest`: 5,000 more of 2017 and 2018, not read yet.
- Back to a folder that `learn.py` reads: `python pack.py unpack <this folder> train <run folder>`
