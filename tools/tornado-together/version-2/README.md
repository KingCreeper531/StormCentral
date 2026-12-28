# Version 2: both paths in one list, from the raw files

Marks where a tornado may come within half an hour. An experiment, never a warning; nothing here is in the app. Whether it is frozen stands in `frozen.json` ("state").

**Named on 2026-12-28, 11:14 UTC, by the parent session, before anybody had seen the third voice's count:** version 2 is the line of `../version2.py` without a third voice, SHA-256 191766f0bf05a1518c4fde07c0e49ab477a2bb67ef2cc6fd7684ccccb72ab6f8, and it goes into block 1 whatever that count says. If the voice wins its place, it becomes part of a version 3.

## Run it
```
python marks.py <days.txt> <out.csv> --model final --net <net> --work <folder> [--one <version 1's rows.csv>] [--open]
python freeze.py <net> check          "all the same", or which file isn't
python compare.py <rows.csv> <rows.csv>          two runs, row for row
```
- **`<net>`** holds what is too big for this branch, all of it on `tornado-tables`: `decode.cjs` and `more.onnx` (`storms/models/`, the second unpacked from `more.onnx.gz`), and in `<net>/early/` the 31 files of `version-2-models/models-4.tar.xz`. `files.json` has their SHA-256; `marks.py` checks them each time.
- **Packages:** `packages.txt` (Python 3.13.18, Node 22). Torch needs no graphics card.
- **`--one`** takes the rows that version 1's own program has made for these days, so it doesn't run twice. Both versions then stand on the same rows.
- **It goes on where it stopped** with the same command and the same work folder. A day's grids are thrown away as soon as its rows are made.
- **Days:** without `--open` only those of `open-days.txt`: open days since 2023, without the 307 days that wait for the count. `--open` is the keeper's.
- **Read a day not before 15 UTC of the next one:** it reaches to 12:45 UTC.
- Columns as version 1's: day, t, lat, lon, east, north, score, id. The id says which path a row is from ("one …", "two …"). No tornado, report or warning is read.

## The levels
`levels.json`: strong 0.279, weaker 0.214, found here and by the keeper apart from each other. Version 2 makes as many marks there as version 1 at its levels, to three decimals, on the 420 days that path 2 has read since 2023 (the keeper's rule, `../levels.py`). Only marks were counted, no tornado.

| | version 1 | version 2 | marks on 420 days | a day |
|---|---|---|---|---|
| strong | 0.25 | 0.279 | 1,714 and 1,714 | 4.1 |
| weaker | 0.189 | 0.214 | 2,372 and 2,375 | 5.6 |

232 of these days were picked because path 2 had read them, many of them stormy. Ordinary days have fewer marks.

## What is in it
| | |
|---|---|
| `path-1/` | version 1 as it is frozen, byte for byte, with its own `frozen.json`, which `freeze.py` checks too. Two files it runs on weren't in that list and are here: `tornado-look/run.py`, `tornado-look/v2/surroundings.json` |
| `path-2/` | the files of `tornado-early` (abb424070) that a reading needs, unchanged |
| `early.py` | path 2 day by day: grids, places (without any truth), the weather model's air, the kept models of the day's own fold |
| `joined.py`, `line.json` | the join and the frozen line (SHA-256 191766f0…). The same sums as `../join.py` and `../version2.py`; `test_joined.py` lays both beside each other: 505,960 rows of the 232 used days, no difference above 1e-16 |
| `levels.json` | the strong and the weaker level |
| `proof-days/` | the rows of six open days, version 1's three and path 2's three |

Path 2's rows are rounded as in the table that the line was learned with (places to 0.001 degrees). Without that, 22 of 29,355 rows got another chance, because a neighbour at the edge of the 10 km fell to the other side.

## When files are missing
It never stops for a day that looks odd: a frozen version speaks on every day as it is. It says what was missing, in `<out.csv>.lacks` and on the screen. Tried on four hours of a big day:

| what was missing | what it does | rows (431 with everything) |
|---|---|---|
| a third of the main radar grids, other grids in another third | leaves those times out and says how many | 133 |
| two runs of the weather model broken | the run before counts, after two tries; said if one was used for more than 3.6 hours | 392 |
| the weather model missing altogether | goes on without the air and says so; far fewer rows | 47 |

A host that can't be reached is tried again, four turns in all. A day that still fails is named, the others are finished, and no list is written; the same command then does only the missing day. What path 1 lacks (ProbSevere files, storm lists) the keeper's runner says from the work folder's `ps` and `lists`, as for version 1.

**What nobody would notice:** a change in how NOAA makes the rotation or the weather model's fields. `<work>/two/said/<day>.json` has the spread of one value of each (`lls_max3`, `e_stp_avg`) for every day, to look at when something seems wrong.

## Proof, 2026-12-28
Six open days of the 232 used ones, read from the raw files with these files and nothing else (2023-01-26, 2023-03-31, 2023-07-08, 2024-02-18, 2024-05-26, 2025-04-17), all of it in one clean run at the end. Nothing was counted.
- **Path 1:** version 1's own three days again, 11,924 rows, every number the same.
- **Path 2:** 8,043 rows, every one the same as in its table of version 4, from which the line was learned.
- **The list:** 29,355 rows, every number the same as from the code that was counted (`../join.py`, `../version2.py`) on path 2's table. The first of the six days has no row, in both.
- **Every file that a whole day's run opens** (`strace`, no compiled copies) lies in this folder or in `<net>`, and stands in `frozen.json`.

`proof-days/rows.csv.gz` has the rows, `python compare.py` lays another run beside them. Other processors can differ in the last digits: then the scores to about 0.00001, and a place right at 0.01 may be missing.

## What it needs
Measured on 4 cores with 15 GB:

| | time | memory | disk |
|---|---|---|---|
| path 2, four days at once | 360 to 435 seconds for the four together, 385 for a day alone | up to 10.8 GB for four at once, 2.7 GB for one | under 0.3 GB in the work folder at any time |
| path 1 | 12 minutes for the six days, two of them big | as version 1 | as version 1 |

So **170 days of path 2 take about 5 hours** (43 times four days), if NOAA's archive answers as fast as today. That is worked out, not tried. `--processes 3` or `2` needs less memory and longer; the rows don't depend on it. On a small server (2 cores, 3.7 GB) only `--processes 1` fits; not tried there. Torch and the other packages take 5.5 GB of disk.
