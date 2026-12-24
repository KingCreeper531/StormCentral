# What has already happened

An experiment for the tornado AI: does it help to know what this storm and its neighbours have already done (reports, debris on radar, the storm's own past)? **No** (`ROUNDS.md`). It isn't a warning and never feeds the app's alerts.

`past-newer-days.parquet`: the 11 numbers for every row of `storms/newer-days.parquet` (branch `tornado-tables`), joined by `day`, `storm`, `known`. Columns `a…` come from reports by people and may be in no candidate. `c2` to `c5` come from the first step's chance.

```
python reports.py <folder> <days.txt>                                   Local Storm Reports with the time they were first sent
python debris.py <newer-days.parquet> <days.txt> <folder>               debris in every lowest scan of the nearest radar
python past.py <newer-days.parquet> <days.txt> <reports> <debris> <out>
python gate.py <newer-days.parquet> <chosen-140.txt> <past.parquet> <judge's work folder>
python chance.py <newer-days.parquet> <days.txt> <past.parquet> <out> debris=b1_now
python test_past.py
```
The count: `gain.py --listed` on branch `tornado-look-test`. Packages: numpy, pandas, pyarrow, scikit-learn, shapely, pyshp, orjson, requests.
