# Where does the first storm pop up? The rules

Written on 24 December 2026, before any real storm was looked at. The rain maps were looked at only for how much of the land is wet.

## Data
- **Storm:** NOAA's MRMS radar at the -10°C level (`Reflectivity_-10C`), every 10 minutes from 16 to 02 UTC, every 30 minutes from 12 to 16 UTC. That level avoids insects and ground echoes, and lies high enough that distance from the radar matters less.
- **First storm:** 35 dBZ or more over at least 4 km², nothing of 35 dBZ within 80 km (50 miles) in any scan since 12 UTC, still there 10 minutes later, 40 dBZ or more within 30 minutes. 11 to 19 hours by the sun, May to September, 2021 to 2026, land east of 105°W, at least 10 km from water.
- **Yesterday's rain:** MRMS with gauges (`MultiSensor_QPE` Pass 2), 12 UTC to 06 UTC, average over about 15 km. **Wet** is 5 mm or more, **dry** under 1 mm. Places with 1 mm or more between 06 and 12 UTC are a class of their own: leftover cloud and cold air are likeliest there.
- **Edge:** the outline of the 5 mm area, patches and gaps under about 400 km² left out.
- **Surroundings:** HRRR of 12 UTC (version 4 in all six years), height and land cover from the same model, fronts from the Weather Prediction Center's coded maps.
- One rain day (9 June 2022) is missing at the source.

## Days
918 days in 102 blocks of 9 neighboring days, 6 of each year's 17 blocks closed (seed 20261224): 594 open, 324 closed (`days.csv`). Rain maps of all days are read, because tomorrow's map can fall in the next block; radar and HRRR of closed days aren't touched. Ranges draw whole blocks again. Earlier tests here used some of the same days (58 for the storm outlook, the tornado AI its own list). Those are other questions with other data, so they don't spoil these; the days aren't marked one by one.

## The comparison
Each first storm is compared with 60 random places 25 to 150 km away at the same moment, which also had no storm within 80 km up to then. The result is an odds ratio: 1.20 means a wet place gets the first storm 1.2 times as often as a dry one with the same surroundings. Held equal: how often first storms form at that place on other days (other blocks only), height, hills, forest, crops, city, coast, position in the region, and the morning air above ground (CAPE, CIN, moisture, 850 to 500 mb temperature and wind, cloud).
The temperature and moisture near the ground are left out on purpose, since wet ground acts through them; they come in as a check.

**Main group:** no front within 300 km.

## Fakes
The same calculation on (a) **tomorrow's rain** (12 to 06 UTC starting the next morning) and (b) yesterday's map **moved about 210 km** (130 miles) east, west, north and south, averaged. Tomorrow's rain isn't perfect: today's storm can change tomorrow's a little.

## Four ideas, one main number each
1. **Wet or dry?** Odds ratio wet against dry.
2. **The edge?** Odds ratio within 15 km of the edge against more than 30 km away, wetness held equal.
3. **West and East different?** Ratio of the odds ratio of idea 1 west of 97°W to that east of it.
4. **Beyond HRRR?** HRRR's own forecast from 12 UTC (its storms, instability, moisture, heat, cloud and converging wind) plus the place, with and without the rain map; every block is predicted from the others. Number: how many points the true place climbs in the ranking against its 60 rivals (50 = luck).

## In advance: yes, no, undecided
- **1 and 2, main number:** the odds ratio with yesterday's rain **divided by** the one with tomorrow's. The plain ratio is only shown beside it.
- **1 and 2, yes:** the main number's range leaves out 1, the plain ratio's range leaves out 1 on the same side, **and** the moved map shows less than half the effect. **No:** the main number's whole 95% range lies within 0.80 to 1.25. The text then says "no effect bigger than" the end of the range that's farther from 1, never "no effect": 1.10 can't be ruled out with this data. Anything else: undecided. If yesterday and tomorrow show the same, it's the weather pattern, not the ground.
- **3, main number:** the same division, west against east. **Yes:** its range leaves out 1 and so does the plain one's on the same side. **No** and undecided as in 1 and 2.
- **4, yes:** gain above 0 with its range, at least 0.5 points, and more than the moved maps give. **No:** the upper end is under 1 point.
- All four main numbers share one bar (Holm); West against East counts as one of them.
- Everything is given again without its biggest day.
- What the open days change in these rules is written down below before the closed days are opened.

## Made-up storms first
Real rain maps of the open days, made-up storms (about 4,700), placed about 10 km wrong and with a rain error of about 40%. `scripts/simulate.py`.

| Put in | Wet, yesterday | Wet, tomorrow | Yesterday / tomorrow | Edge, yesterday |
|---|---|---|---|---|
| nothing | 0.96 (0.86 to 1.08); 1.00 (0.86 to 1.14) | 1.04; 1.14 | 0.93; 0.88 | 0.96; 1.10 |
| wet 1.10 | 1.03 (0.92 to 1.15); 1.06 (0.92 to 1.21) | 1.04; 1.16 | 0.99; 0.91 | 0.95; 1.10 |
| wet 1.25 | 1.17 (1.04 to 1.30); 1.15 (0.99 to 1.33) | 1.03; 1.15 | 1.14 (0.99 to 1.30); 1.00 (0.81 to 1.20) | 0.95; 1.12 |
| edge 1.25 | 1.04; 1.07 | 1.05; 1.16 | 0.99; 0.93 | 1.13 (1.01 to 1.27); 1.28 (1.15 to 1.45) |
| only the weather pattern | **1.57 (1.42 to 1.76)** | **1.71 (1.49 to 1.95)** | 0.92 (0.80 to 1.06) | 0.97 |

What this says:
- Errors shrink an effect: 1.25 comes out as about 1.16. With this many storms 1.25 is found sometimes and 1.10 not at all. One or two runs per case, so this is rough.
- A weather pattern alone makes a big false "wet" effect of 1.57. Only the division by tomorrow catches it. **So idea 1 stands or falls with yesterday / tomorrow,** whose range is wider (about 15 to 20% each way).
- The closed days alone, about half as many, will give ranges about 1.35 times as wide.

## Changes and trials on the open days
- 24 December, on the first 42 open days, only counting storms: about 7 first storms a day, not 8, and more than half have a front within 300 km. The main group will have fewer storms than the made-up run, so its ranges will be about 1.5 times as wide. The rule about fronts stays. All days together are given as a check.
- The machinery was tried with a random comparison place playing the storm (`FS_SHUFFLE=1`), not with the real ones.
- 24 December, still before any real result: the main number of ideas 1 to 3 is now yesterday divided by tomorrow, because of the false 1.57 in the made-up run, and the "no" is worded as an upper limit.
- 24 December, all 594 open days, still with random places playing the storm, before any real result. Two faults found and fixed: (1) four storms on the day without a rain map made every range come out empty; (2) the test left the storm's own position in place, so HRRR's score was 56.6 where luck is 50; now 50.5 (49.5 to 51.4). Counted: 4,722 first storms on 572 days, 2,291 of them on 503 days without a front within 300 km. The front maps are missing for 236 storms (5%); these count as "no front".
- New test `FS_RANDOM=1`: fake storms at random places with rivals of their own, because near the coast or 105°W all rivals lie on one side, which could give a storm's place away.
- Two tests of the machinery on all open days, before any real result. (a) 40 runs with a random place playing the storm: ideas 1, 2 and 3 average 1.02, 1.03 and 0.94, and their ranges miss the truth 1, 3 and 2 times in 40 (2 expected). The ranges for the gain in idea 4 missed 20 times in 160 (8 expected), so **they're now drawn 1.4 times as wide**; then 5 in 160. (b) Fake storms at random places with their own rivals, one run: wet 1.14 (0.96 to 1.36), tomorrow 1.04 (0.88 to 1.24), yesterday / tomorrow 1.10 (0.87 to 1.38), edge 0.93 (0.71 to 1.21), all passing for nothing. But the ranking gives them 56.0 (55.1 to 56.9): **luck in idea 4 is about 56, not 50**, because a storm sits in the middle of its rivals. The gain isn't pushed up by that (-0.3).
- 24 December, the real calculation on the open days: `RESULT.md`. It first stopped at idea 4 on a naming bug in the line that widens the range; fixed, ideas 1 to 3 unchanged. No rule for yes or no was changed after seeing the results.

## Final rules for the closed days (324 days, opened once)
1. Same scripts, same settings, same four main numbers, same yes, no and undecided as above. `analyze.py closed` applies them itself and prints the verdict, with the one Holm bar. How often storms form at a place comes from the open days only.
2. Idea 4: the range of the gain is drawn 1.4 times as wide; luck is about 56. "More than the moved maps" means the maps moved east and west.
3. The path was tried once from start to end with fake storms (`FS_RANDOM`) as closed days: undecided, undecided, undecided, no.
4. **Known in advance:** 324 days are few. The main number of idea 1 will have a range of about 1.4 times either way. So a "yes" needs an effect of about 1.4 (about 1.5 to pass Holm), and a "no" is practically out of reach for ideas 1 to 3. "Undecided" is the likeliest verdict there. Idea 4 can still get a "no".
5. So that the work isn't wasted, all 918 days together are given as well, named as "all days, also the ones the rules were made on". Expected range for idea 1: about 1.22 either way. This number never makes a "yes". It only says how big an effect can still be.
6. No second try, no other limits, no other groups. If the download loses days, the number is reported and nothing is replaced.

## After the fresh reader (24 December)
- Their advice: keep the closed days closed, publish ideas 1 to 3 as undecided and idea 4 as "no" from the open days. Followed. **The closed days were never opened;** the rules above weren't used.
- Their main point: today's storm wets its own place, so dividing by tomorrow's rain hides part of a real effect. Measured and tried in a made-up world: `RESULT.md`. `simulate.py` can't show it, because its storms don't wet the ground.
- Front maps repaired, the unknown ones left out: shown beside the first numbers, no verdict changes.
- The number for all 918 days is dropped, since the closed days stay closed.
- Every script now refuses closed days without `OPEN_CLOSED_DAYS.txt`, and no numbers come from a part of them.
- The better question was tried on made-up storms only: too few days, and the fakes miss a weather pattern (`RESULT.md`, last section). Stopped there. A first draft of the trial ranked equal soil values with a fixed random series, which would have favored the storm's place; fixed before any run that counts, one timing run was made with the fixed version.
