# Where this path loses its tornadoes

Plan, written 2026-12-25 07:55 UTC before anything is calculated. The same question, days and groups as path 1's `tools/tornado-ai/where-lost.md` (branch `tornado-ai-2`, e3d1224e), so the two tables can be laid side by side.

**It explains, it doesn't choose:** nothing is learned, no setting is changed, nothing here may be quoted as a gain. An idea that comes out of it needs a rule and days of its own.

**Days:** the 232 the join was counted on (`tools/tornado-together/counted/days.txt`, branch `tornado-together`), 1,743 tornadoes. All are used up. No reserve, compare or closed day, none of the 188 or the 205. They are rich in tornadoes, so shares of tornadoes may be quoted, "right of 100" not. For 70 of these days the chances are first looked at one by one here; the join had counted them already.

**The version:** `blend` of version 4, at the level that makes 2.7 marks a day on these days, weighted as in the join. Nothing under a chance of 0.002 is stored.

**What is read anew:** the merged low rotation (0 to 2 km) and rain at **the tornado's own place**, back along the storm's motion, every 4 minutes from 32 minutes before touchdown on. The outcome chooses the place, so nothing may ever learn from it; it stays out of the shared tables.

**"A column is there":** the smoothed low rotation within 7 km of the place reaches the level that 10 of 100 ordinary half hours reach (tracks of this path's places on these days, no tornado within 60 km and 2 hours). Shown for 5 and 20 of 100 as well. The 7 km allow for an uncertain place; 3 km are shown beside it.

## 1. Every tornado gets one place, the first that fits
Found **before touchdown** (its first right mark), or **late** (only from touchdown on). Not found:

| | |
|---|---|
| A | nothing to read: no radar within 150 km, or the grids are missing |
| B | read, but no column in the 30 minutes before touchdown (radar within 100 km, and beyond) |
| C | a column, but no place of ours from which a mark before touchdown would have been right. By what: rotation under the floor (2.4), no 35 dBZ near, another place within about 6 km was taken, a place was there but its mark would have gone elsewhere, or it came too late |
| D | a place, but a chance under 0.0112 all the time (path 1's first step ends there; here nothing is thrown away by chance) |
| E | scored below the level. Its highest chance, with and without a picture, and which of the trees' numbers were lower than at found ones |
| F | over the level, but no right mark: another mark held the place, or it went elsewhere |

By strength, distance to the radar (under 60, 60 to 100, over 100 km) and line or single storm: a line is rain of 40 dBZ in one piece within 10 km of the touchdown, 100 km long or more, length squared at least 5 times the area.

## 2. How many minutes could be won at most
Minutes from the moment something could be said to touchdown, at most 30, for every tornado: **as it is; perfect from our first place** (whatever its chance); **perfect from the first column** at its place (the file's upload plus 30 s); **the first warning** at the touchdown's place. As: how many of 100 have more than 0, and at least 5, 10 and 15 minutes. A perfect score doesn't exist: beside it stands how many ordinary half hours have a column or a place as well.

## 3. The most there is to win, and what opening the rule would cost
Per group, if every tornado in it were found. Beside it: marks a day if the level is simply lowered.

Ranges: 90%, blocks of 5 days. Groups under 20 tornadoes are named, not interpreted.

# What came out (2026-12-25 08:42 UTC)

In full: `results/lost.txt`; code: `lost_read.py`, `lost.py`. 232 days, 1,743 tornadoes. Level 0.346: 2.7 marks a day weighted, 5.1 on these days as they are. Found in all: 510; the joining path counted 512 with its own code.
**Added after the first look at the results:** the chance and the rotation in four stretches before touchdown, and the lines for rotation of 8, 10 and 12. Nothing else was changed.

## 1. Where they are

| | Tornadoes | Of 100 | EF2+ |
|---|---|---|---|
| **Found before touchdown** | 327 | 18.8 [16 to 21] | 79 |
| **Found late** | 183 | 10.5 [9 to 12] | 72 |
| A nothing to read | 63 | 3.6 [3 to 5] | 5 |
| B no column at its place | 324 | 18.6 [16 to 22] | 22 |
| C a column, no place of ours | 15 | 0.9 [0 to 2] | 1 |
| D a place, chance under 0.0112 | 46 | 2.6 [2 to 4] | 0 |
| **E scored low** | **735** | **42.2 [39 to 45]** | 58 |
| F over the level, no right mark | 50 | 2.9 [2 to 4] | 5 |

| Of 100 | before | late | A | B | C | D | E | F |
|---|---|---|---|---|---|---|---|---|
| EF0 and unknown (790) | 15 | 4 | 5 | 24 | 1 | 4 | 45 | 3 |
| EF1 (711) | 19 | 11 | 3 | 16 | 1 | 2 | 46 | 3 |
| EF2 and stronger (242) | 33 | 30 | 2 | 9 | 0 | 0 | 24 | 2 |
| radar under 60 km (606) | 18 | 11 | 0 | 16 | 1 | 3 | 48 | 3 |
| 60 to 100 km (604) | 21 | 12 | 0 | 17 | 1 | 3 | 42 | 3 |
| over 100 km (533) | 17 | 9 | 12 | 23 | 0 | 2 | 36 | 2 |
| in a line (827) | 17 | 11 | 2 | 14 | 1 | 2 | 48 | 4 |
| single storm (916) | 20 | 10 | 5 | 22 | 1 | 3 | 37 | 2 |

- **Hardly anything is thrown away early:** C and D together are 61 tornadoes, 3.5 of 100. The filters aren't where they get lost. C is under 20: named only (9 of 15 came too late).
- **B depends on where the line is drawn:** 324 with the level 10 of 100 ordinary half hours reach (6.1, in 0.001/s), 534 with 5 of 100 (8.0), 182 with 20 of 100 (4.7). 199 have a radar within 100 km, 125 don't. A weak or short whirl, a wrong time or place in the record and a beam too high look the same here.
- **E:** highest chance under 0.06 for 194, 0.06 to 0.15 for 241, 0.15 to the level for 300. Only 4 had no picture.
- **What E had less of than tornadoes found before touchdown** (chance that the found one is higher, 50: no difference): low rotation 85 [83 to 87], mid-level rotation 81, VIL 75, hail size 73, the air's tornado index (STP) 72 [66 to 77], shear 0 to 6 km 66. No clear difference: distance to the radar 52 [48 to 56], CAPE in the lowest 3 km 50. So the low score isn't a slip: the storms look weaker in everything this path sees.
- **F:** a mark begun there would have been right, but the storm or its surroundings were already held by an earlier mark that went elsewhere.

## 2. Minutes

Of 100 tornadoes, minutes before touchdown (never more than 30):

| | any | 5 or more | 10 or more | 15 or more | EF2+, 10 or more |
|---|---|---|---|---|---|
| **As it is** | 19 [16 to 21] | 14 | 10 [9 to 12] | 7 | 17 [13 to 21] |
| First warning | 53 [49 to 57] | 43 | 33 [29 to 36] | 25 | 51 [43 to 58] |
| Perfect from the first column | 76 [72 to 78] | 69 | 62 [58 to 65] | 53 | 72 [66 to 78] |
| the same, column within 3 km | 60 [56 to 63] | 50 | 41 [38 to 45] | 32 | 50 [45 to 57] |
| Perfect from our first place | 94 [93 to 96] | 92 | 88 [86 to 91] | 82 | 92 [89 to 96] |

(Warnings aren't held to 2.7 marks a day, so that line isn't a contest.)

- **On paper there is a lot of time. In practice "perfect" would have to pick them out of almost nothing:** our places make 14,154 ordinary half hours a day, 1,415 of them with a column, against 7.5 tornadoes a day. Rotation of 12 is there before 34 of 100 tornadoes, and in 189 ordinary half hours a day.
- **The chance rises late.** Middle of the highest chance 20 to 30, 10 to 20, 5 to 10 and 0 to 5 minutes before touchdown: found before 0.27, 0.39, 0.37, 0.45; found late 0.03, 0.11, 0.11, 0.17; scored low 0.02, 0.04, 0.04, 0.04. The rotation of those found late goes from 6.6 to 10.6 only in the last 5 minutes (found before: 10.0 already half an hour ahead).
- 145 of the 183 found late were never over the level before touchdown. Half of the late ones are marked within 5 minutes after it, so a few minutes of speed would turn some of them; how many wasn't counted.

## 3. The most there is to win

| | At most, of 100 tornadoes | What stands against it |
|---|---|---|
| E scored low | 42 | Lowering the level alone: 0.2 doubles the marks (5.1 to 10.3 a day) and reaches 36 of 100 before touchdown instead of 24; 0.1 needs 21.6 a day and reaches 50. Better needs something that tells these storms from ordinary ones |
| B no column | 19 | Nothing in this rotation to go by |
| Found late | 11 | The rotation comes in the last minutes; newer scans win minutes, not half an hour |
| C, D and F: the rules' own faults | 6 | Opening the filters or freeing held storms; even perfect, that is all |

("Reaches" means the chance was over that level at a right place at some time, not that a right mark came of it.)

## What this says about a version 3
- **Mending rules has at most 6 of 100 tornadoes to give, and nothing says how many wrong marks that would cost.** The losses are in the score and in what the radar sees.
- **What is missing is something that tells a rotating storm with a tornado ahead from one without.** Four tries at that beside this path came out near nothing (measured wind, sky, lines, the ZDR column). This map doesn't show that it can't be done, only that the inputs here don't hold it.

**Not tested:** what any change would really bring; whether the record's times and places are right (a wrong minute moves a tornado between "before" and "late"); the 140 and the 92 days in full (found before 20.2 and 17.6 of 100, late 11.5 and 9.7); other levels than 2.7 marks a day; the age of the newest scan at touchdown, which path 1 shows and this map doesn't. "Line" here is measured from the rain, path 1 uses a stand-in, so those two rows don't compare exactly.

# A closer look at the storms scored low, and what opening the rules would cost

Plan, written 2026-12-25 09:03 UTC before it is calculated. Same 232 days, same groups; it explains, it decides nothing.

**The 735 scored low (E),** beside the 327 found before touchdown, split by:
- **surroundings** at the storm's best moment: STP, helicity 0 to 1 km, shear 0 to 6 km, CAPE, in steps used by forecasters; line or single; hour by the sun; distance to the radar;
- **the first warning** that held at the touchdown's place at that minute: how long before touchdown it was issued (whole lead, not cut at 30 minutes), or none before touchdown;
- **path 1 and the join** (`counted/one.parquet` and `line.parquet` of the joining path), each at its own level for 2.7 marks a day: found before touchdown, late, or not.

**The 60 cases to look at:** group E with a warning issued 5 minutes or more before touchdown. Sorted by strength (EF), then length of the path, then lead; one per storm, so that a storm with several tornadoes doesn't fill the list (another one within 40 km and 60 minutes is left out). With date, time, place, nearest radar, lead, this path's highest chance and rotation, and whether **another tornado had already touched down** within 40 km in the 2 hours before: then the forecaster may have warned because of that one, not because of a sign in the scans.

**What a warning doesn't say:** forecasters also have reports, a view of the whole day, and they warn many storms without a tornado. So it is also counted how many warnings on these days had no tornado.

**The cost of C, D and F:**
- **F, storms held by an earlier mark:** three other ways to hold, fixed now, all three shown: a storm covered once doesn't stay covered (V1); a mark holds 5 km around itself, not 10 (V2); both (V3). Marks, right marks and tornadoes found, at the same level and at the same number of marks a day (level raised). This changes the common judge's rule, so it only shows a cost.
- **D, a chance under 0.0112:** nothing is thrown away there; "opening" means a lower level. Marks a day at 0.03 and 0.0112.
- **C:** nine came too late, which no filter mends. For the rest the first filter would have to be opened; how many more places that makes isn't in the stored files.
