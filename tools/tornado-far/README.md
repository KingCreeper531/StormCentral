# Tornado far

An experiment: does a second radar, an airport radar or a younger low scan help the tornado marks? **Not at the number that decides** (`ROUNDS.md`). It isn't a warning and never feeds the app's alerts.

`low-scans.parquet`: 113,525 rows on 114 of path 1's 140 newer days (the others have no storm with a look). No compare day, no closed day. Path 1's storms, whenever a low scan was there.

| Column | What it is |
|---|---|
| `day`, `id` | the day, 12 to 12 UTC; path 1's storm number within it |
| `t` | when it could be known, seconds since 1970: every file's upload, and 40 seconds to calculate |
| `lat`, `lon`, `east`, `north` | the storm's place 40 seconds before `t` as path 1 lists it (not moved to where the tornado usually is), and its motion in m/s |
| `f_…`, `s_…`, `t_…`, `a_…` | the newest low scan of the nearest, second and third weather radar within 160 km, and of the nearest airport radar within 90 km; empty without one |
| `…_vrot`, `…_shear`, `…_jump` | rotation speed (m/s), turning (1/s ×1000), largest jump between beams (m/s) where it turns most within 7 km of the place |
| `…_antivrot`, `…_folded` | the same speed for the wrong direction (a check for noise); share of range-folded gates |
| `…_age`, `…_km` | minutes from the scan's start to `t`; km from that radar |
| `…_max30`, `…_mean30` | highest and mean rotation speed of the last half hour |
| `m_vrot`, `h_vrot`, `m_max30`, `h_max30` | mean and highest over all radars that see the storm |
| `chance` | path 1's second chance with all this, held out by fold. For comparison only |
| `fold` | path 1's fold |

A value holds within 7 km of the place, and for at most 12 minutes from the scan's start. Never use whether a scan is there, or how many: people switch the extra ones on.

Scripts, in order: `count.py`, `count_show.py`, `missed.py` (counting); `low.py`, `join.py` (reading); `gate.py`, `together.py`, `break.py` (60 days); `second.py`, `extra.py`, `small.py` (the network, dropped); `final.py` (the one test); `offset.py`, `picture.py`, `export.py`, `test_sweep.py`.

## Doing it again
`results/` holds the full printouts of the gate, of the attempts to break it and of the one test. A work folder needs:
- `events/<year>.csv.gz`: NOAA's Storm Events details, 2020 to 2025
- `warn/*.zip`: tornado warnings, as `../tornado-proof/prepare.py` fetches them (only for counting)
- `t/storms_newer-days.parquet` and `.txt`, `t/storms_older-days.parquet` and `.txt`: from `storms/` on branch `tornado-tables`

```
python low.py <work> <days.txt> <looks>            one file a day; 0.2 s a scan on 4 cores
python join.py <work> <days.txt> <looks> <joined.parquet>
python together.py <work> <days.txt> <joined.parquet>
```
To read the rotation at another place, change `la` and `lo` in `low.py`'s `day` (and `NEAR` in `sweep.py` for the circle). `final.py` counts at the judge's moved places. Packages: numpy, pandas, pyarrow, scikit-learn, shapely, pyshp, orjson, requests; matplotlib for the pictures; onnxruntime and the decoder only for the two dropped network ideas.
