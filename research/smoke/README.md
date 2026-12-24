# Do storms in wildfire smoke make more hail or lightning?

`KNOWN.md` what others found (excerpts only) · `PLAN.md` the rules · this page: how to run it, and the numbers.

## Run it
`pip install numpy pandas scipy scikit-learn eccodes h5py urllib3`, set `SMOKE_WORK` to a folder with about 15 GB, then in this folder:
`smokemaps.py` → `split.py` → `environment.py open 2` and `storms.py open 4` → `aod.py 0 918 4` → `madeup.py 1` → `power.py` → `real.py open`.
All downloads share four places, so there are never more than four at a time.

## Before any real result
**Made-up storms** (`madeup.txt`, 66 runs, smoky air got more energy on purpose, so the plain difference was 23-44% too big):
nothing planted, +0.6% found on average and 2 false alarms in 34 runs; 15 planted, 16.3 found on average, noticed in 32 of 32 (in log points).

**Real storms, made-up smoke** (`power.txt`: another year's smoke map laid over 72,970 storms in clean air). Smallest effect found 8 times in 10, all four ideas counted:

| | open days | closed days (twice the smoke) |
|---|---|---|
| 1 hail, same air | 11% | 7% |
| 2 flashes, same air | 22% | 15% |
| 3 hail, same air and storm | 4% | 3% |
| 4 flashes, same air and storm | 18% | 13% |

That's if the smoke map is right. If it's wrong by 100 km, about half of an effect is left; by 100 km and a factor of 2, about a third. So a small result can hide a bigger effect.

## A flaw in the data
HRRR's 2021 files give the smoke near the ground in another unit than later ones (numbers a billion times bigger). `environment.py` allows for it. The column, which the test uses, is not affected as far as we can see.
