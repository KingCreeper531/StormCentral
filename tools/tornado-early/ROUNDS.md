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

- **Round 1** beats the plain rule by far. History helps a little, most at many marks a day. Early marks are few: 3.4 of the 17.5.
- **Round 2** loses everywhere, also in early marks. What comes just before and during a tornado teaches the model what matters.
- **Against ProbTor on listed storms**, the bar for every candidate (common judge, 28 compare days, 79 tornadoes, too few to decide): at 132 marks 19 right ones to 23, difference a day -0.16 [-0.55 to 0.16].
- **Rounds 3 and 4** (the base on 100 days: 18.6 and 10.9). The air doesn't help measurably yet. It is the same over a large area for a whole day, so 100 days are a small sample of it. To be looked at again with more days.
- **Learning curve:** still rising from half to all of 100 days. More days are being read.
- **Round 4 against ProbTor on listed storms** (common judge version 2, 40 compare days, 130 tornadoes): right marks 18 to 15 of 79, 31 to 21 of 144, 38 to 33 of 270, 45 to 43 of 450. A day at 144 marks: +0.25 [-0.06 to 0.58], without the biggest day +0.08 [-0.18 to 0.36]. Not a clear lead anywhere. Right marks before a warning or without one: 8 of 32 and 9 of 41 at the middle two.
- **Corrected 2026-12-24:** this comparison and the one of round 1 were first made with the judge's version 1, which let the listed storms count before their list could be read. Round 4 is done again above. Round 1's isn't, so its numbers stay as version 1 gave them.

Next: the same at 200 days.
