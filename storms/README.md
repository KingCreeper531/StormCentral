# Storms from the radars' lists, with every chance and the judge's verdict

Made by `tools/tornado-look/v2/export.py` on branch `tornado-ai-2`. One row is one storm at one time. Zstandard Parquet.

| file | days | rows | first step learned on | network | second step |
|---|---|---|---|---|---|
| `newer-days.parquet` | 140 of 2023 to 2025 | 168,919 | 2020 to 2022 | yes | yes, in five folds of these 140 days |
| `compare-days.parquet` | the 198 compare days (70 of 2021 and 2022, 128 of 2023 to 2025) | 143,739 | 2020 to 2022; for days of those years without their fold and 3 days on either side | yes | yes, in five folds of these 198 days |
| `shared-days.parquet` | 30 more of 2023 to 2025 that path 2 has read as well | 66,980 | 2020 to 2022 | yes | yes, in five folds of these 30 and the 140 newer days together |
| `older-days.parquet` | 663 of 2020 to 2022 | 466,137 | the other folds of 2020 to 2022, 3 days clear | no: the network may have learned from these days | no |

About 280 more days of 2023 to 2025 follow when the network has looked at them. **The compare days are for counting only: not for learning and not for choosing.** No closed day is in here (`tools/tornado-ai/closed-days.txt`). The `.txt` beside each file lists all its days; a day without a row still counts, with its tornadoes and no storm of ours.

Folds are blocks of 14 days: `date.toordinal() // 14 % 5`. Anything learned on top of these chances should use the same folds, 3 days clear (`train.fold`, `train.apart`), or it may see a day through the second step.

Only rows with a first chance of 0.004 or more are here (1 row in 8 to 11); below that a storm gets no look and no mark. That leaves out about 1 in 10 of the right rows (compare days 510 of 5,342, newer 529 of 5,993, older 1,710 of 16,038). A tornado without any storm in these files is not in them at all, so count found tornadoes with the common judge, not from here.

| column | what it is |
|---|---|
| `day` | storm day, 12 to 12 UTC. Some rows lie shortly before or after; the judge leaves those out |
| `storm` | number of the storm, only within its day |
| `known` | UTC time from which all of the row could be known, 40 seconds of calculation included |
| `lat`, `lon` | the storm's place 40 seconds before `known`, already moved along since the scan |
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

Checked: put before the common judge again, the newer days give the counts of the log (at 2.7 marks a day 158 right, 13 of them early); so did the compare days (141 right, 22 early) before the three days under "Late files" were made again.

## The 140 newer days whole, for the session on far storms

`whole/2023.parquet`, `2024`, `2025`: every row of those days (1.3 million), not only the surer ones. Names as in our tables: `_track` storm (within its day), `_t` time of the ProbSevere file the row was made at (seconds since 1970), `_up` when that file was there; add 40 seconds for `known`. `_lat`, `_lon`, `_east`, `_north`, `_ptor10`, `c_range` as `lat`, `lon`, `east`, `north`, `probtor10`, `km_radar` above. `_y` is the right mark, counted a little differently than by the common judge (never an input). `long` is the length of the nearest ProbSevere outline in km. `first` and `second` as above; `second` is 0 where `first` is below 0.004. `n_…` is the network (`n_here`, `n_max30`, `n_mean30`, `n_age`, `n_km` as above; `n_wide` highest within 15 km; `n_chip` the whole picture's value; `n_count` looks in half an hour). `t_…` is the rotation measured in the same scans: `t_vrot` in m/s at the lowest tilt and `t_vrot2` at the second, `t_shear` and `t_shear2`, `t_jump` and `t_jump2`, `t_cc` the lowest correlation coefficient where the shear is highest, `t_max30` and `t_mean30` of `t_vrot`.

`missed_rows.json`: the 768 tornadoes of the 140 days, one entry each. `f` found at 2.7 marks a day, by the second step with trees ("net", 171 found), not by the kept "net-line" (165); `near` km from the touchdown to the nearest radar of the network; `storm` a storm of our tables could have been marked rightly in the 30 minutes before; `far` km to our nearest storm in those minutes (999: none); `look` the network had looked at it; `b` its highest rotation in m/s, weaker of the two lowest tilts (-1: unknown); `n` the network's highest value (-99: unknown); `g` the group (`ROUNDS.md`, "The tornadoes we miss"). Made by `missed.py`. Only to explain, never to learn from.

## The kept version's rows, for the keeper

`kept-newer-days.parquet`: "net-line" on the 140 days as the common judge reads it: day, t (seconds since 1970, calculation included), lat, lon, east, north, score, id; about 50 storms a day.

## Late files

ProbSevere files that came more than 30 minutes late aren't used by us at all. That changed three of the compare days (2023-05-24, 2025-06-26, 2025-10-19) after the counts of the log were made; the tables here are the new ones. The other files here have no such day.

## The shared days

`shared-days.parquet`: 30 of path 2's 48 other open days of 2023 to 2025, columns as in `newer-days.parquet`. The other 18 lie within two days of an exam day and are left out. With the 12 days in `newer-days` that path 2 has read too, that makes 42 shared days. The second step was learned anew for this file, so its chances aren't exactly on the scale of those in `newer-days`.

**These 30 days are also among the days of the named test of `tornado-ai-2` (net-line against ptor-line).** It was fixed beforehand and doesn't change with what is done here.

## The places are the storm list's own

`lat` and `lon` everywhere in this folder are the middle of the storm's rain, as the list gives it, and `right`, `minutes` and `before_warning` are judged there. The common judge (version 4) puts listed storms 5 km behind and 3.7 km right of that: `at_tornado` in `tools/tornado-proof/judge.py`. Move the marks with it once, and ProbTor the same way, before comparing.
