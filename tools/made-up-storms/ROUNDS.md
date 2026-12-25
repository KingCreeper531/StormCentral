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

## A. THE GATE (2026-12-25 15:19 UTC): **not passed. The 280 days stay shut**
140 choosing days, 768 tornadoes, 378 marks each (2.7 a day), second step learned in folds. Full printout: `results/gate.txt`.

| right marks | idea 6 alone | **M: changed storms** | L: trained longer | W: far storms weigh more |
|---|---|---|---|---|
| **all (decides)** | **199** | **198** | 197 | 192 |
| **over 80 km from the radar (second number)** | 86 | **86** | 84 | 81 |
| up to 80 km | 113 | 112 | 113 | 111 |
| under 60, 60 to 100, over 100 km | 73, 75, 51 | 72, 74, 52 | 74, 73, 50 | 71, 72, 49 |
| lone storms, lines | 87, 78 | 91, 81 | 93, 80 | 94, 75 |
| best tornado EF0 or unknown, EF1, EF2 and stronger | 25, 59, 115 | 30, 57, 111 | 29, 58, 110 | 28, 55, 109 |
| to come, on the ground, just over | 86, 98, 15 | 91, 89, 18 | 94, 85, 18 | 86, 90, 16 |
| before a warning or without one | 9 | 9 | 9 | 9 |
| all, at 5 marks a day | 278 | 273 | 276 | 276 |

| M minus | all | 90% | 99.5% | without the three biggest days (90%) | over 80 km (90%; 99.5%) | up to 80 km (90%; 99.5%) |
|---|---|---|---|---|---|---|
| idea 6 | **-1** | -13 to 9 | -24 to 15 | +1 (-10 to 10) | **0** (-7 to 6; -13 to 10) | -1 (-8 to 5; -14 to 9) |
| L | +1 | -5 to 7 | -9 to 12 | +2 (-4 to 8) | +2 (-3 to 7; -7 to 12) | -1 (-4 to 2; -7 to 4) |
| W | +6 | 1 to 12 | -2 to 17 | +7 (2 to 13) | +5 (0 to 10; -2 to 15) | +1 (-2 to 4; -4 to 6) |

**By the rule:** 1 (more than idea 6, L and W) no; 2, 3, 4 and 5 yes. All five had to hold.

- **The changed storms do no harm and bring nothing that shows.** Against the same network trained as long without them it is one mark of 378. Start by start M minus L is +6, -2 and +3: luck of the start is as large as the difference.
- **Not where it should have helped either:** 0 beyond 80 km against idea 6, +2 against L. Near storms lose nothing worth the name (-1).
- **At idea 6's chance where marks begin** (0.21 and more) the storm with a tornado to come has the higher score in 60.6 of 100 pairs with M, 62.2 with L, 60.5 with W. The network knows something idea 6 doesn't, as tornado-ahead found; the changed storms add nothing to it.
- **Weighing far storms more is the worst of the three.** That M beats W at 90% only says that W is a bad idea.
- EF0 and unknown +5 against idea 6 (90% 2 to 9) is one of many rows, not named, and L has +4 as well: it comes from the network, not from the changed storms.
- One mark short looks close, but the rule isn't bent for that. A pass would only have opened a count that needs about 37 more right marks; here there are none.

**Why, as far as this shows.** Loss on left-out learning days was 0.595 with and 0.601 without, so there was a little to gain in learning and none of it reached the marks. A copy shows the same 517 tornadoes (of 752) once more, not another one. What tells a rotation that touches down from one that doesn't isn't learned from seeing it worse.

**A guess, not a finding:** the far storms are missed because the beam passes over what matters, and no way of learning brings that back.

### Not tested
- Other mixes: more or fewer changed storms, several copies of each, other distances. Trying them on these 140 days would be picking luck; the mix was fixed for that reason.
- The parts by themselves: farther, missing looks and missing rays were only used together.
- Path 1's TorNet and its second step, and path 2's pictures and trees, with changed storms. Only reasons speak against them (`RULES.md`), no count.
- A larger network, which might use more examples better.
- The 280 days, the compare days, the reserve and the closed days: nothing counted, nothing opened.

**Tries used:** one of ten.

## Would it help elsewhere? (a thought, nothing tested)
**Next-hour radar:** hardly by more pictures. Its log shows that training the network longer made it better at 30 minutes and worse at 60 for ordinary rain, and its truth is the real next hour: a changed storm has no real next hour unless past and future are changed exactly alike. That works for moving a scene or thinning out its scans, and holes in the radar picture could be worth a try because the app meets them live. Turning or mirroring doesn't: `train.py` leaves mirroring out for the same reason as here. A simulated storm would have a true future, but on a smooth model grid, which looks unlike real rain. **Hail and wind AI:** no for the pictures, because it learns from numbers of storm outlines, not from radar pictures (its days are few too: 74 live ones and 126 published ones, by its log). There the plain things count more: reports are missing where nobody lives, and no made-up storm mends that. The tool that is left over is worth more than the training: `far.py` can say how much weaker the same storm looks at each distance, so a measured rotation could be judged by its distance. Path 2 gave its trees the distance and didn't pass (round 14), so that isn't a promise either.
