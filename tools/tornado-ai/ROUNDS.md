# Rounds

Rules: `../tornado-look/v2/RULES.md`. "Folds" are the learning days of October 2020 to December 2022 (656 days), each scored by a model that hasn't learned from it. "Choice days" are version 1's 72 days (70 with ProbSevere files), shown only, not chosen by. Ranges are 90%. ProbTor is counted on the same storms.

**The baseline for every round from the third on is ProbTor at the listed storms:** the highest ProbTor within 10 km of a storm with rotation rank 5 or more or a TVS, as the common judge counts it. On the folds of 2020 to 2022 it has 15.4 of 100 right (13.0 to 17.7) at 21.7 of 100 found and 4.3 marks a day.

**At most 10 more ideas before the first freeze,** written down on 2026-12-24 at 05:55 UTC. Each way of learning, each new input and each way of putting things together counts as one.

**The goal of round 4:** at the same number of marks a day, more right marks before any warning (or without one) than ProbTor at the listed storms (`v2/early.py`). Every round gives that number for both.

**From round 4 on** the way and the level are chosen on the free days that aren't compare days, in folds, and then counted once a round on the 200 compare days.

**Ideas tried so far: 19** (round 1: 7 ways to learn and 2 ways to smooth; round 2: 3 ways to learn and 1 way to smooth; round 3: 5 ways to put things together and 1 way to smooth). One smoke test came before the rules.

## Round 1: ProbSevere's own values, all storms
Seven ways: values now only, with the last 30 minutes, with neighbours and shape, everything together (each as small trees), and logistic regression on the values now and on everything. The chance was also tried as the mean of the last 2 or 3 files. Old surroundings are mapped to ProbSevere 3.0's scale.

Folds, right of 100 at 20 of 100 found:

| | right | range | marks a day | minutes ahead |
|---|---|---|---|---|
| ProbTor | 14.4 | 12.2 to 16.7 | 4.7 | 7.3 |
| trees, values now | 13.1 | 11.3 to 14.9 | 5.3 | 8.9 |
| trees, with time | 14.9 | 12.8 to 17.0 | 4.7 | 7.8 |
| trees, with neighbours and shape | 15.3 | 13.3 to 17.4 | 4.4 | 9.0 |
| trees, everything | 14.8 | 12.7 to 16.9 | 4.8 | 8.8 |
| trees, everything, mean of 3 files | 15.0 | 12.9 to 17.1 | 4.6 | 8.8 |
| regression, values now | 13.7 | 11.3 to 15.9 | 5.0 | 8.5 |
| regression, everything | 15.4 | 13.1 to 17.7 | 4.3 | 8.2 |

Trees with everything against ProbTor at the same number of marks, right marks more a day: at 1.7 marks a day -3% (range of the difference -0.080 to 0.052), at 3 marks +7% (-0.036 to 0.102), at 5 marks +7% (-0.025 to 0.121).

Choice days at 5 marks a day: 10.7 right (6.3 to 14.7) against ProbTor's 10.5 (5.9 to 15.1).

**Result: no.** No clear gain anywhere, every range includes zero. ProbTor already gets nearly everything out of ProbSevere's own numbers, so more of the same is closed.

**What the misses showed:** the place. Of 2,036 tornadoes 1,016 began within 10 km of an outline's middle, and 51 of 100 of those got a high chance. 754 began 10 to 25 km from the nearest middle, and only 9 of 100 of those did. Their nearest outlines are longer (middle value 39 km against 24 km), but only half are over 40 km, so it isn't only a matter of long lines.

 Kept only as the first step that picks out storms for the network.

## Round 2: storms by their rotation, with the values of their outline
Each chain of storm-list cells with rotation rank 3 or more (version 1: 5) is a storm. What is known of it: the cells of the last 30 minutes (rank, TVS, height, echo, range), ProbSevere's values of the outline it sits in or next to, where in that outline it is, other rotating storms nearby. Places come from the radars, not from the outline's middle. From here on the common judge counts.

Folds, 726 days of October 2020 to December 2022, at about 20 of 100 found:

| | right | range | marks a day | minutes ahead | right marks before or without a warning |
|---|---|---|---|---|---|
| ProbTor, all outlines | 6.1 | 5.1 to 7.0 | 10.2 | 1.4 | 94 of 443 |
| ProbTor, listed storms (rank 5+) | 15.4 | 13.0 to 17.7 | 4.3 | 5.7 | 111 of 469 |
| trees, everything | 16.0 | 13.7 to 18.2 | 3.7 | 4.9 | 69 of 425 |
| trees, everything, mean of 3 files | 16.1 | 13.8 to 18.2 | 3.6 | 4.8 | 66 of 416 |
| regression, everything | 13.0 | 11.1 to 14.7 | 5.0 | 4.8 | 96 of 467 |
| trees, storm list alone | 9.4 | 7.7 to 11.0 | 6.3 | 4.8 | 83 of 429 |

For comparison, tornado warnings: 25.9 right (23.9 to 28.0), 38.5 found, 4.2 a day.

At the same number of marks (2.5 a day), right marks more a day: against ProbTor on all outlines 0.134 (0.056 to 0.216), against ProbTor on listed storms -0.015 (-0.096 to 0.056).

**Result:** the better place is worth a lot, the model isn't. ProbTor at the listed storms has the same place and does as well. Not a candidate. Kept as the frame for the network.

First sign for round 3, on the 72 choice days, file by file: among the rows with a look by the network, ProbTor has an average precision of 0.05, with the network's score 0.08 to 0.10.

### How right the surest marks are
ProbTor at the listed storms and round 2's trees (`v2/curve.py`).

Held-out folds, October 2020 to December 2022, where the levels were picked: 726 days, 2187 tornadoes

| level | marks a day (all) | right of 100 | range | found of 100 | EF2+ | minutes ahead | right marks before or without a warning |
|---|---|---|---|---|---|---|---|
| ProbTor 93 | 0.24 (170) | 30.0 | [22.5, 36.9] | 2.8 | 22 of 262 | -0.7 | 5 of 51 |
| ProbTor 91 | 0.54 (386) | 25.9 | [20.4, 30.7] | 5.1 | 42 of 262 | 4.4 | 8 of 100 |
| ProbTor 87 | 1.07 (764) | 23.6 | [19.2, 27.7] | 8.4 | 62 of 262 | 3.4 | 35 of 180 |
| ProbTor 84 | 1.5 (1072) | 22.6 | [19.3, 25.6] | 11.6 | 82 of 262 | 4.3 | 56 of 242 |
| ProbTor 80 | 2.04 (1453) | 21.1 | [18.1, 23.7] | 13.9 | 89 of 262 | 4.3 | 70 of 306 |
| ProbTor 73 | 3.01 (2149) | 17.9 | [15.1, 20.4] | 18.2 | 106 of 262 | 5.3 | 92 of 384 |
| ProbTor 60 | 5.1 (3637) | 14.5 | [12.4, 16.5] | 23.7 | 126 of 262 | 6.3 | 135 of 527 |
| ProbTor 45 | 7.7 (5489) | 11.8 | [10.2, 13.4] | 29.0 | 142 of 262 | 6.4 | 175 of 650 |
| model 0.472 | 0.24 (175) | 33.1 | [24.5, 43.6] | 2.7 | 19 of 262 | -1.7 | 4 of 58 |
| model 0.365 | 0.55 (398) | 28.6 | [23.7, 34.4] | 6.4 | 56 of 262 | 3.9 | 12 of 114 |
| model 0.282 | 1.06 (768) | 24.5 | [20.5, 28.9] | 9.8 | 73 of 262 | 3.9 | 22 of 188 |
| model 0.232 | 1.59 (1153) | 21.2 | [18.0, 24.5] | 12.5 | 88 of 262 | 2.8 | 32 of 244 |
| model 0.204 | 2.0 (1450) | 19.4 | [16.5, 22.7] | 14.1 | 99 of 262 | 3.9 | 40 of 282 |
| model 0.158 | 3.03 (2202) | 17.9 | [15.5, 20.5] | 19.7 | 125 of 262 | 3.9 | 64 of 394 |
| model 0.107 | 5.17 (3753) | 13.7 | [11.9, 15.6] | 24.7 | 149 of 262 | 3.9 | 106 of 516 |
| model 0.0729 | 8.06 (5852) | 10.9 | [9.5, 12.4] | 29.5 | 157 of 262 | 5.6 | 159 of 640 |

The same levels unchanged on the compare days of 2023 to 2025, not used for choosing: 128 days, 551 tornadoes

| level | marks a day (all) | right of 100 | range | found of 100 | EF2+ | minutes ahead | right marks before or without a warning |
|---|---|---|---|---|---|---|---|
| ProbTor 93 | 0.13 (17) | 17.6 | [8.3, 44.4] | 1.1 | 2 of 48 | 0.4 | 0 of 3 |
| ProbTor 91 | 0.66 (85) | 18.8 | [8.6, 36.0] | 3.4 | 4 of 48 | 2.6 | 1 of 16 |
| ProbTor 87 | 1.7 (218) | 16.1 | [9.1, 24.9] | 6.9 | 8 of 48 | 1.6 | 6 of 35 |
| ProbTor 84 | 2.46 (315) | 16.8 | [10.8, 25.5] | 9.1 | 13 of 48 | 0.5 | 9 of 53 |
| ProbTor 80 | 3.21 (411) | 15.3 | [10.3, 21.9] | 12.0 | 16 of 48 | 3.2 | 10 of 63 |
| ProbTor 73 | 4.87 (623) | 13.8 | [9.1, 19.6] | 15.4 | 16 of 48 | 4.6 | 18 of 86 |
| ProbTor 60 | 7.99 (1023) | 12.1 | [8.4, 16.2] | 23.2 | 21 of 48 | 5.6 | 27 of 124 |
| ProbTor 45 | 12.1 (1549) | 11.0 | [7.7, 14.6] | 31.9 | 25 of 48 | 5.6 | 43 of 170 |
| model 0.472 | 0.34 (43) | 30.2 | [11.3, 64.3] | 4.2 | 6 of 48 | 4.8 | 1 of 13 |
| model 0.365 | 0.72 (92) | 30.4 | [17.6, 50.0] | 6.2 | 8 of 48 | 7.0 | 4 of 28 |
| model 0.282 | 1.41 (181) | 26.0 | [18.4, 36.0] | 10.9 | 12 of 48 | 4.7 | 6 of 47 |
| model 0.232 | 2.1 (269) | 24.5 | [18.2, 31.5] | 15.1 | 17 of 48 | 2.1 | 12 of 66 |
| model 0.204 | 2.73 (350) | 23.4 | [17.7, 29.0] | 17.1 | 19 of 48 | 3.1 | 12 of 82 |
| model 0.158 | 3.97 (508) | 19.3 | [14.3, 24.7] | 20.1 | 21 of 48 | 2.6 | 16 of 98 |
| model 0.107 | 6.98 (894) | 15.4 | [11.1, 19.7] | 26.7 | 27 of 48 | 4.2 | 28 of 138 |
| model 0.0729 | 10.97 (1404) | 12.6 | [9.5, 15.7] | 32.3 | 30 of 48 | 5.1 | 38 of 177 |

No level reaches 30 of 100 with any certainty while finding a useful share. ProbTor's levels do worse on the newer days, the trees hold theirs; the ranges are wide.

At equal marks on those 128 newer days the trees do beat the baseline, unlike on the folds of 2020 to 2022: 83 right marks to 55 at 2.75 marks a day (difference a day 0.216, range 0.068 to 0.383), 112 to 87 at 5 a day (0.195, 0.033 to 0.371). Without the biggest day 66 to 44 and 89 to 66 (0.174, 0.048 to 0.310 and 0.185, 0.023 to 0.363). Most of it comes from 2024. Only 20 of the days, with 12 tornadoes, are after the change to ProbSevere 3.0. To be repeated on all free days since 2023.

## Round 3: the TorNet network looks at the picked storms
Round 2's trees (learned on 2020 to 2022 only; there each day by a model that hasn't seen it) pick the storms with a chance of 1% or more. The network looks at them in every volume of the nearest radar, and its map is read at the storm's place. A second small step puts chance and network together, in five folds. The 198 compare days with ProbSevere tables: 70 of 2021 and 2022 (TorNet test days) and 128 of 2023 to 2025, with 702 tornadoes. This is the first round on them, but the best of five ways and its level are picked on the same days, so the numbers are a little too good.

**A leak was found and closed.** At first a storm was also looked at in the gaps between two high chances, which nobody could have known at the time: 10% of the looks on the newer days, 27% on the choice days. The numbers here are without them; it changed little (right at 20 found 27.9 before, 27.8 after).

| 20 or more of 100 found | right | range | found | marks a day | right marks before or without a warning |
|---|---|---|---|---|---|
| ProbTor, listed storms | 11.9 | 8.8 to 15.2 | 21.5 | 6.5 | 32 of 153 |
| first step alone | 15.4 | 11.6 to 19.2 | 23.2 | 5.1 | 30 of 155 |
| chance and network, regression | 27.8 | 21.4 to 35.2 | 22.6 | 2.6 | 19 of 143 |
| network alone on the picked storms | 23.5 | 17.8 to 29.8 | 25.5 | 3.2 | 19 of 150 |
| tornado warnings | 25.4 | 21.3 to 29.0 | 42.3 | 5.4 | |

The regression against the baseline at the same number of marks:

| marks a day | right of 100 | found of 100 | right marks to the baseline's | difference a day | early right marks of 100 |
|---|---|---|---|---|---|
| 0.6 | 39.8 (27.9 to 56.9) | 8.5 | 47 to 18 | 0.055 to 0.247 | 2 of 47 (0 to 9) |
| 1.4 | 32.4 (24.8 to 41.9) | 15.4 | 92 to 43 | 0.121 to 0.392 | 9 of 92 (5 to 17) |
| 2.6 | 27.8 (21.4 to 35.2) | 22.6 | 143 to 79 | 0.195 to 0.474 | 19 of 143 (9 to 20) |

At 2.6 a day it holds without the biggest day (124 to 66), without the three biggest (91 to 50), in 2021 and 2022 (26 to 18), 2023 (23 to 13), 2024 (78 to 39) and early 2025 (16 to 8), each range above zero. Since ProbSevere 3.0 there are 20 days with 12 tornadoes: 5 marks, none right. That says nothing yet, and all of 2026 is like that.

**Result: kept.** First way that gets the four limits of the proof on days it hasn't learned from. But it marks at the time of the tornado (2 minutes ahead in the middle), and 13 of 100 right marks come before or without a warning; the bar for the app is 25.

### Early marks, round 3 against the baseline
| marks a day | early right marks, model to ProbTor | difference a day | early of 100 right marks, model | ProbTor |
|---|---|---|---|---|
| 0.7 | 2 to 3 | -0.021 to 0.015 | 4 (0 to 8) | 11 (2 to 24) |
| 1.4 | 9 to 8 | -0.025 to 0.036 | 10 (5 to 17) | 18 (8 to 34) |
| 2.7 | 23 to 12 | 0.013 to 0.094 | 16 (10 to 23) | 15 (8 to 24) |
| 5 | 35 to 24 | -0.001 to 0.111 | 18 (12 to 25) | 20 (14 to 30) |
| 8 | 44 to 40 | -0.032 to 0.081 | 18 (12 to 25) | 22 (16 to 31) |

At 2.7 a day the goal is met on these days; elsewhere there's no difference to speak of. In all, the network mostly adds marks at storms that already have a warning.

### Times corrected (2026-12-24, 06:05 UTC)
The keeper of the proof found that the baseline "ProbTor, listed storms" had a head start: it counted storms up to 17 minutes before their first scan could be read. The judge's second version fixes it, so **every number against that baseline above is a little unfair to the model**, and its minutes ahead are too good. The tables are made again. Changed on this side at the same time, none of it counted as an idea:
- The storm list counts from 7.5 minutes after its listed minute (7 before).
- A look by the network counts from its Level III uploads and from its last ray plus 15 seconds, as the ray says it itself, then 40 seconds to calculate. In storms the two lowest tilts take about 80 seconds. Looks made before this keep a floor of 2.5 minutes.
- ProbSevere's growth rate goes out: the newer files no longer have it.

### Rounds 2 and 3 counted again (2026-12-24)
With the judge's second version, the corrected times and the model learned again on the corrected tables. These numbers replace the ones above.

**The baseline without its head start, and round 2's trees (796 days of 2020 to 2022, in folds):**

| about 20 of 100 found | right | range | found | marks a day |
|---|---|---|---|---|
| ProbTor, listed storms | 11.5 | 9.9 to 13.1 | 21.4 | 5.8 |
| trees | 16.4 | 14.5 to 18.3 | 20.8 | 3.5 |

At 3.5 marks a day 460 right marks to the baseline's 393 (difference a day 0.025 to 0.153). Round 2 had called this a tie: that was the head start. In early marks the trees are no better here up to 5 a day (62 to 71 at 2.7), only at 8 a day (186 to 133). On the 128 newer days: 76 to 43 at 2.5 a day (0.094 to 0.465), 111 to 79 at 4.8 (0.090 to 0.441).

**Round 3 (the same 198 compare days, 702 tornadoes):**

| about 20 of 100 found | right | range | found | marks a day | right marks before or without a warning |
|---|---|---|---|---|---|
| ProbTor, listed storms | 11.0 | 7.9 to 14.1 | 20.4 | 6.5 | 27 of 142 |
| chance and network, regression | 26.9 | 20.6 to 34.0 | 20.9 (17.1 to 25.0) | 2.5 | 18 of 133 |
| network alone on the picked storms | 24.6 | 18.8 to 31.2 | 26.2 | 3.1 | 21 of 152 |
| tornado warnings | 25.4 | 21.3 to 29.0 | 42.3 | 5.4 | |

| marks a day | right marks, model to baseline | difference a day | early right marks, model to baseline | difference a day | early of 100 right marks, model | baseline |
|---|---|---|---|---|---|---|
| 0.7 | 54 to 18 | 0.078 to 0.298 | 4 to 0 | 0.005 to 0.035 | 7 (2 to 14) | 0 |
| 1.4 | 93 to 34 | 0.165 to 0.421 | 9 to 3 | 0.004 to 0.058 | 10 (5 to 16) | 9 (1 to 19) |
| 2.7 | 143 to 73 | 0.209 to 0.523 | 20 to 8 | 0.018 to 0.104 | 14 (9 to 22) | 12 (6 to 18) |
| 5 | 207 to 121 | 0.260 to 0.607 | 30 to 18 | 0.023 to 0.104 | 15 (11 to 20) | 15 (9 to 24) |
| 8 | 247 to 168 | 0.251 to 0.575 | 41 to 33 | -0.011 to 0.096 | 17 (11 to 23) | 20 (14 to 29) |

(The ranges for all right marks were taken at the nearest counted level: 0.7, 1.4, 2.5, 4.6 and 7.7 a day.)

At 2.5 a day it holds without the biggest day (114 to 52), without the three biggest (82 to 39), in 2021 and 2022 (24 to 13), 2023 (21 to 10), 2024 (74 to 32) and early 2025 (14 to 8), each range above zero. The four limits of the proof still hold. The warnings stay better at their own number of marks (271 right to 208).

**What doesn't change:** the best of five ways and its level were picked on these same days, so all this is a little too good. Since ProbSevere 3.0 there are 20 days with 12 tornadoes: 5 marks, none right. The marks come 1 minute ahead in the middle, and 14 of 100 right marks are early; the bar for the app is 25. The model finds more early marks than the baseline because it finds more of everything, not because its marks are earlier.

**Days without a table:** 13 of the 1,552 free days. The archive's ProbSevere files hold nothing for 2020-11-03, 2020-11-04 and 2021-05-15 to 2021-05-24; on 2020-10-25 no storm was picked. 2021-05-17 and 2021-05-18 are compare days: that's why 198 of the 200 are counted. In the proof, a planned day without ProbSevere needs a rule beforehand.

## Round 4: marks before the warning
**Is there anything to find?** On 726 days of 2020 to 2022 that aren't compare days, 1,012 of 2,227 tornadoes touch down without a warning at their place (69 of them EF2 or stronger). 1,023 have a storm in the tables that could be marked rightly before a warning or without one; in the middle the first such moment is 19 minutes before touchdown. The first step puts 163 of them above the level that about 2.7 storms a day reach. So the storms are mostly there; their chance is too low.

### Ideas 1 and 2: learn towards another goal (not kept)
The first step's trees with the same inputs, in folds on 2020 to 2022, learned towards 1. "right, and no warning yet" (`unwarned.py`; warnings are only in the goal, never an input) and 2. "a tornado in 10 to 30 minutes". Judged on those 726 days, without the network. Early right marks and all right marks at the same number of marks a day:

| marks a day | as before | 1. no warning yet | 2. in 10 to 30 minutes | ProbTor, listed storms |
|---|---|---|---|---|
| 0.7 | 14 of 157 | 17 of 73 | 12 of 102 | 14 of 111 |
| 1.4 | 29 of 247 | 33 of 141 | 36 of 186 | 34 of 193 |
| 2.7 | 59 of 371 | 64 of 241 | 74 of 311 | 69 of 317 |
| 5 | 114 of 515 | 121 of 402 | 107 of 449 | 100 of 440 |
| 8 | 172 of 677 | 155 of 532 | 139 of 596 | 122 of 570 |

Against ProbTor, except at 8 a day (as before, and idea 1) no range is above zero. The share of early marks rises (idea 1: 27 of 100 right ones at 2.7 a day, 21 to 33, before 16), but mostly because a third of the right marks is lost. Another goal alone doesn't put new knowledge in: the inputs don't tell the early storms apart well enough. Both chances may still help as inputs of the second step, beside the network. 2 of at most 10 ideas used.

### State without the closed days, and lead time against the warnings (2026-12-24, 11:05 UTC)
The first step learned again without the 65 closed days of 2020 to 2022 (733 days left); second step and network as in round 3. The same 198 compare days, 702 tornadoes. At 2.5 marks a day 27.4 of 100 right (21.9 to 33.6), 21.4 found (17.7 to 25.3), 30 of 59 EF2 and stronger; 138 right marks to 64 of ProbTor at the listed storms (difference a day 0.225 to 0.550). Early right marks to ProbTor's at the same number of marks: 4 to 0, 9 to 3, 22 to 8, 32 to 18, 42 to 33 at 0.7, 1.4, 2.7, 5 and 8 a day; above zero with the whole range up to 5 a day. Early: 16 of 100 right marks at 2.7 a day (10 to 24). Nothing moved by more than its range.

On the 663 days of 2020 to 2022 outside the count, without the network: 312 right marks to 267 at 2.5 a day (0.013 to 0.128), and no more early marks than ProbTor below 8 a day (52 to 60 at 2.7).

Against the warnings themselves (first right mark of each tornado, counted from 30 minutes before it to 5 minutes after):

| of 100 tornadoes | marks a day | found | found 10 or more minutes ahead | found before touchdown | minutes ahead, middle of those found |
|---|---|---|---|---|---|
| model | 2.5 | 21 (18 to 25) | 5 (4 to 7) | 11 (8 to 13) | -0.2 (-1.9 to 1.1) |
| ProbTor, listed storms | 2.5 | 9 (6 to 13) | 2 (1 to 4) | 5 (3 to 8) | 1.2 (-0.4 to 2.7) |
| model | 5.4 | 31 (26 to 36) | 10 (7 to 12) | 18 (14 to 21) | 1.1 (-0.1 to 3.2) |
| ProbTor, listed storms | 5.4 | 18 (13 to 23) | 6 (3 to 8) | 12 (8 to 16) | 4.5 (1.7 to 5.2) |
| tornado warnings | 5.4 | 42 (37 to 47) | 17 (13 to 20) | 27 (22 to 30) | 5.0 (3.0 to 6.0) |

**The model is behind the warnings, also in time.** At the warnings' own number of marks, 171 tornadoes are found by both; the model is first for 68 of them (40 of 100, 33 to 47), in the middle it's 4 minutes later. 48 tornadoes are found by the model and by no warning mark. So its use can only be beside the warnings, not instead of them.

### Idea 3: the rotation in m/s
A lead from the storm twins' rotation check: the measured rotation of the lowest scans seems to know something ProbTor doesn't use. `turn.py` measures it in the network's own input (two lowest tilts, unfolded): turning, rotation speed, largest jump between neighboring beams, and the correlation coefficient as a check. On an artificial vortex of 25 m/s it reads 23, 22 and 18 m/s at 30, 60 and 100 km, and 9 or less when it turns the other way. To be judged on days outside the count.

**First answer (140 days of 2023 to 2025, 768 tornadoes, none of them compare days; second step learned and judged in folds on them; first step from 2020 to 2022).** Right marks / early right marks at the same number of marks a day:

| marks a day | ProbTor, listed storms | chance + ProbTor (line) | + rotation in m/s (line) | + network (line) | + network (trees) | + network + rotation (trees) |
|---|---|---|---|---|---|---|
| 0.7 | 20 / 1 | 33 / 1 | 49 / 3 | 70 / 0 | 69 / 0 | 70 / 0 |
| 1.4 | 44 / 4 | 63 / 7 | 78 / 5 | 112 / 3 | 115 / 2 | 116 / 0 |
| 2.7 | 85 / 12 | 91 / 11 | 126 / 9 | 158 / 13 | 166 / 11 | 169 / 11 |
| 5 | 122 / 26 | 156 / 25 | 164 / 23 | 218 / 24 | 220 / 27 | 230 / 28 |
| 8 | 151 / 30 | 183 / 33 | 213 / 42 | 259 / 44 | 260 / 35 | 267 / 47 |

- Without the network the measured rotation adds 35 right marks at 2.7 a day (17 to 55), about half of what the network adds (67, 36 to 102). At 5 a day its gain isn't clear (8, -9 to 25).
- Beside the network it adds nothing clear: 3 at 2.7 a day (-9 to 14), 10 at 5 a day (-6 to 30). The network reads the same scans and already has it.
- **No early marks from either.** At 2.7 a day 11 to 13 early right marks with the network, 12 with ProbTor alone. On these days the goal of round 4 is not reached at any number of marks up to 5 a day; the lead in early marks seen on the compare days doesn't show here.

To be repeated once on all newer days outside the count when the network is through.

### The tornadoes we miss: was there anything to see? (rules, written before counting)
Asked for by the final report. A tornado is missed when no mark at the 2.7-a-day level is right about it. Each missed one goes into the first group that fits, looking only at what was there in the 30 minutes before touchdown, at places from which a mark would have been right:
1. no storm in the tables there;
2. a storm, but the nearest radar in use is more than 100 km away (the lowest beam's middle is then about 1.5 km up);
3. a storm, but no scan was looked at (first chance below 0.01, or no usable file);
4. looked at, nothing to see: neither the rotation (the weaker of the two lowest tilts, m/s) nor the network's value reaches the level that only 10 of 100 half hours of storms without any tornado reach;
5. something to see, and no mark: we were silent.

The same count for the tornadoes found, for comparison, and with 5 and 20 of 100 instead of 10. "Nothing to see" means nothing in these two tilts for these two measures; it doesn't prove that nobody could have seen it.

**Counted on the same 140 days** (`missed.py`; 768 tornadoes, 171 found, 597 missed at 2.7 marks a day; to be repeated on the other newer days). By the rules above: no storm in our tables 241 (40 of 100), radar farther than 100 km 123 (21), not looked at 34 (6), nothing to see 97 (16), something to see and silent 102 (17).

**The largest group isn't an answer yet:** "no storm in our tables" only means no cell with rotation rank 3 or a TVS in the radars' storm lists. So, added after that count and only to explain (`blind.py`): the same two scans read at each tornado's own place, moved back with the motion of the nearest storms, for all within 100 km of a radar. All missed tornadoes together:

| level that so many of 100 half hours without a tornado reach | farther than 100 km | nothing to see | something to see, silent | no scan |
|---|---|---|---|---|
| 5 | 213 (36, 31 to 41) | 221 (37, 33 to 43) | 159 (27, 22 to 31) | 4 |
| 10 | 213 (36, 31 to 41) | 150 (25, 22 to 30) | 230 (39, 33 to 43) | 4 |
| 20 | 213 (36, 31 to 41) | 85 (14, 12 to 18) | 295 (49, 44 to 54) | 4 |

Of the 63 missed EF2 and stronger, at 10: 23 far, 10 nothing, 29 something (46 of 100, 34 to 57), 1 no scan. Of the 171 found: 40 far, 9 nothing, 122 something.

- About 6 of 10 missed tornadoes were too far away or showed nothing in the two lowest tilts; about 4 of 10 showed something. How many depends on the level (27 to 49 of 100).
- "Something" doesn't mean it could have been marked: one in ten half hours of storms without a tornado shows as much, and there are far more of those. Nor is every far one invisible: 40 of the found ones were farther than 100 km.
- Reading at the tornado's own place helps: of the 199 missed ones that had been looked at, 146 show something there, but only 102 at the place our tables gave the storm. The reported place is known only afterwards; so this is an upper end.
- **A gap of our own:** 73 of the 148 scanned tornadoes without a storm in our tables did show something. The rule that a storm needs a cell of rank 3 leaves them out before the network can say anything. Worth an idea of its own: let other storms be looked at too, and count what it costs in wrong marks.

### Idea 5: let the network look at more storms (rules, written before the result)
The change over three scans (idea 4) waits. **How the extra storms are picked**, chosen on every fifth of the 2020 to 2022 days outside the count (133 days, 481 tornadoes), by reach and cost only. A tornado is reached when a cell of the list, known by then, could have been marked rightly in the 30 minutes before touchdown:

| cells taken from the radars' storm lists | cells a day | busiest hour, middle day / worst day | tornadoes reached, of 100 |
|---|---|---|---|
| rotation rank 3 or more, or a TVS (now) | 1,864 | 145 / 537 | 56 |
| rank 2 or more | 4,218 | 312 / 858 | 66 |
| **rank 1 or more** | 7,308 | 576 / 1,280 | 70 |
| rank 1, or VIL 20 and 50 dBZ | 9,021 | 643 / 2,060 | 71 |
| rank 1, or 45 dBZ | 24,781 | 1,338 / 7,308 | 75 |
| every cell | 39,911 | 2,392 / 8,679 | 75 |

So size and echo top hardly help: any rotation at all (rank 1) reaches 14 more tornadoes of 100, everything beyond that at most 5 more for 3 to 5 times the cells. Taken: rank 1. A quarter of all tornadoes has no cell in the lists beforehand at all.

**The test.** Storms are linked anew from cells of rank 1 or more; first step learned anew on 2020 to 2022; the network looks where its chance is 0.01 or above, the same bound as now; second step as now. Judged on the same 140 days of 2023 to 2025, in folds, all marks of whole days counted, at the same number of marks a day as now (0.7, 1.4, 2.7, 5, 8). Kept only if at 2.7 marks a day the right marks don't fall, and either right marks or early right marks rise with the whole range above zero there or at 5 a day. Reported with it: scans and looks per hour on the busiest hour of a middle and of the biggest day, and processor time.

**The answer: not kept.** 140 days, 768 tornadoes, right marks / early right marks at the same number of marks a day:

| | 0.7 | 1.4 | 2.7 | 5 | 8 |
|---|---|---|---|---|---|
| ProbTor, listed storms | 20 / 1 | 44 / 4 | 85 / 12 | 122 / 26 | 151 / 30 |
| now (second step "net-line") | 70 / 0 | 112 / 3 | 158 / 13 | 218 / 24 | 259 / 44 |
| more storms | 69 / 2 | 112 / 4 | 166 / 13 | 225 / 21 | 267 / 49 |
| difference, right | -1 (-12 to 10) | +1 (-11 to 14) | +8 (-2 to 20) | +8 (-7 to 25) | +7 (-13 to 28) |
| difference, early | +2 (0 to 6) | +1 (0 to 3) | 0 (-4 to 5) | -3 (-10 to 4) | +5 (-3 to 13) |

The right marks don't fall, but neither right nor early right marks rise with the whole range above zero at 2.7 or 5 a day, so by the rule it goes. Tornadoes found at 2.7 a day: 169 instead of 165 (counted by missed.py). With trees instead of lines ("net") it is the same at 2.7 and 5 a day: right +6 (-4 to 18) and 0 (-12 to 11), early +2 (-3 to 7) and -3 (-10 to 4). There the early marks at 1.4 a day (+6, 2 to 11) and 8 a day (+8, 1 to 17) are above zero, but those places weren't named beforehand, and two of twenty such ranges come out above zero easily by chance. Not used.

The cost would have been small: 21,252 scans instead of 19,251 and 48,151 looks instead of 38,871 on the 140 days; busiest hour of a middle day 18 scans and 35 looks (now 18 and 33), of the worst day 113 and 370 (now 113 and 278); about 2 seconds of one processor core for a scan, roughly read off the run, downloads not counted. That is because the first step still says where to look: the wider list reaches 70 instead of 56 of 100 tornadoes, but the looks grow by only a quarter. Whether a lower bound for looking would do more wasn't tried.

The storms stay as they are (rank 3 or more), and the other newer days are looked at with those.

### From now on (2026-12-24, 19:00 UTC): the common bar, and what is counted on the other newer days
Six sessions build on the same days, so `../tornado-proof/GAIN.md` holds here from now on: one number named beforehand, its 99% range above zero, still above zero without the three biggest days, at most ten tries (four of ours are used: ideas 1, 2, 3 and 5). **The compare days aren't opened here again**; only the session that joins the paths counts on them. That replaces "count once on the compare days" in the plan above. Earlier results at 90% stay as they are written.

**Named before looking: the network on the other newer days.** The days of 2023 to 2025 still without the network's looks (`net2` parts 02 to 05, about 280, none of them a compare day or within two days of an exam day). The version is fixed as it is: first step learned on 2020 to 2022, second step "net-line", learned in the usual folds, 3 days clear, on all of the about 420 days and counted on the new ones only. **The number that counts: right marks at 2.7 marks a day, "net-line" minus "ptor-line"** (the same without the network), 99% range from 10,000 draws of blocks of 5 days, then without the three days with the most tornadoes. Shown beside it, deciding nothing: early right marks, the other numbers of marks, both against ProbTor at the listed storms, tornadoes found. The early lead over ProbTor that the compare days showed is only called real if it shows here by the same bar.

**Late files.** The keeper found 28 ProbSevere files on four dates (2023-05-24, 2024-03-19, 2025-06-27, 2025-10-20) that came 31 to 61 minutes late and had been taken for later copies, as if there after 2 minutes. They are fetched again with their real time; our storms no longer use a file that came more than 30 minutes late (`objects.py`, `most_late`), ProbTor counts from when it came. Six days made again. None is among the 140 days counted for ideas 3 and 5; three are compare days (their counts above were made with the old tables, not counted again here), three wait among the other newer days. Of 565,500 files since 2023, 176 came over a minute after a newer one; the shorter ones among them stay as they are.

### Where in the storm the tornado is (2026-12-24)
The joining session found that our marks do better when they are moved back by 240 seconds of motion, and asked for the cause. **It isn't the clock. The storm list gives the storm's middle, in the rain core, and the tornado is at its rear right.** The checks, none of them with a chance of ours:

| check | behind the place, km | right of it, km |
|---|---|---|
| list's own place, not moved at all, against tornadoes on the ground at the list's minute (1,534 tornadoes) | 4.3 | 3.0 |
| our place moved on, at touchdown to 5 minutes before (2020 to 2022, 1,236) | 3.3 (2.9 to 3.8) | 2.7 (2.3 to 3.1) |
| the same, 25 to 30 minutes before (882) | 2.8 (2.3 to 3.4) | 3.3 (2.7 to 4.0) |
| rotation in the same scan, both lowest tilts 25 m/s or more, near a tornado (210) | 2.8 | 3.3 |

- **A wrong clock would grow with the storm's speed.** It doesn't: behind by 3.7 km at 8 to 12 m/s and by 2.9 km at 25 to 35 m/s. A line through all 2,105 tornadoes gives a fixed 3.4 km (99% range 2.5 to 4.6) and per speed 26 seconds in the other direction (-101 to 15). A storm that leans more when it moves faster could hide a small clock error, so this alone doesn't rule out one of a minute or so.
- **What the time in the list is:** the start of the scan, cut to the whole minute, so on average 30 seconds early; 99.8 of 100 lists belong to a scan within a minute. The middle and high parts of the storm are scanned a minute or two later. Together that can explain one to two minutes at most, not four.
- **The motion** in the lists is about 5% too fast against the next lists of the same storm (16 seconds after 6 minutes, 56 after 18), 2.6% against the tornadoes.
- Nothing is moved twice, and no place belongs to a later scan.
- Four strong tornadoes drawn into their scans show it: the list's place in the core, the tornado at the hook (3 of 4; the fourth is in a line of storms).

**What moving does,** older days (663 of 2020 to 2022, for choosing), first step only, right / early right marks:

| | 0.7 | 1.4 | 2.7 | 5 | 8 |
|---|---|---|---|---|---|
| place as now | 142 / 11 | 223 / 30 | 332 / 52 | 479 / 95 | 617 / 145 |
| 240 seconds back | 170 / 13 | 273 / 29 | 404 / 66 | 560 / 108 | 689 / 151 |
| 3.4 km back | 167 / 12 | 264 / 30 | 390 / 63 | 552 / 97 | 682 / 146 |
| 3 km right | 154 / 13 | 246 / 31 | 372 / 63 | 510 / 104 | 672 / 158 |
| **3.4 km back and 3 km right** | 171 / 14 | 281 / 31 | 421 / 71 | 575 / 110 | 727 / 160 |
| ProbTor, listed storms, as now | 100 / 14 | 173 / 31 | 288 / 60 | 401 / 87 | 527 / 111 |
| ProbTor, listed storms, moved the same way | 149 / 14 | 240 / 36 | 370 / 66 | 499 / 97 | 647 / 127 |

At 2.7 a day the move brings 89 more right marks (99% range 41 to 154) and 18 more early ones (1 to 43). **ProbTor's marks at the listed storms gain as much** (288 to 370), because they use the same places. So this makes marks better, but it isn't a lead over ProbTor: with both moved the first step has 51 more right marks (99% range -16 to 110) and 5 more early ones (-21 to 28). From now on ProbTor is shown with its marks moved as well. (240 seconds and the ranges for several places were looked at here, so only the test below counts. The sizes 3.4 and 3.0 come from the distances to the tornadoes, not from the count of right marks.)

**One place for everyone, so no idea of ours (2026-12-24, 19:30 UTC, before any look at the newer days).** The keeper found the same by itself on 1,049 scans, 5 km behind and 3.7 km to the right, and the common judge (version 4) puts ProbTor at listed storms, TVS and warnings there. Our marks now take the judge's own `at_tornado` with its sizes instead of 3.4 and 3.0 (`report.py`), so everything stands at the same place. A test of the move named here shortly before is withdrawn unlooked: a better place is not a better forecast. By the keeper's count on the 140 days at 2.8 marks a day our kept version has 159 right marks at the list's place and 178 moved, ProbTor 80 and 110: **the lead is 68, not 79 as with both at the list's place by the keeper's count (73 at 2.7 a day in the log above).** All tables above are at the list's place.

**The named test, settled:** on the newer days of `net2` parts 02 to 05, "net-line" minus "ptor-line", right marks at 2.7 a day, **both moved by `at_tornado`**. Everything else as written above.

**Idea 6 (try 5 of 10), rule written at 20:11 UTC, before any result of it and before the named test above has run.** Until now everything measured at a storm is read at the list's place, 6 km from where the tornado usually is, and "right" is learned there too. Now:
- The network's map and the measured rotation (both already stored for every scan) are read at the list's place and also at the judge's place (`at_tornado`, 5 km behind and 3.7 km right); the tables have both.
- "Right" is learned at the judge's place, in the first step (again 2020 to 2022 only) and in the second.
- **Choosing** (line or trees, with or without the rotation, with or without the first step learned anew) happens on the 140 days, by right marks at 2.7 a day; early ones break a tie. Nothing else is tuned.
- **Counting:** the one chosen version once on the newer days of `net2` parts 02 to 05. The number: right marks at 2.7 a day minus those of "net-line" as it is now, both moved, 99% range from 10,000 draws, then without the three biggest days. Early right marks (at 2.7 and 5 a day) are shown beside it, with ProbTor moved: limit 4 wants 10 of 100 right marks early, and 9 of 92 were on the days of the far-storm session.

**Idea 6, the choice (20:31 UTC, before the count).** On the 140 days, all moved by `at_tornado`, right / early right marks:

| | 0.7 | 1.4 | 2.7 | 5 | 8 |
|---|---|---|---|---|---|
| ProbTor, listed storms | 26 / 2 | 57 / 7 | 113 / 18 | 163 / 29 | 215 / 42 |
| "net-line" as it is now | 72 / 0 | 125 / 2 | 177 / 11 | 256 / 30 | 309 / 56 |
| first step as now, both places: line | 74 / 0 | 129 / 2 | 192 / 10 | 252 / 28 | 312 / 52 |
| the same, trees | 76 / 1 | 129 / 0 | 195 / 9 | 263 / 28 | 307 / 41 |
| the same, trees with rotation | 76 / 0 | 136 / 1 | 198 / 12 | 276 / 34 | 314 / 52 |
| first step learned anew, both places: line | 72 / 0 | 127 / 4 | 192 / 10 | 258 / 28 | 304 / 52 |
| the same, trees | 77 / 0 | 129 / 0 | 197 / 11 | 263 / 28 | 302 / 49 |
| **the same, trees with rotation ("2net-turn")** | 76 / 0 | 134 / 1 | 203 / 13 | 279 / 38 | 310 / 53 |

Twelve versions were compared (the four that read only the list's place have 182 to 185 right marks at 2.7, the lines with rotation 184 and 186), so the best one's 26 more right marks are partly luck. By the rule it is **"2net-turn" on the first step learned anew**. It alone is counted, once, on the newer days. Its second step is learned in the usual folds on all of the about 420 days, like the one it is compared with. ProbTor has more early marks than either at 2.7 a day here (18 to 13 and 11).

**Days beside the exam days:** three days instead of two, and only for the model that takes the exam (GAIN.md); the final one may learn from them.

### The other newer days: the named test and idea 6 (2026-12-24, 21:21 UTC)
280 days of 2023 to 2025 (parts 02 to 05), 1,080 tornadoes, everything moved by `at_tornado`. Nothing was chosen on them. A scan at 12 UTC that belongs to two days had been skipped for the second one after a restart (74 of 48,751; `scan.py` repaired); the 55 of these days were read before the count, the 19 among the 140 days are still missing.

Right / early right marks:

| | 0.7 | 1.4 | 2.7 | 5 | 8 |
|---|---|---|---|---|---|
| ProbTor, listed storms | 45 / 8 | 80 / 15 | 143 / 31 | 217 / 44 | 312 / 73 |
| "ptor-line", without the network | 73 / 6 | 128 / 12 | 210 / 32 | 296 / 61 | 383 / 96 |
| **"net-line", the kept version** | 118 / 7 | 188 / 19 | 285 / 41 | 379 / 77 | 457 / 108 |
| idea 6, "2net-turn" | 130 / 12 | 201 / 29 | 287 / 44 | 386 / 93 | 479 / 134 |

**The named test: passed.** The network brings 75 more right marks at 2.7 a day (99% range 24 to 135), without the three biggest days 56 (11 to 109).

**Idea 6: not passed.** The named number, right marks at 2.7 a day against "net-line": +1 (99% range -34 to 34), without the three biggest days +8 (-22 to 38). The 26 more on the 140 days were the luck of the best of twelve. "net-line" stays.

What was not named beforehand, so a lead and no gain: idea 6 has more **early** right marks, at 5 a day +17 (99% range 3 to 33; without the three biggest days 14, 1 to 29), at 8 a day +26 (4 to 52; 26, 9 to 49), at 2.7 only +3 (-10 to 17). On the 140 days it was +8 at 5 a day (90% range 0 to 17). By GAIN.md it may be tried once more, unchanged, on days that weren't looked at for it; there are none left among mine.

**Against ProbTor** ("net-line", shown beside it, not named): 143 more right marks at 2.7 a day (99% range 71 to 231). Early ones: +10 at 2.7 (90% range -3 to 22, not clear), +32 at 5 (99% range 10 to 58; without the three biggest days 27, 6 to 51), +35 at 8 (7 to 64; 26, 1 to 55). So the early lead is there from about 5 marks a day on, and not shown at 2.7.

**The four limits of the proof, on these days** ("net-line" at 2.73 a day, 90% ranges):

| | value | limit |
|---|---|---|
| of 100 marks right | 37.5 (32.7 to 42.2) | 25, low end 18 |
| of 100 tornadoes found | 27.4 (21.7 to 32.7) | 20 |
| of 100 EF2 or stronger found | 63 (80 of 127) | 40 |
| of 100 right marks early | 14.3 (10.3 to 20.2) | 10 |
| more right marks than ProbTor at listed storms | yes, see above | range above zero |

ProbTor at the same number: 18.7 right (15.0 to 23.6), 13.5 found (9.4 to 17.4), 21.5 of its right marks early (14.8 to 30.2; 31 to our 41 in number). The warnings: 6.7 a day, 25.4 right, 47.5 found. ProbTor at all storms and TVS weren't counted again here.

**Since the change of ProbSevere** (2025-08-05) only 37 of the days with 38 tornadoes: 10 right marks to ProbTor's 8 at about 2.6 a day. That says nothing either way. Until there are more such days, the text has to be "compared with the version used until August 2025".

### Second and last look at a lead: early marks with idea 6 (rule, 2026-12-24, 21:23 UTC, before any scan of these days is read)
The keeper allows it on the 140 open days of 2023 to 2025 that lie within two days of an exam day: free, no compare days, never looked at here. They are only counted, nothing is learned from them.
- **The one number:** early right marks at 5 a day, "2net-turn" of idea 6 minus "net-line", both moved by `at_tornado`.
- Both versions unchanged: second steps learned on the 420 days, for each day the fold's model that has learned nothing within 3 days of it.
- It counts if the 90% range (10,000 draws of blocks of 5 days) lies above zero and the middle value stays above zero without the three biggest days.
- This is the last look at it, whatever comes out. It isn't a new idea.
- If it passes, idea 6 is taken for a level of about 5 marks a day only; "net-line" stays at 2.7.

For the hand-over: the exam model also leaves out the days exactly three days from an exam day (54 of the 420).

### Would more days help? (2026-12-24)
Counted on all 420 newer days, right / early right marks at 2.7 a day, "net-line":

| learned on | second step | first step |
|---|---|---|
| an eighth of the days | 468 / 59 and 437 / 46 (52 days, two draws) | 443 / 52 (92 days) |
| a quarter | 459 / 59 and 455 / 48 | 452 / 56 |
| half | 468 / 56 and 463 / 51 | 448 / 54 |
| all | 469 / 54 (420 days) | 469 / 54 (733 days) |

Nearly flat: about 2 of 100 more right marks for a doubling, within the noise. More days of the same inputs won't make this model much better. The network itself is finished and isn't learned here, so nothing is known about its curve.

### The hand-over (prepared, not frozen)
`net-line/` has the models for the exam and for a proof block, the level, `marks.py` and what it takes: `net-line/README.md`. By the parent session no block is spent before the joining session's first count on the shared days.

### The last look at early marks, and a warning about our own numbers (2026-12-25, 00:18 UTC)
**The one number: passed.** 140 days beside the exam days, 391 tornadoes, only counted. Early right marks at 5 a day: idea 6 ("2net-turn") 35, "net-line" 23, ProbTor 15. Difference +12 (90% range 6 to 19), without the three biggest days +12 (6 to 19). With the common `gain.py` 35 to 22, +13 (99.5% range 3 to 25). So by the rule idea 6 is taken for the level of about 5 marks a day; at 2.7 "net-line" stays.

Shown beside it (`gain.py`, "net-line" → idea 6):

| at | right | to come | on the ground | over | early | tornadoes found |
|---|---|---|---|---|---|---|
| 2.7 a day | 55 → 65 | 26 → 35 | 19 → 17 | 10 → 13 | 15 → 21 | 55 → 62 |
| 5 a day | 89 → 99 | 50 → 57 | 22 → 22 | 17 → 20 | 22 → 35 | 89 → 99 |

**The warning.** These 140 days are calmer (2.8 tornadoes a day instead of 3.9, 22 of EF2 or more, none above EF3), and "net-line" is much worse on them. At its fixed strong level (0.2674):

| days | marks a day | right of 100 | found of 100 | EF2+ found | early of 100 right |
|---|---|---|---|---|---|
| the 280 counted before | 2.2 | 41 (36 to 46) | 25 (19 to 30) | 79 of 127 | 14 (10 to 21) |
| these 140 | 1.5 | 17 (13 to 25) | 10 (7 to 13) | 4 of 22 | 22 (10 to 38) |
| **both, 420 days that chose nothing** | 2.0 | 35 (30 to 41) | **20.9 (16.6 to 25.4)** | 83 of 149 | 15 (11 to 21) |

It isn't a fault: ProbTor falls as much (at 2.7 a day from 19 to 7 of 100 right), and the warnings find 33 instead of 48 of 100. But the numbers for the 280 days alone were on the friendly side. **On all 420 days the limit of 20 found is only just met.**

**Which level would pass a proof block?** 3,000 made-up blocks of 170 days, drawn from the 560 open days in blocks of 5; of 100 such blocks so many meet all limits (ProbTor at listed storms only; TVS and ProbTor at all storms not counted here):

| marks a day on these days | "net-line" | idea 6 |
|---|---|---|
| 2.4 (the strong level as it is) | 54 | 62 |
| 2.7 | 69 | 80 |
| 3.0 | 80 (at 2.9) | 90 |
| 3.4 | 82 (at 3.3) | 95 |
| 3.8 | 85 (at 3.7) | 92 |
| 5.0 | 59 | 79 (at 4.8) |

The strong level is too strict: too few tornadoes are found there. About 3.3 to 3.7 marks a day leaves room on both sides. This is a look at the same days that the level would be chosen by, so it is a little too good, and it knows nothing of 2026 or of ProbSevere's new version. The level in `net-line/` isn't changed until the keeper and the parent session have decided.

### The newest months by themselves (2026-12-25, 00:26 UTC)
Asked by the parent session, at the levels as they are (nothing chosen by it). All 560 open days of 2023 to 2025 outside the compare days, 90% ranges, "net-line" at its strong level:

| days | tornadoes | marks a day | right of 100 | found of 100 | ProbTor found, same number of marks | warnings: right, found |
|---|---|---|---|---|---|---|
| **since ProbSevere's new version, 2025-08-06 on (74)** | 72, one EF2+ | 0.26 | 32 (15 to 47), 6 marks | 11 (4 to 15) | 7 | 18, 15 |
| the same months of 2023 and 2024 (153) | 211 | 0.72 | 37 (24 to 47), 41 marks | 21 (12 to 28) | 14 | 32, 36 |
| 2025 before it (104) | 532 | 3.73 | 34 (25 to 41) | 24 (16 to 31) | 14 | 21, 47 |
| January to July 2023 and 2024 (229) | 1,424 | 3.64 | 39 (33 to 44) | 24 (19 to 28) | 13 | 28, 49 |

At the weaker level since the new version: 10 right marks of 59 (17 of 100, 9 to 27), 17 found; idea 6 11 of 46 (24, 12 to 37), 15 found, 8 of the 11 early (net-line 5).

Since the change it finds half as much as in the same months before. But ProbTor (7 for 14) and the warnings (15 for 36) fall by as much, and the warnings don't use ProbSevere, so the autumn of 2025 was hard for everybody. Six right marks can't tell more. **Not shown: that it works as well with the new version. Not shown either: that it works worse.**

### The change over three scans: not started here
Idea 4 is left to others. tornado-scans asked the finished network's inner layer over the last four scans: 49 of 100 pairs, a coin, so nothing is gained by learning its last layers further. tornado-ahead learns a small network of its own on three scans with the question "will one touch down in 3 to 30 minutes", with rotating storms without a tornado as counter-examples. That is the test this log would have proposed next, so it isn't done twice.

### The level moved, and idea 6 as the only model (2026-12-25, 01:03 UTC)
The keeper counted all 560 open days with its own tables (`../tornado-proof/LEDGER.md`, "All open days, and the level before a freeze") and set the rule: the score that meets the four limits most often in made-up blocks of 170 open days, scored in folds. "net-line" 0.20 (73 of 100 blocks from the 420 days that chose nothing, 82 from all 560), idea 6 0.25 (88 and 93). At 2.7 a day on the 420 days idea 6 has 367 right marks to 343, +24 (99.5% range -19 to 68): not shown to be better, nowhere worse. The keeper has nothing against idea 6 as the only model if that is called a choice and not a gain; the parent session decides. Its hand-over is in `both-places/`, prepared, not frozen. `net-line/` stays as it is, with its old level, until then.

### The keeper's check of idea 6 passed (2026-12-25, 01:58 UTC)
From the raw files on the keeper's machine: the three days, all 11,924 rows identical; 40 of the counted days with the fold models, 341 tornadoes: at 0.25 121 right of 334 marks (counted tables 121 of 324), at 0.189 140 of 451 (142 of 448). `both-places/` stays exactly as at commit abc8e29c until the join is counted. What it needs on a server is in `server.md`, outside that folder.

### Storm lists as late as they really were (2026-12-25, 03:33 UTC; no choice made by it)
Every scan's real upload time of the radar's own storm table (NCR) for the 560 open days, 695,440 scans: half within 6.1 minutes of the listed minute, 90 of 100 within 7.6, 99 within 9.3; 11.8 of 100 later than the 7.5 counted so far, 0.3 later than 10. ProbTor at listed storms and TVS get the same times. Idea 6 at 0.25:

| lists known after | marks a day | right | of 100 marks | found of 100 | early | ProbTor right, same number of marks |
|---|---|---|---|---|---|---|
| 7.5 minutes | 3.57 | 667 | 33.4 (29.4 to 37.1) | 30.3 | 116 | 357 |
| **their real time** | 3.65 | 672 | 32.9 (28.9 to 36.6) | 30.6 | 120 | 360 |
| a minute later than that | 3.56 | 659 | 33.1 (29.0 to 36.8) | 30.1 | 114 | 354 |
| three minutes later than that | 3.38 | 640 | 33.9 (29.6 to 37.8) | 29.4 | 102 | 349 |

On the 420 days that chose nothing: 31.1, 30.7, 30.8 and 31.4 of 100 right, 26.9, 27.0, 26.7 and 26.3 found. The real times change next to nothing. Even three minutes more cost only 1 of 100 tornadoes, but 14 of 116 early marks: lateness takes from the lead time first. How much later Iowa State's list is than the radar's file is being measured by tornado-together.

### Version 1 of the candidate is frozen (2026-12-25, 05:26 UTC)
**Iowa State's own delay:** 1,645 lists of one winter night (tornado-together, `tools/tornado-live/try-lists.csv`), read minus the radar's own file: evenly between 0 and 120 seconds, in the middle 58, one of them a second longer. That is the loop asking every 2 minutes; Iowa State adds nothing that can be seen. Counted once more just so, every list from its real upload time to the next round of a loop that asks every 120 seconds (5 seconds after the file at the earliest), idea 6 at 0.25 on the 560 open days: 652 right of 1,982 marks (32.9, 28.8 to 36.8), 30.0 of 100 found, 113 early; ProbTor 357 right. As counted before: 667, 33.4, 30.3, 116. On the 420 days that chose nothing 30.5 right and 26.6 found instead of 31.1 and 26.9. Half a mark in a hundred, under the bar of one or two.

**Frozen on the parent session's word:** `both-places/`, idea 6 alone, every file as the keeper checked it at abc8e29c; only `frozen.json` now says "frozen" instead of "draft". SHA-256 of `frozen.json`: `8557051497ab7ed2eb243f4b9f3fa6863e551d6444d0614406bf54b72d5fd472`. The README in the folder still says "not frozen", because it was checked that way and is part of the checksums. The joined version hasn't been counted; it would be a version of its own. The exam (55 closed days, once) waits for the parent session's word. **From here on nothing in that folder and nothing it runs on changes;** a change is a new version.

### The freeze taken back (2026-12-25, 05:27 UTC)
Commit 78cd3b3c froze the candidate too early: the parent session had corrected its word at 05:05 UTC (the join is counted first, about 07:00 UTC, then the freeze), and the message was read here only after the freeze. The exam was not opened and nothing was counted with it. `both-places/` is exactly as at abc8e29c again, `frozen.json` a draft. **78cd3b3c and its SHA-256 don't count.** Version 1 is frozen after the join's count, with the join if the count says so.

### Version 1 stands (2026-12-25, 05:42 UTC)
The parent session has decided (05:33 UTC): the freeze of 78cd3b3c stands. The very same `frozen.json` is back (SHA-256 `8557051497ab7ed2eb243f4b9f3fa6863e551d6444d0614406bf54b72d5fd472`), every file as in that commit. Version 1 is the fallback and the yardstick: if the join passes its count on the open days, version 2 goes to the exam and version 1 never does; if not, version 1 goes. The exam's one command, its form and a rehearsal on ten open days are in `exam/`.

### The join didn't pass (2026-12-25, 06:55 UTC, counted by tornado-together, cb45ded8 there)
232 open days that both paths share, 2.7 marks a day: idea 6 alone 41.0 of 100 right, path 2 alone 37.2, the joined line 43.7; +2.7 over idea 6 (99% range -1.5 to 5.4). Not above zero, so there is no version 2 from it. **Version 1 stays idea 6 alone, frozen in 78cd3b3c,** and is the one for the exam. The keeper runs that on the parent session's word.

### The exam of version 1: passed (run once by the keeper, 2026-12-25, 07:05 to 07:44 UTC; noted here 07:46 UTC)
**22 right marks to ProbTor's 10.2** at listed storms, 89 marks each, strong level, 55 closed days with 126 tornadoes. A fail would mean something is really wrong, and a pass is what's expected anyway and proves little. The result is in `exam/result-8557051497ab.json`, unchanged from the keeper (SHA-256 416c0aa939f8…), its text on tornado-look-test, `tools/tornado-proof/exam/README.md`.

| | exam | the 420 open days that chose nothing |
|---|---|---|
| marks a day | 1.6 | 2.9 |
| right of 100 | 24.7 (9.1 to 33.3) | 31.1 (27.1 to 35.2) |
| found of 100 | 20.6 (5.3 to 28.8) | 26.9 (22.2 to 31.6) |
| EF2 and stronger found | 9 of 13 | 92 |
| early | 3 of 22 right marks | 76 of 382 |
| warnings, right of 100 | 17.0 | |

**What isn't good:** two of the block's four limits would have been missed (24.7 instead of 25 right with a low end of 9; the range of the lead over ProbTor begins at -0.04 a day). It is late: 13 of the 22 stand while the tornado is on the ground or just over, and in the middle the first right mark comes 4 minutes after touchdown. The warnings have more right ones at the same number of marks, 43 to 35.5.

**Is that worse than expected?** No. Of 4,779 made-up exams of 55 open days with 100 to 155 tornadoes, 32 of 100 have as few right of 100 marks or fewer, 40 of 100 as few found, 13 of 100 as small a share of early ones. Only the warnings were unusually wrong on these days (2 of 100 made-up exams as low): hard days for everybody. So it neither adds to nor takes from what the open days say, about 88 of 100 for a block, and that figure was a little too good from the start.

Nothing is built on these numbers: version and level stay as frozen. The 55 days are used up for this version and small changes of it.

### Where the tornadoes get lost (2026-12-25; plan, result and tables in `where-lost.md`)
232 days that every path has used up, 1,743 tornadoes. Explains only, no gain, nothing changed. Version 1 marks 20 of 100 before touchdown, 15 late, 65 not at all; of EF2 and more 36 before and 34 late. Lost: no column in the two lowest tilts 32, scored low 12, no storm of ours 9, nothing to read 5, kept from the network 4, over the level but not right 3. A column stands 10 minutes or more before in 43 of 100 (version 1 marks 10 so early, the NWS warns of 33), so the scans' 4 to 6 minutes aren't the limit: telling storms apart is. Most to win at most: the same storms, sooner sure (28 of 100), storms the lists don't give (12), what the nearest radar can't see (18).
