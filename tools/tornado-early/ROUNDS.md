# Tornado early: the log

An experiment. For each storm: the chance of a tornado within 10 km in the next 30 minutes, from numbers that are free and there in time. It isn't a warning and never feeds the app's alerts.

## What exists (checked 2026-12-24 by file lists; only a few files of 2021 and 2022 were opened)

| Input | Where | Past days | Usual delay (middle to 90%) |
|---|---|---|---|
| ProbSevere storm objects, every 2 minutes | noaa-mrms-pds | since 2020-10-14; 11 days missing up to the end of 2021, none after | 1.6 to 2 minutes; up to 4 on two days of 2026 |
| MRMS rotation 0-2 and 3-6 km, rotation tracks, MESH, echo tops, VIL, reflectivity | noaa-mrms-pds | since 2020-10-14, no day missing | 0.7 to 1.7 minutes |
| MRMS lightning jump | noaa-mrms-pds | only since 2022-07-21 | not measured |
| HRRR surface files | noaa-hrrr-bdp-pds | on nine days looked at from 2020 to 2026 | first forecast hour 55 minutes after the run's hour |
| Tornadoes | Storm Events, NCEI | yearly files, 2020 to 2026 | labels only |
| Warnings | Iowa Environmental Mesonet | answers for a day of 2021 | comparison only |

- **Delays aren't always usual.** On 2025-06-10 every MRMS grid looked at came 20 to 45 minutes late, while ProbSevere came on time. The real upload time counts, file by file.
- **Before March 2023** the archive was filled later, so the upload times are lost. For ProbSevere, 2 minutes are assumed, as in the look test.
- **HRRR has no helicity of the lowest 500 m.** It has 0-1 and 0-3 km helicity, 0-1 and 0-6 km shear, CAPE of the lowest 3 km, LCL and three kinds of CAPE (seen in the lists of one 2021 and one 2022 file).
- **Iowa State's MRMS archive** (mtarchive) is refused by this machine's network. It isn't needed.

## Rounds
Every day is scored by a model that hasn't learned from it or the 3 days around it. Numbers of the rounds are for all days read so far, each weighted for the free days it stands for (days with four or more tornadoes were read first). "Early" means: the tornado begins 10 minutes or more after the mark. Ranges are 90%, over blocks of 5 days.

**First check, 34 days, 333 tornadoes (2026-12-24).** 90 of 100 tornadoes had a place with rotation 10 to 30 minutes ahead that moved to within 10 km of their beginning; at points 60 to 100 km away in the same weather it is 19. There are about 114 such places at a time in the country.

| Round | Idea | Days | Right of 100 at 4 marks a day | at 13 marks a day | Kept |
|---|---|---|---|---|---|
| 0 | Nothing learned: strongest mid-level rotation | 70 | 3.1 [1 to 7] | 3.2 [1 to 5] | for comparison |
| 1 | Trees on what the fields show now | 70 | 17.3 [8 to 25] | 10.3 [5 to 15] | |
| 1 | The same with the last 40 minutes | 70 | 17.5 [10 to 24] | 11.4 [6 to 17]; +1.1 [0.2 to 2.1] over now alone | kept |
| 2 | Learn only from the time before a tornado begins | 70 | 14.1 [8 to 18] | 9.2 [5 to 14] | dropped |
| 2 | Learn only from 10 minutes or more before | 70 | 7.5 [4 to 10] | 6.1 [4 to 8] | dropped |
| 3 | The air from HRRR, 55 columns | 100 | 18.6 [13 to 25]; +0.1 [-2.7 to 3.6] over none | 10.3 [7 to 15]; -0.6 [-1.3 to 0.7] | dropped in this form |
| 3 | The air alone | 100 | 1.6 [1 to 2] | 1.8 [1 to 2] | for comparison |
| 4 | Eight measures of the air | 100 | 19.6 [12 to 25]; +1.0 [-1.9 to 3.8] | 10.8 [7 to 16]; -0.1 [-0.7 to 1.4] | |
| 4 | Eight, and more of them or of rotation can only raise the chance | 100 | 19.8 [12 to 26]; +1.2 [-1.1 to 4.2] | 11.0 [7 to 15]; +0.1 [-0.7 to 1.1] | for now, not proven |
| 4 | That one, learned from half of the days | 100 | 17.4 [11 to 22] | 9.8 [6 to 14] | learning curve |
| 4 | That one, learned from a quarter | 100 | 13.8 [9 to 19] | 7.3 [5 to 11] | learning curve |
| 5 | The base again: no air | 200 | 17.9 [14 to 23] | 9.3 [7 to 12] | |
| 5 | Eight measures of the air | 200 | 18.1 [14 to 23]; +0.3 [-1.7 to 2.1] | 10.1 [8 to 13]; +0.8 [0.3 to 1.3] | kept |
| 5 | Eight, and more can only raise the chance | 200 | 16.8 [13 to 22]; -1.0 [-2.7 to 1.2] | 10.2 [8 to 13]; +0.9 [0.2 to 1.5] | dropped: no gain over the plain eight |
| 5 | The air, 55 columns | 200 | 17.8 [14 to 23]; -0.1 [-2.1 to 2.0] | 10.0 [8 to 13]; +0.6 [-0.1 to 1.3] | dropped |
| 6 | Average of those four models | 200 | 19.6 [15 to 25]; +1.5 [0.2 to 2.7] over the eight | 10.7 [8 to 14]; +0.6 [0.2 to 1.1] | |
| 6 | Average of four runs of the eight, other random draws | 200 | 19.4 [15 to 25]; -0.3 [-1.1 to 1.3] to the row above | 10.8 [8 to 14]; +0.1 [-0.5 to 0.5] | kept: as good and simpler |
| 7 | ProbSevere's numbers for the nearest storm up to 10 km away, beside the fields | 200 | 19.5 [15 to 25]; +0.1 [-1.3 to 1.9] | 10.6 [8 to 14]; -0.2 [-0.9 to 0.4] | dropped |
| 7 | Only its chance of a tornado and how near it is, beside the fields | 200 | 20.0 [15 to 25]; +0.7 [-1.2 to 1.5] | 10.8 [8 to 14]; -0.1 [-0.6 to 0.4] | dropped |
| 7 | ProbSevere's numbers alone, without the fields | 200 | 12.0 [9 to 16]; -7.4 [-10.4 to -4.9] | 7.2 [5 to 9]; -3.6 [-5.2 to -2.4] | dropped |
| 8 | Smaller trees (7 leaves, 2,000 rows each) | 200 | 19.5 [15 to 26]; +0.2 [-1.5 to 2.0] | 10.3 [8 to 13]; -0.6 [-1.1 to -0.1] | dropped |
| 8 | Fewer trees (120 for 400) | 200 | 19.5 [15 to 24]; +0.2 [-1.7 to 1.1] | 10.7 [8 to 14]; -0.1 [-0.7 to 0.3] | dropped |
| 9 | Every tornado has the same say in learning, fully | 200 | 19.4 [15 to 25]; 0.0 [-1.0 to 1.4] | 10.7 [8 to 14]; -0.1 [-0.5 to 0.2] | dropped |
| 9 | The same, half-way | 200 | 19.9 [15 to 25]; +0.6 [-0.9 to 1.4] | 10.7 [8 to 14]; -0.1 [-0.4 to 0.6] | dropped |
| 10 | Curves with and without a picture, trees only (to compare with) | 200 | 18.5 [14 to 24]; -0.8 [-1.7 to 0.0] | 10.7 [8 to 14]; -0.1 [-0.4 to 0.2] | |
| 10 | A small network on the pictures, blended with the trees | 200 | 22.1 [17 to 28]; +2.8 [1.0 to 4.6] | 10.9 [8 to 14]; +0.1 [-0.4 to 0.6] | kept |
| 11 | The network of round 10 with another random draw | 200 | 21.5 [16 to 26]; +2.2 [-0.1 to 3.4] | 10.8 [8 to 14]; -0.1 [-0.5 to 0.6] | |
| 11 | The average of both draws | 200 | 22.4 [17 to 27]; +3.1 [0.9 to 4.3] | 10.7 [8 to 14]; -0.2 [-0.6 to 0.6] | kept |
| 11 | The network also sees the rotation 8 and 16 minutes earlier (one draw) | 200 | 22.1 [16 to 28]; 0.0 [-1.6 to 0.6] to round 10 | 10.7 [8 to 14]; -0.2 [-0.6 to 0.2] to round 10 | dropped |

- **Round 1** beats the plain rule by far. History helps a little, most at many marks a day. Early marks are few: 3.4 of the 17.5.
- **Round 2** loses everywhere, also in early marks. What comes just before and during a tornado teaches the model what matters.
- **Against ProbTor on listed storms**, the bar for every candidate (common judge, 28 compare days, 79 tornadoes, too few to decide): at 132 marks 19 right ones to 23, difference a day -0.16 [-0.55 to 0.16].
- **Rounds 3 and 4** (the base on 100 days: 18.6 and 10.9). The air doesn't help measurably yet. It is the same over a large area for a whole day, so 100 days are a small sample of it. To be looked at again with more days.
- **Learning curve:** still rising from half to all of 100 days. More days are being read.
- **Round 4 against ProbTor on listed storms** (common judge version 2, 40 compare days, 130 tornadoes): right marks 18 to 15 of 79, 31 to 21 of 144, 38 to 33 of 270, 45 to 43 of 450. A day at 144 marks: +0.25 [-0.06 to 0.58], without the biggest day +0.08 [-0.18 to 0.36]. Not a clear lead anywhere. Right marks before a warning or without one: 8 of 32 and 9 of 41 at the middle two.
- **Corrected 2026-12-24:** this comparison and the one of round 1 were first made with the judge's version 1, which let the listed storms count before their list could be read. Round 4 is done again above. Round 1's isn't, so its numbers stay as version 1 gave them.

- **Round 5.** With 200 days the air helps, but only at 13 and more marks a day. The small gain of "more can only raise the chance" in round 4 was luck.
- **Round 6.** One model's marks depend on chance. Averaging four smooths that; mixing different ideas adds nothing over it.
- **Learning curve at 200 days** (eight measures, middle of three draws of days, right of 100 at 4, 7 and 13 marks a day): a quarter 14.8, 11.4, 8.8; half 17.6, 13.4, 9.2; all 18.1, 14.6, 10.1. Still rising, by less each time. One draw alone looked flat: draws differ by 2 of 100 and more.
- **Against ProbTor on listed storms, 80 compare days, 237 tornadoes** (average of the four different models of round 6; the kept average is judged under round 7):

| Marks a day | Right marks, this and ProbTor | Difference a day | Without the biggest day |
|---|---|---|---|
| 2.0 | 39 to 15.5 of 153 | +0.30 [0.05 to 0.61] | +0.18 [0.01 to 0.41] |
| 3.6 | 53 to 25 of 279 | +0.35 [0.14 to 0.61] | +0.24 [0.07 to 0.45] |
| 7.0 | 71 to 38 of 541 | +0.42 [0.15 to 0.73] | +0.31 [0.07 to 0.59] |
| 13.4 | 99 to 61 of 1044 | +0.48 [0.24 to 0.75] | +0.44 [0.21 to 0.71] |

- **Trying to break that lead:** on the 40 days already looked at in round 4 it isn't clear (33 to 21 at 3.4 a day, +0.32 [-0.03 to 0.77]; without the biggest day +0.09 [-0.11 to 0.34]). On the 40 new days it is (24 to 8 at 4.5 a day, +0.41 [0.13 to 0.74]; without the biggest day +0.36 [0.09 to 0.71]). In 2020 to 2022 (28 days) it isn't clear, in 2023 to 2025 it is. The version of round 4, fixed before the new days were read, shows the same: 25 to 9 at 5 a day, +0.40 [0.14 to 0.70].
- **What is still missing for a candidate:** at 2.0 marks a day 24.8 of 100 are right, range 13.5 to 42.2 (needed: 25, low end 18), 19 of 100 found (needed: 20), EF2 and stronger 16 of 31. At 3.6 a day 18.9 right, 27 found. Right marks before a warning or without one: 4 of 39 and 9 of 54, and the goal is a quarter. That last one is the weakest point.
- **False marks at about 4 a day** (round 4's version, 100 days): right 20.5 of 100; a tornado near, but too far off, too early or too late 34; nothing near 46. Marks before 2023 are right less often (13 of 100 in 2021 and 12 in 2022, against 20 to 28 in 2023 to 2025, 200 days). The cause isn't known: mix of days, chance or older data.
- **Misses at about 4 a day** (200 days, 25.6 of 100 found): under 60 km from a radar 33 of 100, by the strongest low rotation in the 30 minutes before: under 0.006/s 7 of 100, 0.006 to 0.010/s 17, stronger 50. Outline's middle 10 to 25 km away: 10 of 100.

- **Round 7** (each row the average of four runs, against the kept average of round 6). ProbSevere's numbers add nothing measurable to the fields, though the trees use its chance of a tornado a lot: both say the same thing. The fields add much to ProbSevere's numbers, so the lead over ProbTor comes from the fields. ProbSevere alone was learned with the same settings, which weren't tuned for it, and at the places of this model, not at its own storms.
- **The kept average against ProbTor on listed storms** (same 80 compare days). At 2 marks a day it does worse than the average of four different models did; the lead there isn't clear without the biggest day:

| Marks a day | Right marks, this and ProbTor | Difference a day | Without the biggest day | Right of 100 | Found of 100 | EF2+ of 31 | Before or without a warning |
|---|---|---|---|---|---|---|---|
| 2.1 | 34 to 16 of 159 | +0.22 [0.04 to 0.44] | +0.16 [-0.00 to 0.36] | 21.2 [13.6 to 33.8] | 21.1 | 17 | 7 of 35 |
| 3.6 | 53 to 25 of 283 | +0.35 [0.11 to 0.64] | +0.24 [0.04 to 0.49] | 18.7 [12.5 to 31.1] | 27.0 | 20 | 12 of 54 |
| 7.0 | 71 to 38 of 539 | +0.42 [0.16 to 0.70] | +0.31 [0.08 to 0.56] | 13.1 [9.1 to 20.4] | 37.1 | 25 | 23 of 73 |
| 13.4 | 99 to 61 of 1032 | +0.48 [0.19 to 0.80] | +0.45 [0.17 to 0.76] | 9.5 [7.1 to 13.7] | 45.1 | 26 | 34 of 102 |

- **Not to be read as a choice:** these compare days have now been looked at for several versions. Picking the best row of several at 2 marks a day would be picking luck.
- **Marks before 2023:** no field is missing in those years and none is on another scale, so that isn't the cause. Still unknown.
- **Too sure:** on days it hasn't learned from, places it gives 30 of 100 and more get 44 to 49 on average, and 18 to 30 come true in 2021 to 2025 (1 in 2020, 4 days only). The trees learn single days by heart.

- **120 days are closed since 2026-12-24** (`closed-days.txt`, drawn by `close.py`: ten of each calendar month, fixed start number, none of them read before, none of them a compare day). They were set aside before the next version existed, because the 80 compare days have been looked at for many versions. Nothing of them is read until a candidate is frozen; `fields.py` refuses them. Then each is scored by a model that hasn't learned from the days around it. The days next to them stay in use for learning and choosing.
- **One curve for the chances** (`calibrate.py`, fitted on whole held-out days, measured on other days; the kept average of round 6). Said and came true, before: 0.24 and 0.14 [0.11 to 0.16], 0.38 and 0.19 [0.15 to 0.23], 0.64 and 0.37 [0.30 to 0.43]. After: 0.24 and 0.22 [0.17 to 0.27], 0.37 and 0.38 [0.30 to 0.45], 0.60 and 0.52 [0.38 to 0.63]. Kept for whatever number is shown one day. It makes the chances honest, but not the order of places better.
- **From now on** every table against ProbTor also says how many right marks came before the first warning or without one.

- **Round 8** (each the average of four runs, against the kept average of round 6). Simpler trees are a little less sure of themselves (places at 0.3 and more: said 0.45 and 0.43, came 0.32 and 0.31; before, said 0.48 and came 0.25), but choose no better places. The curve already makes the chances honest. The settings of the trees aren't what limits this; more days and other inputs are.

- **Round 9** (each the average of four runs, against the kept average of round 6). No difference, also not for weak tornadoes (18 of 100 found at 4 marks a day in both, half-way version) or before a warning (11 of 52 right marks at 3.5 a day, 12 of 54 for the kept one). Against ProbTor on listed storms, half-way: 51 to 24 right marks at 3.5 a day, +0.34 [0.12 to 0.59], without the biggest day +0.24 [0.06 to 0.45]; the same as the kept version.
- **After rounds 7 to 9:** other numbers, other settings and other weights all give the same marks. What is in these columns seems used up. Only more days have clearly helped since round 1.

- **Round 10** (one run of the network, `net.py`, against the kept average of round 6). The first clear gain since more days came in: the shape of the storm says something the columns don't. At 2, 4 and 7 marks a day +2.1 [-0.9 to 5.3], +2.8 [1.0 to 4.6] and +1.1 [0.1 to 2.8] of 100; without the three biggest days +3.7 [1.0 to 6.9], +2.6 [1.1 to 4.3] and +0.8 [0.1 to 1.7]. From 13 marks a day on there is no clear difference. The number of steps was fixed beforehand and nothing was tuned on these days.
- **Trying to break it** (at 4 marks a day): better in all five folds (+2.6, +5.7, +0.6, +2.9, +2.1; each alone unclear), in 2023 to 2025 (+2.7 [0.5 to 5.7]), not clearly in 2020 to 2022 (+0.8 [-0.5 to 2.4]). Marks 10 minutes or more early: 4.7 of 100, before 3.4. Not tried yet: other random draws of the network.
- **Against ProbTor on listed storms** (80 compare days):

| Marks a day | Right marks, this and ProbTor | Difference a day | Without the biggest day | Right of 100 | Found of 100 | EF2+ of 31 | Before or without a warning |
|---|---|---|---|---|---|---|---|
| 1.9 | 40 to 14.5 of 147 | +0.32 [0.06 to 0.67] | +0.17 [0.03 to 0.35] | 26.5 [13.7 to 46.5] | 19.0 | 16 | 7 of 40 |
| 3.5 | 57 to 25 of 274 | +0.41 [0.17 to 0.70] | +0.31 [0.12 to 0.53] | 20.8 [14.0 to 33.7] | 28.3 | 18 | 9 of 58 |
| 6.9 | 74 to 38 of 538 | +0.46 [0.20 to 0.77] | +0.38 [0.13 to 0.67] | 13.6 [9.5 to 21.2] | 34.6 | 21 | 21 of 75 |
| 13.5 | 103 to 61 of 1044 | +0.53 [0.25 to 0.86] | +0.49 [0.21 to 0.81] | 9.8 [6.8 to 15.0] | 47.3 | 26 | 38 of 106 |

  The lead is now also clear in 2020 to 2022 alone (21 to 10 at 3.1 a day, +0.41 [0.06 to 0.82]). On the 40 days already looked at in round 4 it still isn't clear without the biggest day (+0.15 [-0.06 to 0.38]).
- **Still missing for a candidate:** the low end of the right marks (13.7, needed 18), and marks before a warning: 7 of 40 and 9 of 58, no better than the trees alone.

- **Round 11.** Round 10's gain holds with a second random draw, a little smaller and alone not quite clear (+2.2 [-0.1 to 3.4] at 4 marks a day; without the three biggest days +1.6 [0.1 to 3.4]). The average of both is +3.1 [0.9 to 4.3], without the three biggest days +2.4 [1.0 to 4.3]. It is no better than the first draw alone (+0.3 [-1.7 to 0.8]); it is kept because it hangs less on one draw.
- **Earlier pictures** make no clear difference on the 200 days, alone or averaged with round 10's network (+0.4 [-1.1 to 0.9]), and are a little worse at 7 marks a day (-0.7 [-1.4 to 0.0]). On the 80 compare days more of their right marks at 3.5 a day came before a warning (14 of 61, the kept one 11 of 53), but that is three marks, on days looked at many times. Dropped.
- **The kept average against ProbTor on listed storms** (80 compare days):

| Marks a day | Right marks, this and ProbTor | Difference a day | Without the biggest day | Right of 100 | Found of 100 | EF2+ of 31 | Before or without a warning |
|---|---|---|---|---|---|---|---|
| 1.8 | 40 to 13 of 139 | +0.34 [0.11 to 0.64] | +0.20 [0.07 to 0.36] | 28.2 [16.4 to 48.1] | 19.4 | 16 | 6 of 40 |
| 3.4 | 52 to 24 of 266 | +0.36 [0.13 to 0.64] | +0.26 [0.07 to 0.51] | 19.6 [13.4 to 32.0] | 26.2 | 20 | 11 of 53 |
| 6.9 | 75 to 38 of 538 | +0.47 [0.21 to 0.79] | +0.38 [0.13 to 0.68] | 13.8 [9.6 to 21.7] | 33.8 | 19 | 22 of 76 |
| 13.4 | 102 to 61 of 1038 | +0.52 [0.24 to 0.83] | +0.48 [0.21 to 0.78] | 9.7 [6.8 to 14.7] | 46.4 | 26 | 36 of 104 |

- **Still missing for a candidate:** low end of the right marks 16.4 (needed 18), found 19.4 (needed 20), and marks before a warning (6 of 40, 11 of 53; the goal is a quarter).

## The common bar, from 2026-12-24 19:00 UTC

Six paths now build on the same days, so `tools/tornado-proof/GAIN.md` (branch `tornado-look-test`) counts here too: one number named beforehand, the 99% range of the difference above zero, still above zero without the three biggest days, at most ten more tries.

- **80 of the 200 days** by which rounds 1 to 11 kept or dropped ideas are compare days. So those days say nothing independent about this path, and its lead over ProbTor there is probably a little too good. By the logs about 13 versions were judged on all 80 and about three more on 28 or 40 of them, on about ten occasions.
- **From now on** nothing here is counted on the compare days. Ideas are decided on open days that aren't compare days (120 of the 200, and new ones), and only such days are still read.

Written down before the results are known:

- **Round 12, more days (try 1 of 10).** The recipe of round 11 learned from 285 days instead of 200, against round 11. The number: right marks of 100 at 4 marks a day on the 120 open days of the 200.
- **The pictures once more, unchanged (try 2 of 10).** Round 10 passes at 90%, and by a rough estimate only just or not at 99%. The kept recipe (four runs of the trees, two of the network, the curve) against its trees alone, on the first 150 open days read after the 200, which no idea has been judged on. The number: right marks of 100 at 4 marks a day; it counts when the 90% range is above zero and the middle value stays above zero without the three biggest days. Counted once, when the 150 are read (49 are there). Changed before any result: the next days read are 2023 to 2025 only, because another path has read them and both need the same days. Round 10's gain was clear in those years and not in 2020 to 2022, so a pass will hold for 2023 to 2025 first of all; the years are shown apart.

**A mistake in the times, found by another path on 2026-12-24 and put right.** A file uploaded 30 minutes to a day late was taken for a later copy and counted as if it had come after 2 minutes, but such files really came late. Also, only the newest files of a row were looked at, not the ones of the 40 minutes before. It touches 27 of the 285 days read. On seven of them many right rows were known too late to be right: 2024-07-01 (25, now 7) and six days of June 2025 (628, now 380). On four others a few went, on the rest none. All results of rounds 1 to 11 contain it, so they are a little too good on those days. The fields don't depend on it, only the moment a row could be known (`ready.py`); when files come late and together, only the newest scan counts now. The kept recipe is learned again with the right times, and round 12 is counted against that, not against the old one.

**The kept recipe again with the right times** (learned again from the same 200 days, counted on the 120 open days; range 90%, then 99%), right of 100:

| Marks a day | Before | Right times | Difference, 90% | 99% |
|---|---|---|---|---|
| 2 | 29.3 | 27.5 [20 to 36] | -1.8 [-4.6 to 1.8] | [-6.3 to 3.8] |
| 4 | 23.2 | 22.5 [16 to 27] | -0.7 [-2.6 to 0.3] | [-3.9 to 1.0] |
| 7 | 17.1 | 16.4 [12 to 22] | -0.7 [-1.4 to 0.0] | [-1.9 to 0.6] |
| 13 | 10.7 | 11.6 [8 to 15] | +0.9 [-0.4 to 1.4] | [-0.9 to 1.9] |

- The mistake didn't clearly change the marks: a little lower at few marks a day, nothing outside its range. These are the numbers that count from now on.
- **The gain from the pictures is less sure than rounds 10 and 11 said.** Against the trees alone, with the right times and on the 120 open days: +2.8 at 4 marks a day, 90% range [-0.3 to 4.2], 99% [-1.9 to 5.3]; without the three biggest days +2.6, 90% [0.8 to 4.7], 99% [-0.2 to 6.0]. So on these days it isn't clear even at 90%, and rounds 10 and 11 had 80 compare days more. It stays a lead until try 2 is counted on new days; the recipe isn't changed before that.
- **The leads over ProbTor in rounds 1 to 11 are too large.** They were counted against an older version of ProbTor's marks, with places that weren't corrected. The test path's newer count (judge version 4, 120 open days, first shared table) gives 159 right marks to 90 at about 4 a day, a lead of +0.57 a day [0.31 to 0.88]. From now on version 4 is used.

**Which 150 days try 2 is counted on** (written before any result, 2026-12-24 21:35 UTC): the 49 open days read since the 200, and the first 101 of `to-read/first.txt`. So it doesn't matter which machine is quicker.

**Three of those days changed, still before any result** (2026-12-25 00:40 UTC): since 22:11 the test path keeps 140 open days beside the exam as a reserve for the joined version, and nobody else counts there. Three of the 49 are among them (2024-05-19, 2024-05-24, 2024-08-18). They are left out, and days 102 to 104 of `to-read/first.txt` take their place. The rest of the rule stays: right of 100 at 4 marks a day, once, 90%.

**What was already done with the reserve before it was one:** 21 of its 140 days are in my 285. The kept recipe has learned from them, and 18 of them are among the 120 days that rounds 1 to 12 were counted on. So for my part these 21 are not fresh days, and the joined version should be shown without them as well. The test path agrees: there the joined version is decided on the other 119 days, and all 140 are shown beside it. For the 119 it gets my chances and places only, scored by the kept recipe without outcomes, after the days still to be read, and only if the joined version passes on the open days. From now on I neither learn from nor count on any reserve day. 30 of the 342 days to be read are reserve days too: they are left out, 312 remain.

## Round 12: more days (try 1 of 10)

The recipe of round 11 learned from 285 days instead of 200, both with the right times, counted on the 120 open days. The number named beforehand is the one at 4 marks a day.

| Marks a day | 200 days | 285 days | Difference, 90% | 99% | Without the three biggest days (90%) |
|---|---|---|---|---|---|
| 2 | 27.5 | 32.8 [24 to 41] | +5.3 [1.7 to 8.8] | [0.0 to 11.5] | +5.5 [1.1 to 10.3] |
| **4** | 22.5 | 23.7 [17 to 31] | **+1.1 [-0.2 to 5.0]** | **[-1.0 to 7.5]** | +0.5 [-0.7 to 2.1] |
| 7 | 16.4 | 16.3 [12 to 22] | -0.1 [-0.8 to 0.9] | [-1.3 to 1.4] | +0.3 [-0.8 to 1.1] |
| 13 | 11.6 | 11.2 [8 to 15] | -0.4 [-1.0 to 0.3] | [-1.5 to 0.7] | -0.3 [-1.0 to 0.2] |

- **Not passed.** 85 more days bring no proven gain at 4 marks a day, also not at 90%. The trees alone: +1.8 [-0.4 to 3.4].
- **At 2 marks a day it looks clearly better**, also without the three biggest days at 90%. That number wasn't named beforehand, it is the best of five, and the 99% range begins at zero, so it is a lead and nothing more.
- **Used from now on all the same**: it is the same recipe, no worse anywhere beyond chance, and it scores the 49 new open days.
- **What it says about more days:** the gain from 200 to 285 is small and sits at the surest marks. The 342 days with most of the remaining tornadoes are still read, for try 2 and for joining the paths. The quiet ones after them are not worth waiting for; the next ideas are about the inputs.

**Against ProbTor, counted by the test path** with its own tables and judge version 4 (version 2 of the shared table, 2026-12-24): on the 120 open days at 4.1 marks a day 168 right marks to 90. On all 169 open days at 2.7 a day 218 to 114, +0.63 a day [0.39 to 0.88]; without the three biggest days 165 to 86. Found at 2.7 a day: 16.5 of 100, and a candidate needs 20. So the lead over ProbTor is clear; what is missing is found tornadoes and marks before a warning.

## Round 13: the pictures once more (try 2 of 10, counted once)

The kept recipe, learned from 368 days (the 285 without their 21 reserve days, and 104 new ones), against its own trees alone, on the 150 days of `to-read/try-2.txt`. They were read because many tornadoes fell on them (1,006 in 150 days), so the values are higher than in the rounds before and can't be compared with them, only with each other. Right of 100:

| Marks a day | Trees alone | With pictures | Difference, 90% | 99% | Without the three biggest days (90%) |
|---|---|---|---|---|---|
| 2 | 43.0 | 47.2 [37 to 56] | +4.2 [1.5 to 7.4] | [0.0 to 9.2] | +6.1 [1.4 to 8.3] |
| **4** | 33.1 | 35.8 [25 to 44] | **+2.7 [-0.1 to 4.6]** | [-1.3 to 6.0] | **+0.9 [-0.6 to 3.5]** |
| 7 | 24.5 | 26.2 [19 to 33] | +1.6 [0.4 to 2.6] | [-0.4 to 3.1] | +2.0 [0.8 to 2.8] |
| 13 | 16.8 | 18.2 [13 to 24] | +1.4 [0.7 to 2.2] | [0.3 to 2.5] | +1.2 [0.4 to 2.0] |
| 20 | 12.7 | 13.7 [9 to 18] | +1.0 [0.4 to 1.6] | [0.2 to 2.0] | +0.8 [0.3 to 1.4] |

At 4 marks a day by years: 2023 +1.5 [-1.5 to 4.6], 2024 +3.5 [-2.3 to 5.9], 2025 +4.1 [-0.5 to 8.2], 2020 to 2022 +1.2 [-1.7 to 6.8].

- **Not passed.** The range at the number named beforehand begins just under zero. It was the second and last look at this lead, so the pictures don't count as a gain of this path.
- **What speaks for them all the same:** the difference is above zero at all five numbers of marks and in every year at 4 marks a day, and at the four other numbers the 90% range is above zero, also without the three biggest days. None of those was named, so that isn't a pass. If they help, then by 1 to 4 more right of 100, not by a leap.
- **They hardly find more tornadoes** (36.9 of 100 against 34.8 at 4 marks a day) and don't give more early marks (7.0 of 100 right 10 minutes or more ahead, against 7.4). Those two are what a candidate lacks.
- **Dropped as the base for the next ideas:** from here on an idea is judged on the trees alone, which learn in 17 minutes instead of 83. The joining path still gets both columns, trees and blend, and decides by its own rule.

**Learning curve again, the trees alone** (on the 102 open days of rounds 1 to 12 that aren't reserve days, right of 100 at 4 marks a day): 200 days 20.3, 285 days 21.9, 368 days 22.3. From 200 to 368: +2.1 [-1.0 to 3.9], without the three biggest days +2.6 [0.5 to 5.0]. Still rising, but slowly: it only says that the 208 days left on the list are worth reading, and it isn't a try.

**What the trees alone find** (252 open days, every tornado once, 2.7 marks a day): 29 of 100. EF0 or unknown 18, EF1 32, EF2 and stronger 59. Radar under 60 km away 30, 60 to 120 km 32, farther 20. Under 60 km by the strongest low rotation before: under 0.006/s 5, 0.006 to 0.010/s 13, stronger 48. Outline's middle 10 to 25 km off (2020 to 2022): 16.

## Round 14: how the radars see the place (try 3 of 10)

Written 2026-12-25 02:21 UTC, before anything is learned.

**Why.** The trees have never been told how far the radar is. On five large days, rows with a tornado have a middle low rotation of 0.010/s within 60 km of a radar and 0.006/s at 120 to 160 km, while the strongest tenth of the rows without one begins at 0.006/s near and at 0.011/s beyond 160 km. So the same number means something else near and far.

**The idea.** Four more columns (`few-view` in `learn.py`): km to the nearest radar and to the second nearest, and the place's motion toward the nearest one and across. They come from the list of radars alone, so they are there live at once. A radar that is out of service isn't noticed.

**Gate:** the 102 open days above, trees alone with and without the columns, four runs each, both learned from the same 368 days. It goes on when right of 100 at 4 marks a day is higher by 1.0 or more, and not lower without the three biggest days.

**The one count, only if the gate is passed:** the 150 days of `to-read/try-2.txt` and all days of the reading list that are read by then (up to 358 in all), learned again with those days. Right of 100 at 4 marks a day; passed when the 99.5% range is above zero and the middle stays above zero without the three biggest days (GAIN.md since 22:11 UTC). Between 90% and 99.5% it is a lead and goes to the joining path as columns.

**Result at the gate (2026-12-25 05:01 UTC)**, 102 open days, right of 100 with 90% ranges:

| Marks a day | Without | With the radars' view | Difference | Without the three biggest days |
|---|---|---|---|---|
| 2 | 28.9 | 29.4 [22 to 36] | +0.5 [-0.9 to 3.4] | +2.5 [-0.5 to 4.3] |
| **4** | 22.3 | 22.6 [17 to 28] | **+0.3 [-0.4 to 2.5]** | **+1.9 [0.4 to 3.2]** |
| 7 | 16.7 | 18.2 [13 to 23] | +1.5 [0.0 to 2.3] | +0.8 [0.2 to 2.3] |
| 13 | 11.5 | 12.2 [8 to 16] | +0.7 [0.0 to 1.2] | +0.4 [-0.1 to 0.9] |

- **Gate not passed:** +0.3 where 1.0 was asked. Dropped, and the 150 days weren't counted for it.
- Nothing got worse, and a few more tornadoes are found (30.6 of 100 against 29.5 at 4 marks a day, 39.6 against 36.2 at 7). If it helps, then by about one mark of 100, which these days can't show. The trees use the four columns little (5.8 of 100 of what they gain in learning).
- Path 1 has had the distance as an input from the beginning, so there is nothing to pass on.

## What really happened at the wrong marks (a map, not a try; 2026-12-25 05:05 UTC)

Trees alone, 102 open days, every day counted once, 2.7 marks a day: 275 marks, 99 right. `wrong.py`, with the kinds of `tornado-ahead` (WRONG-MARKS.md there), so both maps can be laid side by side. 90% ranges.

| What really happened | Marks | On days |
|---|---|---|
| right | 99 [48 to 167] | 22 |
| wrong neighbour (another place with rotation would have been right) | 21 [8 to 37] | 9 |
| just outside, 10 to 20 km | 4 [1 to 8] | 4 |
| just too early, 30 to 60 minutes | 3 [0 to 9] | 1 |
| a tornado before | 16 [6 to 28] | 8 |
| **nothing near, but warned** | **80** [21 to 177] | 15, 50 of them on one day |
| **nothing near, not warned** | **52** [32 to 73] | 20 |

- **Three of four wrong marks (132 of 176) have no tornado anywhere near,** as with path 1 (115 of 179). Better places or times could mend 28 at most.
- **Marks that no warning ever joined are nearly always wrong:** 2 right of 62. In part that is how the truth is made: what nobody warned for is surveyed and reported less.
- **Where a warning was out and nothing came, the numbers hardly differ from the right marks.** Of 305 numbers, among them ProbSevere's and all 55 of the air, only three of the 22 with the largest differences lie outside even chance at 99%, no more than luck can give (stronger mean low rotation and its rise over 8 minutes at the right marks, more lightning at the wrong ones). Where no warning was out, right marks stand in wider rain with more places around them (ref_min30 72 of 100 pairs, 56 to 83), and ProbTor is higher (69, 55 to 87).
- **Early marks:** 15 of the 99 right marks came with no warning in effect at the mark's place. Of the others the warning had begun at most 2 minutes before for 5, at most 5 minutes for 10. So reading every 2 minutes in place of every 4 (about 1 minute sooner on average) would turn 2 or 3 of 99 into early ones. Not worth reading every day again for.
- **What this says about the next idea:** the gap is rotation that never touches down, and nothing in this table tells it. More arithmetic on these columns won't close it. What could is another kind of measurement (the radars' own full scans, which path 1 has), so the joined version is the most hopeful step for this path as well.

## Learning curve, 438 days

Written 2026-12-25 06:42 UTC. The trees alone, learned from 368 and from 438 days, right of 100, 90% ranges. A look at the curve, not a try; it decides nothing about the recipe.

| Days judged on | Marks a day | 368 days | 438 days | Difference | Without the three biggest days |
|---|---|---|---|---|---|
| the 102 above | 4 | 22.3 | 22.6 | +0.2 [-0.4 to 3.9] | +1.0 [-0.2 to 1.8] |
| 252 open days (the 102 and try 2's 150) | 4 | 27.2 | 28.1 | +0.9 [-0.7 to 2.5] | -0.3 [-1.1 to 1.3] |
| the 102 above | 2 | 28.9 | 32.8 | +3.9 [0.2 to 6.7] | +3.4 [-0.3 to 8.5] |
| 252 open days | 2 | 35.7 | 37.8 | +2.0 [0.8 to 3.8] | +2.5 [0.7 to 4.0] |

- **At 4 marks a day the curve is nearly flat:** on the 102 days 20.3, 21.9, 22.3, 22.6 with 200, 285, 368 and 438 days. From 7 marks a day on there is no gain either. At 2 a day the surest marks still get a little better, but that is one of five numbers looked at, not one named beforehand.
- **So more days won't bring the next step; new inputs have to.** The rest of the list is still read, but mainly as fresh days to decide later ideas on, and because the joining path shares many of them.
- Version 4 of the shared table (`tornado-tables`) has these 438 days. With pictures and against ProbTor it isn't counted yet.

## Which new input could move it: five candidates

Written 2026-12-25 06:46 UTC, before any of them is loaded or tried. Best chance first.

**Already looked at by others, so not on the list** (no gain, stopped at a gate or not passed): measured wind below 1 km, lightning and cloud tops, debris, a second or an airport radar, nine numbers on the shape of a line, motion and mergers, the storm's own past, radar distance.

| | Input | Which misses it is for | To load, a day | Live delay |
|---|---|---|---|---|
| 1 | **The updraft's ZDR column from MRMS's merged ZDR grids** (large drops lifted above the melting level: area, height, growth), with ZDR near the ground beside it | Far: it sits 4 to 6 km up, which a radar still sees at 150 km, when low rotation is under the beam. Small: it tells a strong updraft from a weak one at the same rotation | 4 levels, about 1 to 1.5 GB, every 5 minutes | 1 to 2 minutes, measured on four days |
| 2 | **Boundaries near the ground from NOAA's quarter-hour analysis** (RTMA-RU, 2.5 km: temperature, dew point, wind): is the storm crossing or following a sharp edge, how cold is the air behind it | Small and in lines: weak rotation that finds turning air at the ground | 4 fields, about 2.3 GB, half with every second file | 14 to 26 minutes after its time, middle 16 to 18, on four days |
| 3 | **The wind along a line as the nearest radar measures it:** jump of the wind across the front edge, strength and place of the jet behind it | In lines. The lines path had wind only from an hourly model and names this as not measured | Lowest velocity scan of the radars near lines; size not measured, some hundreds of MB by estimate, and by far the most work | 2 to 3 minutes by path 1's measurement |
| 4 | **Several HRRR runs instead of one:** do the last four agree on rotating storms and turning air here, and is it rising | Not single storms but quiet days: 52 of 176 wrong marks had neither tornado nor warning near | About 4 times today's air columns, 1 to 2 minutes | As today, an hour or more |
| 5 | **The ground under the path:** height, slope, roughness, water | Small ones, if any | Once, under 1 GB | None |

**What speaks against each.**
1. Path 1's storm-volume work found the column in 61 of 100 pairs at the same chance (99%: 52 to 66), the only one of its ten numbers that also held against storms of the same day. As one of three inputs it gave 8 more right marks where 9 were needed, on the days that had chosen it. So it is open, not proven. The merged grid is coarser than a radar's own scan and may smear small columns.
2. It comes late, and stations are far apart, so narrow edges may be missing. Wind measured at stations and radars has already failed at a gate.
3. Path 1's network sees velocity close to the storm, so part of it is known there. Folded velocities must be put right first.
4. The air is already in the trees, and storms of one day share it: it can hardly choose between two of them.
5. The weakest evidence. **People and roads stay out:** they tell where tornadoes get reported, not where they happen.

**Which days would decide.** Gate for each: at the same chance of this path, does the place with a tornado ahead have the higher number, on the 252 open days already judged on? Only what passes is learned. The count: the 70 days new in version 4 of the table and those of the last 137 that get read, about 205 days that no idea has been judged on here. None of the reserve, none closed. Path 1 found the column on days that are now the reserve, so these are other days.

**What such a count can see.** On try 2's 150 days the 99% range was about 3.6 of 100 to each side at 4 marks a day. With 205 days, many of them quiet, a gain must be near 3 to 4 of 100 to have an even chance at 99.5%. That is more than any single idea has brought since round 10, so a no is likelier than a yes for each. The days also serve one count well, not five: only the best should use them.

## Round 15: the updraft's ZDR column (try 4 of 10), the gate

Written 2026-12-25 07:09 UTC, before any value was put beside a tornado. The loader was tried on two open days (2024-05-08 and 2021-01-28); only the values themselves were looked at.

**The gap:** wrong marks where rotation never touches down, and tornadoes far from a radar or small, whose low rotation says little.

**The number:** `column` in `updraft.py`. Km² within 10 km of the place where ZDR is 1 dB or more above the storm's own middle at that height, with 25 dBZ or more, at the level nearest to 1 km above the melting level (0.3 to 2 km above). As tornado-volume had it, but from MRMS's merged grids, around the rotation itself, and without the correlation coefficient. It is one number; there is no second to pick from.
- **Live:** every file counts from its real upload plus 30 s, at most 15 minutes old. Where the upload time is lost (before March 2023) 180 s are assumed. The melting level comes from MRMS's hourly file (above sea level, checked against HRRR), there about 85 minutes after its hour in the one file looked at; 90 are assumed where the time is lost.

**The gate** (`gate.py`):
- **Days:** the 252 open days that ideas have been judged on here (`updraft-days/gate-1.txt` to `gate-3.txt`). No reserve, compare or closed day; `updraft.py` checks each day against the lists right before its first file. Nothing is counted before all 252 are there.
- **Pairs:** places of version 4 of the shared table with a chance (`blend`) of 0.01 or more. One with a tornado beginning 3 to 30 minutes later, one that isn't right at all, both in the same step of chance (0.3 in the logit) and at the same distance from a radar (under 60, 60 to 120, over 120 km), from any day. Every tornado counts once. Equal values count half.
- **Passed only if all five hold:**
  1. the place with the tornado has the larger column in 55 of 100 pairs or more;
  2. the 99% range (10,000 draws of blocks of 5 days) lies above 50;
  3. 53 or more without the three days with the most tornadoes;
  4. 52 or more in pairs of the same day;
  5. there is a value for 70 of 100 places with a tornado ahead.
- Shown beside it, deciding nothing: 10 minutes or more ahead, the three distances, the change over 10 minutes.
- **What it can see:** made-up numbers on the same pairs come out at 50.8 with no difference, 55.1 at 0.2 standard deviations and 58.8 at 0.3, with 99% ranges of about 2 to each side. Real ones will be wider, because storms of one day are alike.

**A pass allows exactly one count, no more:**
- The trees (idea `few`, four runs) with `column` and `column_old` against the same without them, both learned from the same open days only (no compare days), in the usual folds.
- **Counted once** on the open days no idea here has been judged on: the 70 new in version 4 of the table and those of the last 137 that are read by then. The list is pushed before the first of their files is loaded.
- **The one number:** right of 100 at 4 marks a day. Passed when the 99.5% range is above zero and the middle is above zero without the three biggest days. Above zero only at 90%: a lead, which goes to the joining path as columns.
- **Not passed at the gate:** the idea ends here, no other form of the column is tried, and the 205 days stay unused.

## The join's count, and days for version 2

Written 2026-12-25 07:14 UTC.

- **The join with path 1 didn't pass** (tornado-together, cb45ded8, version 4 of this path's table, 232 shared open days, 2.7 marks a day): both together 43.7 of 100 right, path 1 alone 41.0, +2.7, 90% [0.3 to 4.3], 99% [-1.5 to 5.4]. This path alone 37.2.
- **Version 2 of the join gets one count of its own** on 307 open days never read here (the keeper's `VERSION-2.md` on `tornado-look-test`): the 188 of path 1's counting days that the join hasn't used, and the 119 reserve days never read here. Checked: none closed, compare or off-limits, none among the 438 days learned from.
- `to-read/version-2.txt` holds them in the order they are to be read, drawn by lot (start number 20261225) before the first is read. **Reading hasn't begun;** it waits for the go-ahead of the session that leads this work.
- When it begins: version 4's recipe and folds, learned from the same 438 days; nothing is learned from these days, no outcome on them is looked at, and only places and chances are handed over. They are not days for round 15 or any other idea here.

**Changed on 2026-12-25 07:26 UTC, before any gate day was counted:**
- Of the 307 days only the 188 of path 1's counting days are read now. The 119 reserve days stay unread until the session that leads this work writes again: they can be spent once, and a better joined version may come out of round 15 or of the trial with changed storms.
- The 121 days still on this path's own list (for round 15's count) are paused until the gate is passed.
- Version 4's models are learned again and kept this time (`MODELS` in `learn.py` and `net.py`). `score.py` gives new days their chances; before it scores one it has to give version 4's own chances again on 20 days. The tables of the 188 days are made without the truth (`places.py` with an empty work folder).
- **To settle before the gate is counted:** 37 of its 252 days are also among path 1's 280 counting days. The keeper decides whether they stay in.

**Two changes to round 15's gate, on the keeper's advice, 2026-12-25 07:29 UTC, before any value of the column was put beside a tornado:**
- **Pairs have nearly the same chance:** steps of 0.1 in the logit, no longer 0.3. The chance itself, run through the same pairs, wins 50.7 of 100 [99%: 48.7 to 52.3], 51.0 on the same day, so 50 is nearly the zero. (With steps of 0.3 it was 50.4 here, because every tornado counts once.) The five conditions stay as they were, and the chance's own result is shown beside them.
- **Near the marks:** the same pairs are also counted for chances of 0.11 or more. That is half the level at 4 marks a day (about 0.225 on these days); 407 tornadoes on 100 days, against 1,154 in all. If the column wins under 52 of 100 there, a pass is hardly worth the 205 days, and the keeper is told before any of them is used.
- **Settled:** all 252 days stay in. The 37 that are also among path 1's counting days were used up before.

### Round 15's gate: not passed, the idea ends here

Counted once, 2026-12-25 07:50 UTC, with `gate.py` of 40e16c4e, all 252 days. In full: `results/gate-15.txt`.

| Condition | Asked for | Came out | |
|---|---|---|---|
| Larger column at the tornado's place, of 100 pairs | 55 | 52.4 | no |
| 99% range | above 50 | 49.4 to 55.8 | no |
| Without the three biggest days | 53 | 52.6 | no |
| Pairs of the same day | 52 | 52.8 [49.9 to 56.0] | yes |
| Places with a value | 70 of 100 | 97 | yes |

The chance itself wins 50.7 in the same pairs. 1,121 tornadoes on 138 days.

- **By the rule:** nothing is learned with it, no other form of the column is tried, and the 205 days stay unused. It counts as try 4 of 10.
- **There may be a little in it:** the 90% range is above 50 (50.5 to 54.5), and near the marks (chance of 0.11 or more) it is 53.9 [99%: 50.2 to 58.4]. But by the gate's own trial with made-up numbers 52.4 is what about 0.1 standard deviations look like, too small to show in a count of marks.
- **Far from a radar** (over 120 km), where it was hoped for most, it is 56.5 [99%: 50.0 to 63.5], with 192 tornadoes; under 60 km and at 60 to 120 km 51.6 each. That is one of three distances shown beside the gate, and the ranges overlap, so it proves nothing and isn't followed up here. Fresh days would have to show it, by a rule of its own.
- **Less than tornado-volume saw** (61 of 100, on 350 storms of other days). It read each radar's own scan and the storm's place from the lists. Whether the merged grid's coarseness, the place, the pairs or luck there makes the difference wasn't tested.
- **Not tested:** the column's height, several numbers together, ZDR near the ground, a network on the ZDR picture.
- **Empty values:** 4,636 of 133,862 places. 2,630 of them are from the first 90 minutes after 12 UTC, before the day's first melting level is there; 1,347 because the radars didn't see that height or a file was missing; 659 because no file, or no melting level, was there in time.
- The values for the 252 days are in `updraft/` on `tornado-tables`. Three machines made them; one day made on two of them is the same in every value.

## Version 4's models, kept, and the 188 days begun

2026-12-25 09:51 UTC. Learned again from the same 438 days (20 tree models, 10 networks, 10 curves). On 20 days drawn from version 4's own they give its chances again, farthest apart 2e-12, so they are version 4's. Their hashes: `results/models-4.sha256`; the files themselves (14 MB packed) aren't in git.

Then the reading of the 188 days began (`to-read/version-2.txt` without the reserve, in the drawn order). Their tables are made without the truth. The 119 reserve days stay unread.

## Where this stopped

2026-12-25 15:21 UTC. At rest until the leading session writes again, about December 28.

- **The 188 days** (version 2 of the join): 185 were read when this was written, the last three and the scoring (`score.py`) finish by themselves. **Not checked and not handed over yet.** A script then puts the chances into `version-2-unchecked/` here, only so that they aren't lost with the machine. Nobody should use them before they are checked.
- **To do first afterwards:** check them (all 188 days there, own 12 to 12 UTC day, no truth in the file, places as in version 4: its share of chances over 0.01 and 0.3 a day), then `hand.py <days> <chances> <folder>` into a folder of its own on `tornado-tables` with a list of the days read, and tell the joining session and the keeper. It needs `t` as version 4's `time`, places of 0.01 or more, and days without a place in the list too.
- **The 119 reserve days are unread and stay so** until the leading session has named version 2 in writing.
- **All three ideas that could have changed version 2 are a no:** the ZDR column (round 15), changed storms (`made-up-storms`) and the network that learns from warnings (50.4 of 100 pairs, by the leading session's word). What is left is the rebuilt TORP as a third voice, counted once elsewhere.
- **121 days of the reading list** are unread too. With them and the 70 days new in version 4 there are about 205 days on which no idea here has been judged. 4 of 10 tries are used.
- **Only on this machine:** version 4's models (14 MB; hashes in `results/models-4.sha256`), all fields and tables. If it is gone: about 2 hours to learn the models again once the 438 days are read again, and that takes about 13 hours.

## The 188 days handed over, the 119 ready

2026-12-28 09:24 UTC. The machine still has everything: version 4's models (hashes fit), fields and tables.

- **Checked:** all 188 days there, in their own 12 to 12 UTC day, none of the reserve or of the days learned from, no truth in the tables or the file (0 places marked). Three of version 4's days, made again without the truth, give version 4's chances (farthest apart 5e-13).
- **They are quiet days:** 1.97 places a day with a chance of 0.3 or more, version 4's days with 1 to 3 tornadoes 6.3, without any 0.31. The radar's own numbers show the same (838 places a day with rotation of 8 and more; 1,714 and 787), so it is the weather, not a fault.
- **Handed over:** `version-2-days/` on `tornado-tables` (11743d49), SHA-256 of `places.parquet` 2b7e58cd…5268. The unchecked copy here is gone.
- **The 119 reserve days** begin with one command, `read_new.sh`. It checks the days and the models first and reads nothing without a written release, which it keeps beside the files. Tried on one of the 188 days: the same tables again. **Not started.** About 4 hours by the last pace.

## A stop for days to come

2026-12-28 10:24 UTC. `guard.py` looks whether NOAA's files changed since the models were taught, and gives no chances if so (`README-GUARD.md`, `test_guard.py`, `guard-taught.json`). Real files of HRRR 3, ProbSevere 2 and RRFS are caught. MRMS says nothing about its version, so MRMS v13 is only caught by its values or its form. No try, nothing learned about tornadoes; the values of the 188 days were used once to see how often it stops wrongly, without any outcome.

## Closed folder (2026-12-28)

`public/tornadoes` on main and on batch-twentyseven holds every tornado of NOAA's Storm Events, for the app's pages of past
tornadoes. It is closed to everybody who builds the tornado AI. Leave it out of every search (`git grep ... ':!public/tornadoes'`,
the same for ls, find and rg), don't merge those two branches into this one, don't open the pages. A line seen by accident is
told to the keeper.

## Reading for the radar-only list (2026-12-28 and 29)

Half of the teaching days of RADAR-ONLY.md were read here with path 1's reader: 244 days, 2020-10-15 to 2022-06-01, none left
out, 16.5 hours. Path 1 took the last 87 days of the list. 111 read errors on 35 day files, from single damaged radar files.
Tables without pictures, the measured rotation and the numbers of networks A and W are on `radar-only-data` (5f8c278a8).
No outcome was read. None of the 6 tries left here was used.

## Looked up on paper: does WoFS bring something radar doesn't have? (2026-12-29, no day opened, no try used)

Answer: not usable now, and the published gain near a storm in the first hour is small.

- Live: no open feed found, only the viewer (cbwofs.nssl.noaa.gov). NOAA still calls it a demonstration, run on request, over areas of 900 x 900 km; the change to regular use is aimed at October 2026 to September 2027. Ready 20 to 25 minutes after the start of a run, a run every 30 minutes: 20 to 55 minutes old when used.
- Archive: "available upon request" (Loken 2025, Varga 2026). Search results show files of runs in 2024 on data.nssl.noaa.gov; that host is closed here, so size, years and terms are unknown.
- Loken et al. 2025 (109 picked days, 2019 to 2021; repository.library.noaa.gov/view/noaa/71974): for tornadoes in the first 30 minutes ProbSevere 2 alone beats WoFS alone, both together beat either, WoFS leads from 30 minutes on. That is within 39 km. Within 7.5 km the skill score of both together is about 0.015 in the first 30 minutes and about zero after (read off figure 4).
- Its low-level rotation tracks in the first hour: 46 of 100 found, 45 of 100 false (63 days of 2017 and 2018; noaa/26116).
- New storms are its weak side: found 3 in 10 when they come up 2 to 3 hours after the start, 7 to 9 in 10 when an hour old at the start (noaa/45431).
- RRFS: regular since 2026-11-03, hourly, with subhourly fields, free on AWS (noaa-rrfs-ops-pds, from 2026-08-13): all of it lies in closed days. One run and not 18, so nearer to the HRRR than to WoFS.

## 2026-12-30: 289 older radar days read for RADAR-ONLY.md

No try of this path, and no outcome was read. The frozen reader went over the 289 days of `first-half-2-start.txt` (2015 to 2019-09-25): 446,468 rows, 83,352 of them above the reading border of 0.02049, and of 100 of these 98 had at least one reading from the radar. No day had to be left aside. On one day (2015-05-17) the archive has no radar files at the hours needed, so its 49 rows stay without a reading. The lists, checksums and what was missing by day: `first-2/` on the branch radar-only-data; `teach-pictures-2.parquet` there has the checksums of the pictures of 244 days of `teach` (the pictures, about 960 MB, aren't in git). Six tries are left, and the 205 days are untouched.

## 2026-12-30: versions 1 and 2 at radars that scan lower first

A safety check before the live proof, no try. On the 232 used days neither version is shown to be worse at the low radars than at usual ones of the same region (right marks 44 against 34 and 49 against 36 of 100, found tornadoes 41 against 38 and 35 against 38). A fall of up to 11 (version 1) and 16 of 100 (version 2) in found tornadoes could have been missed. The network's look is about a minute older there. All of it: `LOW-RADARS.md`.

## 2026-12-30: does the radar contradict the record we learn from? Closed

A count only, no try, on the 244 days of `teach`. By one fixed rule 13 of 100 yes answers would change, 8 of 100 when hail and bad data are taken off; the stop was at 10. Nearly all of it is debris where nothing is recorded; starts and places of recorded tornadoes stand in 308 of 316. The first count was void (my places were 6 km off). The rule hardly sees a wrong minute at the right place, so this closes mending the key by radar and doesn't show that the key is right. All of it: `ANSWER-KEY.md`.

## 2026-12-30: chances on 21 reserve days for version 3's package

Asked for by path 1. Version 4's kept models, own folds, tables made anew without the truth, no outcome looked at: `version-3-days-21/` on tornado-tables (11,723 places of 0.01 or more). These 21 were read long ago and stood in versions 1 and 2 of the table; the 119 stay unread.
