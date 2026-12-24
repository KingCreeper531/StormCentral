# Do storms in wildfire smoke make more hail or lightning?

`KNOWN.md` what others found (excerpts only) · `PLAN.md` the rules · this page: how to run it, and the numbers.

## Run it
`pip install numpy pandas scipy scikit-learn eccodes h5py urllib3`, set `SMOKE_WORK` to a folder with about 15 GB, then in this folder:
`smokemaps.py` → `radars.py` and `split.py` → `environment.py open 2` and `storms.py open 4` → `aod.py 0 918 4` → `madeup.py 1` → `power.py` → `real.py open`. Closed days: only with `OPENED.md`; `storms.py closed 4`, `storms.py closed 4 again`, `environment.py closed 4`, `real.py closed`.
All downloads share four places, so there are never more than four at a time.

## Before any real result
**Made-up storms** (`madeup.txt`, 66 runs, smoky air got more energy on purpose, so the plain difference was 0.15 to 0.38 with nothing planted):
nothing planted, +0.6% found on average and 2 false alarms in 34 runs; 15 planted, 16.3 found on average, noticed in 32 of 32 (in log points).

**Real storms, made-up smoke** (`power.txt`: another year's smoke map laid over 72,970 storms in clean air). Smallest effect found 8 times in 10, all four ideas counted:

| | open days | closed days (twice the smoke) |
|---|---|---|
| 1 hail, same air | 11% | 7% |
| 2 flashes, same air | 22% | 15% |
| 3 hail, same air and storm | 4% | 3% |
| 4 flashes, same air and storm | 18% | 13% |

That counts only the corrected range. With every condition for a "yes" counted, a fresh reader's rough simulation gives only about half the time at these sizes on the closed days; 8 in 10 needs roughly 13%, 26%, 3% and 19%. And "no difference that matters" can practically not come out for 1, 2 and 4.

That's also if the smoke map is right. If it's wrong by 100 km, about half of an effect is left; by 100 km and a factor of 2, about a third. So a small result can hide a bigger effect.

## A flaw in the data
HRRR's 2021 files give the smoke near the ground in another unit than later ones (numbers a billion times bigger). `environment.py` allows for it. The column, which the test uses, is not affected as far as we can see.

## The open days (`open.txt`): nothing clear
88,437 storms on 299 days; 3,510 in smoke, 1,400 of them with enough clean storms near by on the same day (95 days, 28 units).

| in smoke against clean | difference (95% range) | tomorrow's smoke (fake) | other years' smoke (fake) |
|---|---|---|---|
| 1 hail, same air | +3.9% (-2% to +11%) | +3.5% (-6% to +15%) | -1.5% (-4% to +1%) |
| 2 flashes, same air | +3.8% (-9% to +17%) | +4.8% (-11% to +24%) | -3.2% (-8% to +1%) |
| 3 hail, same air and storm | -1.0% (-3% to +1%) | -0.5% (-4% to +3%) | +0.2% (-1% to +1%) |
| 4 flashes, same air and storm | +2.2% (-7% to +13%) | +4.6% (-6% to +18%) | -2.3% (-6% to +1%) |

Thick smoke (60 mg/m2 and up) looked like something: +16% hail, +30% flashes. But where thick smoke only arrives *tomorrow*, storms had +27% and +37% today. It's the weather that comes with smoke.

Without the 2021 spell, with radar distance and each radar's habit taken out, and without any one radar, all four stay unclear (hail +0.8% to +5.4%, flashes +1.6% to +8.3%, at the same storm -1.6% to -0.7% and +0.2% to +7.4%). The 2026 spell has no open days.

## Can the smoke map be trusted? (`mapcheck.txt`, `check_open.txt`)
On 247 days with enough of both, places HRRR calls smoky were hazier for the satellite than clean ones on 99%. At the storms in smoke the haze was over 0.4 for 78%, under 0.25 for 5%.
But "clean" only means no *smoke*: 37% of clean storms also had haze over 0.4, probably ordinary summer haze or thin cloud taken for haze. So this compares smoke with ordinary air, not with particle-free air; the difference in haze at the storms used is 0.19.
