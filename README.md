# What our rebuild of TORP's published recipe has read
Tables of rotating objects in the lowest scans of NOAA radars, made by `tools/torp-rebuild/run.py` on the branch `torp-rebuild`. Kept apart because of their size; never to be merged into main.

- `train-NN`, `test-NN`: the scans of 2011 to 2016 and of 2017 and 2018, a part for every 10,000 volumes. `test` was counted once, on 2026-12-25 (RESULT.md on `torp-rebuild`).
- `*.jsonl.gz`: the lists of scans. `rest`: 5,000 more of 2017 and 2018, by lot from the scans that the mix leaves out.
- Back to a folder that `learn.py` reads: `python pack.py unpack <this folder> train <run folder>`
- `tested-forest.joblib`: the forest of the one test (all points, mask 0; learned on 2011 to 2016). SHA-256 ab67aa28834b873a9ff12867fec570394d2e68a053276f21369ae7953ac650cd, code: commit 503735f8 of `torp-rebuild`, scikit-learn 1.10.0. Our rebuild of TORP's published recipe, not NOAA's TORP; it doesn't reach the paper.
- `third-voice.parquet`: the chance of the tested forest at the 259,455 places of `places-for-a-third-voice.parquet` (tornado-together 1dac79b8, SHA-256 ae2392be…), for the join of the two tornado paths. `row`, `chance` (0: a scan but no object within 10 km; empty: no scan, the reason in `why`), and beside them what the strongest and the nearest object were. SHA-256 822a780f22391bc848ff345a07763dc0d6f6eb5b26b1bc3c079c1cb6eb1a1e95. No outcomes in it. Rule and code: `voice/` on `torp-rebuild`.
