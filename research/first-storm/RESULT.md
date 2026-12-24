# Where does the first storm pop up? The result

**Wet ground, dry ground or the edge: undecided. Yesterday's rain map on top of NOAA's morning forecast (HRRR): adds next to nothing.**

This comes from the open days only. **The 324 closed days stayed closed**, see the end.

594 open days, May to September 2021 to 2026, east of 105°W. 4,722 first storms on 572 days; 2,291 of them, on 503 days, had no front within 300 km (the main group). Every range is a 95% range from redrawing blocks of 9 days. 1.00 means no difference. All numbers are in `result_open.json`.

| Idea | Yesterday's rain | Fake: tomorrow's rain | Fake: map moved 130 miles | Main number: yesterday / tomorrow | By the rules |
|---|---|---|---|---|---|
| 1. Wet ground against dry | 1.38 (1.15 to 1.67) | **1.52 (1.28 to 1.81)** | 1.08 (0.98 to 1.17) | **0.90 (0.71 to 1.16)** | undecided |
| 2. Near the edge of the rain | 1.13 (0.91 to 1.41) | 1.00 (0.87 to 1.16) | 1.00 (0.91 to 1.11) | **1.12 (0.85 to 1.43)** | undecided |
| 3. West against east of 97°W | 1.04 (0.68 to 1.56) | 1.26 (0.91 to 1.80) | not averaged | **0.83 (0.49 to 1.42)** | undecided |

| 4. Beyond HRRR: how far the true place climbs among its 60 rivals (points of 100) | |
|---|---|
| HRRR's morning forecast and the place alone (luck is about 56) | 73.1 (72.2 to 74.2) |
| Gain with yesterday's rain, **main number** | **+0.16 (-0.04 to 0.38)**: no, by the rules |
| Gain with tomorrow's rain (fake) | +0.24 (-0.05 to 0.53) |
| Gain with the moved maps (fake, east and west) | +0.01 (-0.19 to 0.22); -0.02 (-0.20 to 0.15) |

## In plain words
- First storms do pop up more often where it rained yesterday: 1.38 times (1.15 to 1.67). But they pop up just as much where it will rain **tomorrow**: 1.52 times (1.28 to 1.81).
- There are two ways to read that, and this test can't tell them apart. Some regions stay stormy for several days, and yesterday's rain only marks them. Or wet ground really helps: then today's storm wets the ground for tomorrow too, and both numbers rise together.
- **So this test can't say how big an effect of wet ground could be.** An earlier version of this page said "29% less to 16% more". That's the range of yesterday divided by tomorrow, not of the ground's effect.
- **Yesterday's rain map adds next to nothing to HRRR's morning forecast:** 0.16 points of 100 (-0.04 to 0.38). That doesn't mean the ground doesn't matter. HRRR starts with its own soil, which may know about that rain already. It wasn't tried on fresh days.

## Dividing by tomorrow: how much does it hide?
A fresh reader raised this. On the open days, 5 mm or more fell at the storm's own place in 26% of cases (24 to 28%), at its rivals in 9% (8 to 11%). In a small made-up world (`scripts/world.py`, mean of 4 runs):

| True effect | Storm wets its place in 26% of cases (as measured) | in 50% | in 90% |
|---|---|---|---|
| none | 1.04 | 1.03 | 1.04 |
| 1.25 | 1.26 | 1.18 | 1.09 |
| 1.60 | 1.52 | 1.34 | 1.14 |
| 2.00 | 1.82 | 1.53 | 1.20 |

So the division is a good guard against a false "yes", but it hides part of a real one. With the measured 26% the loss is fairly small, with more it's big. The world is crude, and a single spot of 5 mm may count the wetting too low. It's no basis for a "no".

## Front maps: a fault of mine, repaired
The archive gives at most 200 bulletins and drops the oldest without a word, so 41 of 90 requests lost their first days. 236 storms had no front map and were counted as "no front": that's 10% of the main group, not the 5% I first gave (5% of all storms). Most were fetched again; 97 storms stay unknown, because replies got lost when a run was stopped and the archive isn't asked twice. With the repaired maps and the unknown ones left out (2,107 storms, 487 days):

| Idea | Main number before | Repaired |
|---|---|---|
| 1. Wet against dry | 0.90 (0.71 to 1.16) | 0.88 (0.69 to 1.13) |
| 2. Edge | 1.12 (0.85 to 1.43) | 1.08 (0.82 to 1.39) |
| 3. West against east | 0.83 (0.49 to 1.42) | 0.87 (0.52 to 1.45) |
| 4. Gain beyond HRRR | +0.16 (-0.04 to 0.38) | +0.12 (-0.09 to 0.33) |

No verdict changes. The tables above and below are the first run, as it was calculated.

## Checks of idea 1 (yesterday; tomorrow; yesterday / tomorrow)
| Check | Yesterday | Tomorrow | Yesterday / tomorrow |
|---|---|---|---|
| All days, fronts too (4,722 storms) | 1.14 (1.01 to 1.29) | 1.27 (1.13 to 1.44) | 0.90 (0.77 to 1.06) |
| Without the biggest day | 1.38 (1.15 to 1.69) | 1.52 (1.28 to 1.82) | 0.91 (0.71 to 1.17) |
| Air left out | 1.40 (1.17 to 1.71) | 1.50 (1.27 to 1.78) | 0.93 (0.74 to 1.19) |
| Air near the ground added | 1.39 (1.16 to 1.69) | 1.52 (1.29 to 1.81) | 0.91 (0.71 to 1.16) |
| Before 14 h by the sun (1,583) | 1.42 (1.16 to 1.75) | 1.44 (1.18 to 1.71) | 0.99 (0.76 to 1.32) |
| 14 to 16 h (516) | 1.13 (0.72 to 1.82) | 1.77 (1.15 to 2.82) | 0.64 (0.38 to 1.13) |
| After 16 h (192) | 1.28 (0.72 to 2.53) | 1.60 (0.86 to 2.83) | 0.80 (0.35 to 1.97) |

- The edge without the biggest day: 1.12 (0.85 to 1.43).
- Rain two days ago, only places dry yesterday: 1.17 (0.94 to 1.47).
- Yesterday against the moved map: 1.28 (1.03 to 1.60). On its own that would have looked like a find. The moved map lies outside the stormy region, so it can't catch this trap; tomorrow's can.

## Not tested
Soil moisture itself (only rain), the ground west of 105°W, places by water, October to April, storms that form near older ones, and whether a storm turns severe. **Nothing here says where no storm will form.** Dry places get first storms too.

## Why the closed days stayed closed
With 324 days a "no" can't come out for ideas 1 to 3, and a "yes" needs an effect far bigger than anything seen here. The verdict was known before opening: undecided three times. So the days are kept for a better question.

## A better question, tried on made-up storms: no, stop here
The idea: HRRR's own soil moisture against its surroundings, instead of one day's rain, with fakes that today's storm can't touch: the soil map of the same date in other years, and of 8 to 24 days before. Goal, set beforehand: a true 1.25 (wettest against driest quarter around the storm) is found at least 8 times in 10.

Tried with real soil maps of the open days and made-up storms that wet the ground themselves (`scripts/soil.py`, `scripts/power.py`, all runs in `power.txt`). "Found" means: the plain number leaves out 1, and so does the number divided by each fake. In brackets the 95% range from the number of runs.

| Days | True 1.25, usual errors | True 1.25, perfect soil map and storm place | **Only a weather pattern, no effect of the ground: false "yes"** |
|---|---|---|---|
| **324 (the closed days)** | **9 in 100** (6 to 14) | 33 in 100 (27 to 40) | **15 in 100** (11 to 21) |
| 594 | 11 in 100 (6 to 19) | not run | not run |
| 918 | 24 in 100 (17 to 33) | 86 in 100 (78 to 91) | **59 in 100** (49 to 68) |
| 1,836 | 42 in 100 (30 to 54) | not run | not run |
| 3,672 | 80 in 100 (65 to 90) | not run | not run |

- **The closed days are far too few.** With usual errors it would take about 3,700 days, 24 summers of May to September. HRRR's version 4 has existed for six.
- **More days wouldn't save it.** If stormy weather just stays in a region for days, these fakes don't notice, and the more days, the surer the wrong "yes". Nothing planted at all gives a false "yes" only 1 time in 100.
- That's the trap in short: a fake close in time gets touched by today's storm, a fake far in time misses the weather pattern. The soil also forgets slowly. Its map is still 0.69 alike after 1 day, 0.42 after 7 and 0.32 after 14 (1 would be the same map), so the earlier map carries part of the real effect too.
- "Usual errors" are assumptions: HRRR's soil about 0.7 like the real one, the storm's place about 10 km off, soil drying by a quarter a day. How much rain a storm leaves was measured only roughly.

**So this isn't pursued. No soil map of a closed day was loaded, and the closed days stay free.** Comparing places on the same day can't answer it with these fakes. It would take something that wets the ground without the weather having a hand in it.
