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

# What came out, closer (2026-12-25 09:05 UTC)

In full: `results/lost-low.txt`; the cases: `results/low-but-warned-60.csv`; code: `lost_low.py`. **Added to the plan:** what each warning says it is based on (its own tag, "radar indicated" or "observed"), and after the first look the comparison at the same number (below).

## The 735 scored low

| Of 100 | scored low | found before | all |
|---|---|---|---|
| Tornado index (STP) under 0.5 | 53 [46 to 61] | 26 [17 to 36] | 45 |
| 2 and more | 7 [3 to 10] | 26 [16 to 35] | 10 |
| Helicity 0 to 1 km under 100 | 39 | 25 | 36 |
| Shear 0 to 6 km under 15 m/s | 13 [9 to 19] | 1 [0 to 1] | 12 |
| In a line | 54 [47 to 61] | 44 [33 to 54] | 47 |
| 4 to 9 pm by the sun | 36 [30 to 41] | 53 [46 to 59] | 41 |
| Another tornado within 40 km in the 2 hours before | 48 [44 to 51] | 63 [58 to 68] | 48 |
| **Warned 20 minutes or more before touchdown** | 12 | 34 | 17 |
| 10 to 20 | 15 | 27 | 16 |
| 5 to 10 | 12 | 13 | 10 |
| 0 to 5 | 19 | 13 | 14 |
| **No warning in effect at touchdown** | **43 [39 to 48]** | 13 [9 to 18] | 43 |

- **For 282 of the 735 (38 of 100) a warning was out 5 minutes or more before touchdown, for 196 (27) 10 or more.** For 317 (43) none was in effect when it touched down: nobody had it there.
- Of the 58 strong ones (EF2 and more) 23 were warned 5 minutes or more before, 11 of them with no other tornado before nearby.
- The warnings in effect at the low ones say "radar indicated" 378 times and "observed" 40 times.
- **Path 1** finds 72 of the 735 before touchdown (10 of 100) and 79 late, **the join** 53 and 58. Of the 196 warned 10 minutes or more before, path 1 has 36. So another view of the same radar helps with one in ten.

## Do forecasters know more, or do they just warn more?
They issued 3,729 tornado warnings on these days, 16.1 a day; 33 of 100 had a tornado in them. This path makes 5.1 marks a day here, 39 of 100 right. **At the same number (level 0.135, 3,729 marks):**

| | Tornadoes with it before touchdown | 10 minutes or more | EF2+ (of 242) |
|---|---|---|---|
| Warnings | 993 (57 of 100) | 570 | 178 |
| This path | 609 (35 of 100) | 359 | 123 |

480 are in both, 513 only in the warnings, 129 only here. Of the 282 cases 98 would then be found before touchdown: for those it was the number of marks, for 184 it wasn't.
- **So forecasters do seem to know something this path doesn't.** But the comparison leans their way: a warned area is often larger than a mark's circle, a warned storm is surveyed more carefully, so its tornado gets into the record, and they have reports, other radars and the whole day in view.

## The 60 cases
282 cases, 213 after leaving out storms already in the list, the first 60 by strength, path and lead: 22 of EF2 and more, 38 EF1. Middle lead 17.5 minutes.
- **In 34 another tornado had already touched down nearby;** there the forecaster may simply have known the storm. **The most telling are the 18 with no tornado before, a "radar indicated" warning and a radar within 100 km:** numbers 6, 11, 16, 25, 26, 31, 32, 37, 38, 42, 43, 46, 47, 49, 50, 52, 54, 57.
- 45 have a radar within 100 km.
- A look at the scans shows what was there. Whether a sign seen there also stands in ordinary storms has to be asked of storms without a tornado: whoever looks should see some of those too, without knowing which is which.

## 2. What opening the rules would cost

| On these days | Marks | Right | Wrong | Tornadoes found | before touchdown |
|---|---|---|---|---|---|
| As it is | 1,182 | 458 | 724 | 510 | 327 |
| V1 a storm covered once doesn't stay covered | 1,277 | 494 | 783 | 515 | 349 |
| V2 a mark holds 5 km, not 10 | 1,313 | 521 | 792 | 523 | 348 |
| V3 both | 1,858 | 764 | 1,094 | 538 | 387 |
| V1 at the same number of marks | 1,182 | 479 | 703 | 499 | 343 |
| V2 at the same number | 1,181 | 499 | 682 | 499 | 333 |
| V3 at the same number | 1,181 | 575 | 606 | 427 | 282 |

- **F is worth next to nothing:** at the same number of marks each of the three finds fewer tornadoes (499, 499, 427 against 510). They have more "right" marks because one tornado is marked several times. V1 and V2 have a few more before touchdown (343 and 333 against 327), too few to mean anything here.
- **D:** at a level of 0.03 there are 60 marks a day, 9.4 of 100 right; at 0.0112 122 a day, 5.4 right.
- **C:** 15 tornadoes, 9 of them too late for any filter.
- So the 6 of 100 by rules are not there to be had.

**Not tested:** what the forecasters saw; other ways to hold a mark; whether anything here repeats on other days.

# The blind look (counted 2026-12-25 09:30 UTC)

48 storms (`eyes/`): 16 with a tornado 5 to 19 minutes after the last scan, 32 ordinary. Another session looked at the raw scans and gave each a chance (`eyes/answers.csv`, pushed at 72fecac0 on `tornado-ahead` before the key was opened; both hashes fit). In full: `results/eyes.txt`.

| Of 100 pairs the tornado storm got the higher chance | | 90% |
|---|---|---|
| **The number fixed beforehand: against all ordinary storms** | **68.0** | **54 to 80** |
| against ordinary storms **with** a warning | 53.9 | 37 to 71 |
| against those without one | 82.0 | 69 to 93 |
| without the 14 storms of days it knew | 78.2 | 64 to 91 |
| this path's own chance, for comparison | 52.0 | 37 to 67 |

**By the rule: there was something to see** (65 or more, range above 50). **But the rule was too kind, and that is a mistake in how the storms were drawn:** all 16 tornado storms came from a list of ones *warned* by the time of touchdown (11 of them already at the last scan), half of the ordinary ones had no warning. So a part of the 68 may only say that the eyes see what makes a forecaster warn. Among the ordinary storms alone they gave the warned ones the higher chance in 77 of 100 pairs [62 to 89], where this path's chance shows nothing (45). Against warned storms without a tornado they were no better than guessing, though 16 against 16 could only have shown a large difference.

**Like with like** (pointed out by the session that looked, afterwards, so a hint only): both kinds warned at the last scan 57 [37 to 75], 11 and 16 storms; neither warned yet 76 [52 to 95], 5 and 16; pairs only within these two groups 63 [48 to 77]. So the kind draw explains a part of the 68, not all of it for certain. Another round should draw both kinds alike by whether a warning was out at the last scan.

**Path 1 and the join** see these storms no better than this path: 49 [41 to 58] and 47 [38 to 57] (looked at afterwards; under 0.2 their chances aren't stored, so most storms count as equal there. And the cases were picked by *this* path's low chance).

**The signs,** a hint only: highest for spectrum width (73 [61 to 84]) and depth (69 [55 to 81]), lowest for the hook (53). Against warned ordinary storms none stands out (44 to 59).

## A second pair of eyes (counted 2026-12-25, pushed 09:41 UTC)
Another session looked at the same 48 storms, with its own pictures and rules (`storm-eyes-b`, answers at 82e2f976, hash checked, copied to `eyes/answers-b.csv`). It fetched this branch once, before the key was public (only the sealed copy lay there), opened only the list and the README, and wasn't told how the first look came out. It recognized no storm. Counted by the same rule: `results/eyes-b.txt`, `eyes-b-after.txt`, `eyes-two.txt`.

| Of 100 pairs, 90% range | First | Second | Both together (mean rank, afterwards) |
|---|---|---|---|
| **Against all ordinary storms** | **68.0** [54 to 80] | **64.1** [50 to 77] | 68.1 [55 to 80] |
| against those with a warning | 53.9 [37 to 71] | 52.7 [36 to 69] | 55.1 [38 to 72] |
| against those without one | 82.0 [69 to 93] | 75.4 [60 to 89] | 81.1 [68 to 93] |
| pairs within warned and within not warned only | 62.7 [48 to 77] | 61.9 [47 to 76] | |
| ordinary storms only: warned before not warned | 76.8 [62 to 89] | 68.8 [52 to 84] | |

- **By the rule the second look just misses:** 64.1 where 65 was asked for. The two don't differ clearly (3.9 [-8 to 16]).
- **They agree well:** 0.70 [0.54 to 0.82] for the order of the storms (1 is the same, 0 none). Of each one's 16 highest 13 are the same storms, 5 would be by chance. But only 7 of those 13 had a tornado: the eyes see the same things, and are fooled by the same storms.
- **Same picture as before:** both see what makes a forecaster warn; neither shows that it can tell which warned storm makes a tornado.
- It isn't an independent proof: the same 48 storms, the same too kind draw.

## Does what forecasters see matter? (looked at afterwards)
All places of the 232 days, **at the same chance of this path:** of 100 places, how many have a tornado beginning 3 to 30 minutes later (`eyes/warned.py`, `results/warned.txt`; places with one already on the ground left out).

| This path's chance | no warning in effect | warning in effect | |
|---|---|---|---|
| 0.04 to 0.1 | 3.2 | 8.5 | 2.6 times [2.1 to 3.3] |
| 0.1 to 0.2 | 5.6 | 13.1 | 2.3 times [1.9 to 2.8] |
| 0.2 to 0.4 | 10.2 | 16.4 | 1.6 times [1.3 to 2.0] |

- **It isn't only that warned storms are searched more carefully:** for EF2 and stronger, which are hardly ever missed, it is 2.7, 2.8 and 1.8 times.
- **Nor only that an earlier tornado gave the storm away:** without places that had another one within 40 km in the 2 hours before it is 2.3, 2.3 and 1.8 times.
- What stays open: reports of funnels and spotters' calls, and the forecasters' view of the day.

## What this says
- **There is information this path doesn't have.** It is the first clear sign of that after four inputs that came out near nothing. At least a part of it can be seen in the raw scans of the single radar: the eyes told warned from not warned storms that look the same here.
- **It doesn't say that a program can learn it,** nor that it helps at a mark's level: 48 storms, one pair of eyes, used days.
- **An idea, not begun:** let a network learn from the scans what makes a forecaster warn. There are many more warnings than tornadoes to learn from. A warning would be something to learn *from*, never an input: live, only the scans would go in. Whether the rule "never use a warning as an input" allows that is for the leading session and the keeper to say. A danger to test first: it would also learn the forecasters' mistakes (two of three warnings had no tornado).
