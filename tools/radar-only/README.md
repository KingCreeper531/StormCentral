# The reader for RADAR-ONLY.md

From a day's raw radar and storm lists to one table of storms and scans, for the days of 2015 to 2022. The rule is `../tornado-proof/RADAR-ONLY.md`; nothing here reads what happened, except `stand_in.py`, and that only for `teach`.

| | |
|---|---|
| `which_days.py` | the lock: held days are refused, second ones too unless asked for, tornadoes for everything but `teach` |
| `files.py` | raw volumes of any year as one thing (whole .gz files until about 2016, bzip2 records since) |
| `get_lists.py`, `rows.py` | the radars' storm lists; every storm and even minute, with what was known then |
| `zero.py` | the melting level from the hourly model's temperatures, the same way for all years |
| `decode.ts` | the app's decoder with its newer unfolding (`unfoldSweep`, main 00ffd582), as NOAA's unfolded velocity is missing before March 31, 2020 |
| `read.py` | the reader itself; what it measures stands at its top |
| `stand_in.py` | a throwaway first step for the trial, so that about the right storms are looked at |

Folders `tornado-volume`, `tornado-scans`, `tornado-moves`, `tornado-ahead`, `tornado-warned`, `tornado-so-far` are copies of those branches, unchanged: their measuring code is used as it is.

Build the decoder on a checkout of main: `esbuild tools/radar-only/decode.ts --bundle --platform=node --format=cjs --alias:@=<main>/src --outfile=decode-one.cjs`

## The 40 trial days (2026-12-28), 4 cores, 4 processes
| | the 40 days | a day | 1,370 days (663 + 707), about |
|---|---|---|---|
| storm lists | 0.6 GB, 4.6 minutes | 15 MB, 7 s | 20 GB, 2.6 hours, one request at a time |
| reading | 49 minutes | 74 s (0 to 370) | **28 hours on one such machine, 14 on two** |
| loaded | 72 GB | 1.8 GB (0 to 11) | **2.5 TB** |
| of it numbers 26 and 27 (other radars) | 10 GB, 2.5 minutes | | 0.35 TB; 4 of 100 of the computing |
| kept | 0.25 GB | 6 MB | 8 GB |
| rows of storms and even minutes | 312,541 | 7,800 | |
| storms and scans read | 10,137 | 253 | |

- Some days ran beside other work and took a third longer than alone, so the hours are rather too high. A read above a lower border costs more: from a chance of 0.02 instead of 0.041 the storms' time above it is 2.2 times as long, by estimate about 45 hours in all.
- 323 of 6,448 volumes gave no rotation at first. Nearly all were radars with an extra low tilt or low scans before the second one; the reader now looks further. On the three worst days 94 became 5. The rest have no second tilt.
- The ten numbers against tornado-volume's own code on 12 storms: nearly all the same; a few changes over 10 minutes differ, because the older picture was cut out around the storm's place then.
- Read twice, with 4 and with 3 processes: the same checksum ("same if") on three days.
- The trial was read with the model's own melting level and before the further look; these days are read again with the rest.

## The first step and the reading border (2026-12-28, before any reading of `teach`)
`first.py` on the 663 days, lists alone, five folds with 3 days clear: 2.7 marks a day begin at 0.1639, so **the reading border is 0.0205**. All of it is in `first.json`, the models are on the branch `radar-only-data`. The level comes from numbers of marks alone; how good the first step is was not looked at.

**What `teach` costs at that border:** 2.15 GB a day by the archive's file lists (every seventh day, 95 of them; 0 to 15), so **1.4 TB**. About half a second of 4 cores for a storm in a scan, measured on two busy days of the trial: **about 21 hours on one machine, 11 on two.**

## Reading on another machine
```
pip install numpy==2.5.3 pandas==3.0.5 pyarrow==27.0.0 scipy==1.18.1 scikit-image==0.26.0 numba==0.68.1 pyproj==3.8.0 eccodes==2.51.0 eccodeslib==2.50.2.38 orjson==3.13.0 requests lightgbm==4.7.0
git worktree add data origin/radar-only-data
export OMP_NUM_THREADS=1 NUMBA_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
python -W ignore tools/radar-only/read.py data/packed data/first data/decode-one.cjs <out> <days.txt> 4 all
```
It goes on where it stopped. One `<day>.parquet` and `<day>-far.parquet` a day, each with a `.json` that says time, size, failures and "same if", the checksum of the content. `data/same.json` has three days to compare first.

## The list "without", the 30 numbers and the rehearsal (2026-12-29)
All 663 days of `teach` are read (1.5 TB, about 200 damaged files left out). Order: `second_rows.py`, `without.py`, `nets.py`, `ideas.py`, `with.py`.
- **"Without"** (`results/without.json`): 1,790 marks at 2.7 a day, 451 right on left-out folds. Level 0.19682, counting border 0.0492. The keeper's check: 0.7 of 100 marks begin under the reading border, 10 were allowed.
- **The 30 numbers** stand on 167,065 rows; 60,675 of them, on 425 days, lie above both borders and get them. Thinnest: `right_more` 31 of 100 rows, `tilt` 49, `right` and `along` 62, a found rotation 67; the others 81 and more.
- **The step learns "right" at today's place, not at place 31,** in the real run too. So weights and place stay apart.
- Where the quartiles of a number are the same (debris, peaks), it is divided by 1.
- **Rehearsal, 200 rounds each, before any real number met a tornado:**

| Dealt out | right marks more than "without": 5, 50 and 95 of 100 rounds | wins by the 95% range | by the 99.7% range | 18 and more |
|---|---|---|---|---|
| numbers, marks at today's place | -6, +1, +8 | 1 of 100 | 0 | 0 |
| numbers and place | -87, -72, -58 | 0 | 0 | 0 |

At most 5 of 100 were allowed. So useless numbers don't win here, and 18 more right marks don't come by luck. A wrong place costs a lot.

## The brake (2026-12-29 05:12 UTC, once): **PASSED, +82 right marks where 18 were asked**
`teach`, left-out folds, 2.7 marks a day, 1,790 marks each; `results/gain.txt`, both lists on radar-only-data in `brake/`.

| | without | with | difference | 99.5% | without the three biggest days |
|---|---|---|---|---|---|
| **right marks** | 451 (25.2 of 100) | **533 (29.8)** | **+82** | 30 to 143 | +67 |
| a tornado still to come | 245 | 294 | +49 | 20 to 84 | +41 |
| on the ground | 145 | 173 | +28 | -2 to 60 | +23 |
| tornadoes found, of 2,077 | 509 | 623 | +114 | 46 to 199 | +86 |

Beside it, deciding nothing: numbers alone +74, the place alone +8.

**It proves nothing yet, and it's too good here.**
- The place was picked on these very days. The networks A and W stopped learning at the pass that was best on the left-out fold, so they look a little too good on it.
- By weight it is mostly the two networks (W 0.46, A 0.36; the next ones 0.16 and less). This plain list has no network at all. Versions 1 and 2 have TorNet and know what follows from ProbSevere, and there A and W brought nothing that showed. **So this is no gain over version 1 or 2, and no promise for version 3.**
- Looked for a leak because it is so large, found none: same folds and same distance of days as the networks' own learning, checksums right, one day calculated again the same, useless numbers win nothing.

## Frozen (2026-12-29)
`frozen/`: the models, the three steps, network A's scale, the decoder, and `SHA256` over every file the lists run on (`frozen.py sums check`). `bash days.sh <days.txt> <folder>` goes from the raw files to the four lists, reads no outcome and starts again where it stopped.
- **On days outside `teach`** the first step, "without", A and W are the mean of their five models; the step was learned once on all of `teach`.
- **Beside the count, deciding nothing** (`frozen.py beside`, on `teach`, left-out folds): the package without A and W +42 right marks, A and W alone +77, all of it +82.
- **Tried** on 2021-06-22, 2021-12-29 and 2022-12-30 from the raw files: every number, chance and place as the brake was counted on (`frozen-try/` on radar-only-data). `OUTSIDE=1` tries the way of the old days on them.
- Whatever comes out begins with: "without" has no network. If only A and W carry it, it says that a network helps a list that has none, and nothing more.
