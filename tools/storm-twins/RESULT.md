# Storm twins: the result

**A second try, with rotation found by a rule of its own instead of the lists, ended at its first gate on 2026-12-25: `FIRST-STEP-RESULT.md`.**

**Stopped before any sign was looked at.** With the storm lists of the weather radars, storms that rotate equally strongly can't be compared fairly enough to tell why one makes a tornado and the next one doesn't. Three rules written down beforehand said stop.

**We never looked at the four signs** (path, updraft area, converging air, upright rotation). Nothing here says whether they work. The 1,108 closed days are still closed; no storm on them was opened.

## What stopped it
| Rule, set beforehand | Allowed | Found |
|---|---|---|
| Difference in false rotation between the groups, after cleaning | 10 points | 24 points (90% range 14 to 35) |
| A sign that does nothing passes p below 0.0125, after correcting for the rotation's error | 3 of 100 rounds | 7.8 (4.6 without squall lines) |
| Smallest odds ratio that can be seen, version closest to supercells | 2 | about 2.3, or 3.5 if only 6 of 10 storms are near enough |

## 1. Real twins hardly exist
Twins: same day, same radar, same clock, same rotation and trend, similar beam height and age, half an hour before the first tornado. From 213 tornado days of October 2020 to 2022 with 1,515 tornadoes:

| Step | Allowed difference | Pairs |
|---|---|---|
| A | 0.2 SD | 0 |
| B | 0.4 SD | 2 |
| C | 0.6 SD | 6 |

Where they go: 468 first tornadoes of rotating storms on the lists; 119 of those storms rotated strongly half an hour before; 61 were also old enough and 25 to 100 km from a radar; 25 had a strongly rotating quiet storm at the same time on the same radar.

## 2. "Strongly rotating" on the list doesn't mean rotation near the ground
100 velocity pictures of the lowest scan, outcome hidden, verdicts pushed before the key was read:

| Half an hour before | 50 tornado storms | 50 quiet storms |
|---|---|---|
| Rotation in a storm of its own | 21 | 8 |
| Long wind-shift line | 18 | 13 |
| Hardly any rotation near the ground | 9 | 25 |
| No usable scan | 2 | 4 |

- **The lists aren't simply wrong.** They take their rank from several heights. Of the 25 quiet storms, 16 had 10 m/s or more somewhere higher up; of the 9 tornado storms, all 9. Part of that is chance, because the highest of up to a dozen scans counts.
- **A cleaning rule** (10 m/s or more near the ground, chosen on the verdicts alone) didn't make the groups alike. On 100 new pictures, 19 of 69 quiet storms still had hardly any rotation or only noise, and 1 of 31 tornado storms.

## 3. The rotation is measured less well than the comparison needs
From scan to scan, without any outcome: the mean of four scans has an error of 0.22 to 0.33 SD among all storms, its 30-minute trend up to 0.52 SD. After cleaning the storms are more alike and the same error is up to 0.57 and 0.65 SD.

That matters because stronger rotation comes with both tornadoes and most signs. On made-up data, a sign that does nothing looked real in 22 of 100 rounds when the rotation was half an SD off and nothing was done about it.

## What can't be said
- The pictures were judged by one viewer, an AI, not a meteorologist, from one scan for each storm. The second round had only 31 tornado storms.
- The sets hold only storms on the radars' storm lists with strong rotation: 98 tornado storms for 2,630 tornadoes on the days loaded by then.
- The error uses its high end, as the plan said. At its low end the correction might have passed.
- The size of the closed days is an estimate, and the made-up signs depend on rotation in an assumed way.
- Debris, tropical cyclones and people nearby were never checked, because the study stopped before.
- Whether others have published such numbers wasn't searched.

## Mistakes found on the way
- **Velocities unfolded wrongly** in weak or noisy echo, up to impossible 119 m/s. Fixed before any sign; the pairs were counted again (step C went from 7 to 6).
- **A trial by older rules** on 14 days came before the plan. Some values close to signs were seen there; those days are open forever.

## Files
`PLAN.md` has every rule with the time it was fixed. Count: `pool.py`, `count.py`. Sets: `sets.py`. Calculation and made-up data: `clogit.py`. Error of the rotation: `scan_error.py`. Hidden pictures: `blind.py`, `blind-verdicts.txt`, `blind-verdicts-2.txt`. Days: `spells.py`, `closed.py`. The scripts use `../tornado-look` of branch tornado-ai-2. `pairs.py`, `first_look.py`, `follow.py`, `signs.py`, `around.py` and `stations.py` belong to the older design or to the signs; they gave no result.

Data: NOAA Storm Events, NEXRAD Level II; storm lists from the Iowa Environmental Mesonet.
