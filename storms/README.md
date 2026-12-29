# Storms from the radars' lists, with every chance and the judge's verdict

Made by `tools/tornado-look/v2/export.py` on branch `tornado-ai-2`. One row is one storm at one time. Zstandard Parquet.

| file | days | rows | first step learned on | network | second step |
|---|---|---|---|---|---|
| `newer-days.parquet` | 420 of 2023 to 2025 | 414,218 | 2020 to 2022 | yes | yes, in five folds of these 420 days, one scale |
| `compare-days.parquet` | the 198 compare days (70 of 2021 and 2022, 128 of 2023 to 2025) | 143,739 | 2020 to 2022; for days of those years without their fold and 3 days on either side | yes | yes, in five folds of these 198 days |
| `older-days.parquet` | 663 of 2020 to 2022 | 466,137 | the other folds of 2020 to 2022, 3 days clear | no: the network may have learned from these days | no |

**The compare days are for counting only: not for learning and not for choosing.** No closed day is in here (`tools/tornado-ai/closed-days.txt`). The `.txt` beside each file lists all its days; a day without a row still counts, with its tornadoes and no storm of ours.

Folds are blocks of 14 days: `date.toordinal() // 14 % 5`. Anything learned on top of these chances should use the same folds, 3 days clear (`train.fold`, `train.apart`), or it may see a day through the second step.

Only rows with a first chance of 0.004 or more are here (1 row in 8 to 11); below that a storm gets no look and no mark. That leaves out about 1 in 10 of the right rows (compare days 510 of 5,342, newer 529 of 5,993, older 1,710 of 16,038). A tornado without any storm in these files is not in them at all, so count found tornadoes with the common judge, not from here.

| column | what it is |
|---|---|
| `day` | storm day, 12 to 12 UTC. Some rows lie shortly before or after; the judge leaves those out |
| `storm` | number of the storm, only within its day |
| `known` | UTC time from which all of the row could be known, 30 seconds of calculation included |
| `lat`, `lon` | the storm's place 30 seconds before `known`, already moved along since the scan |
| `east`, `north` | its motion in m/s |
| `km_radar` | km to the radar whose storm list it comes from |
| `first` | first step's chance, 0 to 1 |
| `probtor10` | highest ProbTor within 10 km, 0 to 100; 0 if there is none |
| `net` | the network's value (TorNet, MIT license; a logit, higher is more certain) at the storm's place in its latest look, at most 12 minutes old at the scan's start |
| `net_max30`, `net_mean30` | highest and mean value of the looks of the last half hour |
| `net_age`, `net_km` | minutes since that scan began; km to the radar that was looked at, which may be another one than in `km_radar` |
| `second` | second step's chance ("net-line": first chance, ProbTor and network), 0 to 1 |
| `right` | a mark begun then is right by the common judge: a tornado within 10 km of the moved place, 5 minutes before to 30 minutes after |
| `minutes` | minutes from `known` to that tornado's start, the first if there are several; below 0 if it had begun. Only where `right` |
| `before_warning` | `right`, and no NWS tornado warning then at the storm's place or where its tornado touched down |
| `warned_here` | an NWS tornado warning was in effect at the storm's place |

Empty means unknown (no look yet, or too old). `right`, `minutes`, `before_warning` and `warned_here` are only known later or are for counting: **never an input**.

Checked: put before the common judge at the list's own place, the 140 days gave the counts of the log at the time (at 2.7 marks a day 158 right, 13 of them early); so did the compare days (141 right, 22 early) before the three days under "Late files" were made again.

## The 140 newer days whole, for the session on far storms

`whole/2023.parquet`, `2024`, `2025`: every row of those days (1.3 million), not only the surer ones. Names as in our tables: `_track` storm (within its day), `_t` time of the ProbSevere file the row was made at (seconds since 1970), `_up` when that file was there; add 30 seconds for `known`. `_lat`, `_lon`, `_east`, `_north`, `_ptor10`, `c_range` as `lat`, `lon`, `east`, `north`, `probtor10`, `km_radar` above. `_y` is the right mark, counted a little differently than by the common judge (never an input). `long` is the length of the nearest ProbSevere outline in km. `first` and `second` as above; `second` is 0 where `first` is below 0.004. `n_…` is the network (`n_here`, `n_max30`, `n_mean30`, `n_age`, `n_km` as above; `n_wide` highest within 15 km; `n_chip` the whole picture's value; `n_count` looks in half an hour). `t_…` is the rotation measured in the same scans: `t_vrot` in m/s at the lowest tilt and `t_vrot2` at the second, `t_shear` and `t_shear2`, `t_jump` and `t_jump2`, `t_cc` the lowest correlation coefficient where the shear is highest, `t_max30` and `t_mean30` of `t_vrot`.

`missed_rows.json`: the 768 tornadoes of the 140 days, one entry each. `f` found at 2.7 marks a day, by the second step with trees ("net", 171 found), not by the kept "net-line" (165); `near` km from the touchdown to the nearest radar of the network; `storm` a storm of our tables could have been marked rightly in the 30 minutes before; `far` km to our nearest storm in those minutes (999: none); `look` the network had looked at it; `b` its highest rotation in m/s, weaker of the two lowest tilts (-1: unknown); `n` the network's highest value (-99: unknown); `g` the group (`ROUNDS.md`, "The tornadoes we miss"). Made by `missed.py`. Only to explain, never to learn from.

## The kept version's rows, for the keeper

`kept-newer-days.parquet`: "net-line" on the 140 days as the common judge reads it: day, t (seconds since 1970, calculation included), lat, lon, east, north, score, id; about 50 storms a day.

## Late files

ProbSevere files that came more than 30 minutes late aren't used by us at all. That changed three of the compare days (2023-05-24, 2025-06-26, 2025-10-19) after the counts of the log were made; the tables here are the new ones. The other files here have no such day.

## The 420 newer days

One file since the evening of 2026-12-24; it takes the place of the earlier file of 140 days and of `shared-days.parquet`. `chosen-140.txt` lists the 140 days that ideas were chosen by; the other 280 only counted. `shared-days.txt` still lists 30 of the days that path 2 has read as well; with the 12 among the 140 that makes 42.

Six columns more than in the other files: `net_place`, `net_place_max30` the network's value read where the tornado usually is (`at_tornado`), latest and highest of half an hour; `vrot`, `vrot_place` the rotation in m/s, weaker of the two lowest tilts, at the list's place and there; `first6`, `second6` the chances of idea 6 ("2net-turn"), both learned towards "right" at that place. `second` is still the kept version ("net-line").

## The places are the storm list's own

`lat` and `lon` everywhere in this folder are the middle of the storm's rain, as the list gives it, and `right`, `minutes` and `before_warning` are judged there. The common judge (version 4) puts listed storms 5 km behind and 3.7 km right of that: `at_tornado` in `tools/tornado-proof/judge.py`. Move the marks with it once, and ProbTor the same way, before comparing.

## net-line's learned files (`models/`) and the columns to rebuild it

`newer-days-extra.parquet`: same rows in the same order as `newer-days.parquet` (day, storm, known) with `n_wide`, `n_chip`, `n_count`. With them net-line can be calculated and learned again exactly from published columns (checked: largest difference to `second` 0.0005, from rounding).

- `models/first-final.txt`: first step (LightGBM text; the column names in order are in it, `feature_name()`), learned on 733 days of 2020 to 2022. This is the one behind `first`, and the one for a new day. `first-exam.txt` lacks two days near an exam day.
- `models/second-fold0.json` to `4`: the second step as counted, one for each fold of the 420 days (`date.toordinal() // 14 % 5`, 3 days clear). `second-final.json`: all 420 days, the one for a new day. `second-exam.json`: only for the exam, on the scores of `first-exam.txt`.
- **How it is calculated,** in the order of `names`: `first` is the log odds of the first chance (held between 0.00001 and 0.99999), `ptor10` ProbTor within 10 km (missing: 0), then `n_here` (`net`), `n_wide`, `n_chip`, `n_max30` (`net_max30`), `n_mean30` (`net_mean30`). Each value x becomes sign(x) * log(1 + |x|); a missing one (no look yet) becomes `mid`; then (x - `mean`) / `sd`, held between -5 and 5; times `weights`, plus `constant`; logistic function. Storms with a first chance below 0.004 get 0. `line()` in `tools/tornado-ai/net-line/marks.py` does it.
- **How it was learned** (`train.Line` in `tornado-look/v2/train.py`): `mid` is the median of the squeezed values, `mean` and `sd` after filling them in; scikit-learn's `LogisticRegression(C=1.0, max_iter=150)`; at most 700,000 rows, drawn with seed 0 (never reached here); only rows with a first chance of 0.004 or more.
- `models/more.onnx.gz`: the TorNet network (MIT Lincoln Laboratory's baseline, MIT license, its text in `models/TORNET-LICENSE`; source in `tools/tornado-look/network.py`) with its map and inner layer as outputs. `decode.cjs`: the app's radar decoder as one file. `files.json`: SHA-256 of both, unpacked.
- `models/three-days-final.csv.gz`: rows of `marks.py --model final` for 2023-03-31 (the biggest of the 140 days), 2023-07-08 (a middle one) and 2023-01-26 (quiet, no row). Its places are already moved by `at_tornado`. Because it picks its scans with the newer tables, its scores differ a little from `second`.

## `reserve-140.parquet`: for the keeper only

**For the keeper only; the reserve for the joined version, not for learning, choosing or counting.** The 140 open days of 2023 to 2025 within two days of an exam day (`reserve-140.txt`), scored by the fold models of the 420 newer days, which learned nothing from them. Columns as above, places at the list's own place, no outcomes.

Rows with a first chance of 0.004 or more in either version (`second` or `second6`, 0 where that version has none).

## The models of idea 6 (`models/both-places-…`)

`both-places-first-final.txt` and `both-places-second-fold0.txt` to `4`: LightGBM text files that give `first6` and `second6` of `newer-days.parquet` (checked: the same to 0.00000003). The second step's inputs in order are `stack.USE["2net-turn"]` in `tools/tornado-look/v2/stack.py` with `NETS2` set. Everything to run it: `tools/tornado-ai/both-places/` on branch `tornado-ai-2`.

## `newer-days-both.parquet`: every row that either version scores

The 420 newer days with all rows whose first chance is 0.004 or more in "net-line" (`first`) or in idea 6 (`first6`); `newer-days.parquet` only has the first kind. `second` and `second6` are the second steps' chances from the usual folds (0 where that version has none). `right`: at the list's own place, as in the other files; `right_there`: a mark begun then where the storm's tornado usually is (`at_tornado`) would be right. Both are never an input. `lat`, `lon` are the list's own place. For counting idea 6 take this file.

## `late-lists/` and `torp/`: rows for the keeper's counts

Idea 6's rows with a first chance of 0.004 or more: day, storm (numbered anew in each file), known, lat, lon (the list's own place), east, north, probtor10, chance. No outcomes. They hold the reserve days too: **for the keeper's counts only, not for learning or choosing.**

`late-lists/`, 560 open days, second step from the five folds as always:
- `as-counted.parquet`: every storm list counts 7.5 minutes after its listed minute
- `real.parquet`: from the upload time of the same scan's storm table (NCR, Level III archive)
- `real-plus-1-minute.parquet`, `real-plus-3-minutes.parquet`: so much later than that
- `live-rounds.parquet`: as a live loop has them: from the next round after the upload (5 seconds at the earliest), one round every 120 seconds, its phase drawn once a day
- `upload-times.parquet`: those times: radar, t (listed minute, seconds since 1970), delay in seconds; 695,758 scans, 318 without a file (they got another scan's delay, drawn with a fixed seed)

How: only the moment from which a list is known changes. An older list that comes after a newer one holds that one up. Storms are linked as before, the scans the network looked at are the stored ones. At 7.5 minutes the same code gives all 560 tables exactly.

`torp/`, the 420 days of `tools/tornado-proof/torp-days/count.txt`:
- `version-1.parquet`: idea 6 as frozen (lists after 7.5 minutes, scored in the usual folds): its level 0.25 gives 382 right of 1,230 marks
- `net-line.parquet`: the version before, in the same form (rows from ITS first chance of 0.004 on)
- `real-delays.parquet`: the part of `late-lists/real.parquet` on these days
- `from-140.parquet`: the second step learned only on the 140 choosing days (`chosen-140.txt`), for each day by the fold model that has nothing within 3 days of it; same inputs and settings, first step and network unchanged
