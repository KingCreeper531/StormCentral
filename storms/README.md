# Storms from the radars' lists, with every chance and the judge's verdict

Made by `tools/tornado-look/v2/export.py` on branch `tornado-ai-2`. One row is one storm at one time. Zstandard Parquet.

| file | days | rows | first step learned on | network | second step |
|---|---|---|---|---|---|
| `newer-days.parquet` | 140 of 2023 to 2025 | 168,919 | 2020 to 2022 | yes | yes, in five folds of these 140 days |
| `compare-days.parquet` | the 198 compare days (70 of 2021 and 2022, 128 of 2023 to 2025) | 143,739 | 2020 to 2022; for days of those years without their fold and 3 days on either side | yes | yes, in five folds of these 198 days |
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

Checked: put before the common judge again, the tables give the counts of the log (at 2.7 marks a day: newer days 158 right, 13 of them early; compare days 141 right, 22 early).
