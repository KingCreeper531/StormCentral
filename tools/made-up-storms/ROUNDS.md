# Made-up storms: the log

Rules: `RULES.md`. An experiment, not a warning.

## A storm made farther is like one that is farther (2026-12-25 06:29 UTC)
80 storms of the learning days, each seen at once by a radar 30 to 75 km away and by another 95 to 145 km away (`two-radars.txt`). Middle values:

| | near view | made far | really far | made minus real |
|---|---|---|---|---|
| strongest turning, lowest tilt (0.001/s) | 11.1 | 7.6 | 7.1 | +0.14 |
| strongest turning, second tilt | 11.7 | 7.1 | 6.9 | +0.54 |
| share of the square with echo | 0.94 | 0.85 | 0.83 | +0.01 |
| heavy rain, dBZ | 49.6 | 50.5 | 50.0 | +0.22 |

- **Passed.** 0.14 where near and far differ by 3.91: 4 of 100, a quarter was allowed. The number was counted while the rules were being written and seen only after that sentence was; but it was not pushed first, so take that on trust.
- **What it doesn't show:** storm by storm the two agree only loosely (rank correlation 0.37 at the lowest tilt, the near view itself 0.40). In part that is because the two radars look from different sides and up to 2 minutes apart. So the made storms are right as a crowd, not each by itself.

`test_far.py`: on an invented vortex (25 m/s, core of 2.5 km) the strongest turning is 10.4, the wind that was put in gives 10; from the same distance the picture comes back unchanged; at 140 km a core of 5 km keeps 0.98 of its turning and one of 1 km 0.34; the direction of turning stays.

## B. Other versions of a day: no (2026-12-25 06:41 UTC)
Decided by the three conditions in the rules, from file lists and our own logs. Nothing was downloaded, learned or counted.
- **Years.** The reforecast covers 2000 to 2019 (its folder "2020" holds one misplaced run of July 2010). Path 1's and path 2's days begin on 2020-10-14, with ProbSevere's files. Not one day in common. (Its successor, the daily GEFS in `noaa-gefs-pds`, runs from 2017 on and would overlap.)
- **Which model would take it.** The surroundings in our models are the air at one storm at one moment, from ProbSevere and HRRR. Path 2 has asked what that air is worth: nothing clear at 4 marks a day (+0.3, -1.7 to 2.1), +0.8 of 100 at 13 (rounds 3 to 5 there). How unsure a coarser model is about the same air can hardly be worth more than the air itself. That is a reason, not a count.
- **The coming days.** No model of ours learns the storm chance of the coming days. The automatic outlook is a fixed sum on HRRR for the next hours.
- **The label.** A member that differs from what happened has none. To give it the day's own label is to invent one wherever the member is wrong, and those are just the members that would add something.

**What could be learned from it isn't made-up weather:** the reforecast with the *real* reports of 2000 to 2019, for a chance of severe storms two to seven days ahead. The members would be what they are there for, a measure of how sure the forecast is. That would be a new model with new days, for the parent session to want or not. Storm Events of those years were not opened here.

## C. Simulated storms: no, too dear (2026-12-25 06:41 UTC)
CM1 (github.com/NCAR/CM1), its own supercell case, 120 x 120 km, 40 levels, 4 cores with nothing beside it:

| grid | timed | one storm of 2 hours | 60 storms |
|---|---|---|---|
| 1 km | 900 s of weather in 43 s | about 6 minutes | about 6 hours |
| 500 m | 129 s of weather in 80 s (stopped by my own time limit) | about 75 minutes | **about 3 days** |

- **Stopped by the rule** (more than about a day). 60 storms is my guess of the least that is useful: a handful each of wind shear, instability and storm type, because a hundred views of one storm are still one storm.
- **1 km would fit into the day, but isn't worth it.** A model shows nothing truly that is narrower than about six of its squares: 6 km there, 3 km at 500 m. The rotations that count are 1 to 5 km wide. So 1 km would teach what a rotation looks like that is too wide and too weak.
- Extrapolated from the first minutes, when the storm is still small; a grown one takes longer, not less.
- **Not tried:** making radar pictures from the run, a graphics card, a smaller box, storms that others have simulated already and published.

## A. The gate's counting code, tried with invented scores (2026-12-25 06:48 UTC, before any network is learned)
- Idea 6 alone on the 140 days: 199 right marks at 2.7 a day, 86 to come, 98 on the ground, 15 just over. The same as tornado-ahead counted.
- Invented networks that know nothing (as L and W) end at 198 and 197; an invented one that knows a good deal (as M) at 231, and the gate lets it through.
- "Distance to the radar" in the gate's tables is to the nearest radar of the list, whether it was working or not.
- The storm's length is missing for 21 of 100 rows (mostly those with a low chance), so "lone storm" and "line" don't add up to all.
- While learning, storms and distances are read as in `learn.py`: 40 passes, three starts of three networks each. Nothing of this will be changed after the first real score.

## A. Everything is read (2026-12-25 10:35 UTC, before anything is learned)
- 15,061 scans to learn from and 9,037 for the gate, none failed. 8,499 of 8,640 moments can be used, 5,475 of them also from farther away: 1,108 of 1,708 with a tornado to come, 4,367 of 6,791 without.
- **The check against real far radars again,** with the final code (it had been made faster since) and 200 pairs of storms; `two-radars.txt` is this one. Strongest turning at the lowest tilt: near 11.4, made far 7.5, really far 7.2; made minus real +0.09 in the middle (90% -0.38 to 0.57). Storm by storm (rank correlation) 0.45, the near view itself 0.27.
- **A limit of the made storms:** in the learning set they turn more weakly than the really far ones there (9.4 and 10.9 with a tornado to come, 8.3 and 9.7 without). The pairs say that it isn't the picture. It fits with who is on the list at all: a far storm needs strong rotation to get a chance of 0.02, a storm made far was picked when it was near. So M also learns from weak far storms that it will seldom be asked about. The mix was fixed beforehand and stays.

## A. The networks are learned (2026-12-25 15:02 UTC); no score has met an outcome of the gate yet
Lowest loss on the real storms of the fold left out, and the pass it came at. Hashes in `nets.sha256`.

| start, fold left out | M: changed storms | L: trained longer | W: far storms weigh more |
|---|---|---|---|
| 1, 0 | 0.577 (pass 37) | 0.583 (pass 16) | 0.607 (pass 24) |
| 1, 1 | 0.608 (pass 29) | 0.604 (pass 23) | 0.615 (pass 17) |
| 1, 2 | 0.534 (pass 31) | 0.553 (pass 21) | 0.556 (pass 17) |
| 2, 2 | 0.586 (pass 37) | 0.558 (pass 25) | 0.618 (pass 8) |
| 2, 3 | 0.556 (pass 34) | 0.545 (pass 22) | 0.577 (pass 25) |
| 2, 4 | 0.662 (pass 28) | 0.665 (pass 18) | 0.691 (pass 20) |
| 3, 0 | 0.572 (pass 37) | 0.611 (pass 20) | 0.598 (pass 25) |
| 3, 1 | 0.611 (pass 27) | 0.608 (pass 23) | 0.611 (pass 18) |
| 3, 4 | 0.645 (pass 20) | 0.679 (pass 25) | 0.680 (pass 17) |
| **mean** | **0.595** | **0.601** | **0.617** |
