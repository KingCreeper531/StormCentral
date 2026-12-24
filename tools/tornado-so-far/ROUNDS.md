# What has already happened

An experiment for the tornado AI: does it help to know what this storm and its neighbours have already done? It isn't a warning and never feeds the app's alerts.

Rules: `../tornado-proof/RULES.md` and `GAIN.md`. Never opened here: closed days, off-limits spans, secret blocks, anything from 2026 on, the 200 compare days. The path compared with is path 1's "net-line" (branch `tornado-tables`, `storms/newer-days.parquet`, column `second`).

**One thing in RULES.md is against part A:** "Never warnings, watches, reports or anything written by a person during the event." The session that gave this task asked for reports all the same, to see what they are worth. So everything is also shown without them, and a version with reports can't go to a proof block unless the keeper changes that rule.

## Plan (2026-12-24 22:08 UTC, before any report was joined to a storm or any number compared with a tornado)

### What is measured
All of it only from inside the storm day (from 12 UTC on), because the day before can be a closed one. A row of the table is one storm at one time, `known`.

**A. Reports** (Local Storm Reports, type TORNADO, Iowa Environmental Mesonet). A report counts from the time in the heading of the first product that carried it, plus 2 minutes (corrected at 22:17 UTC, before any use: the archive's `product_id` names the last product a report stood in, often the evening summary, so the raw texts are read). Reports by "NWS Storm Survey" come hours or days later and drop out by that time alone. Not the time of the event, and never Storm Events.
- A1: 1 if a report known by then lies on this storm's track: within 15 km of where the storm was at the report's event time (its own rows of the table; before the first of them moved back with its motion). Event times at most 3 hours back.
- A2, A3, A4: how many reports of the last 3 hours (event time) known by then lie within 50, 100, 200 km of the storm now, as log(1 + n).

**B. Debris** in the lowest scans of the nearest weather radar (Level III: velocity, reflectivity, correlation coefficient). A file counts from its upload plus 40 seconds.
- B1: size (km²) of gates with correlation below 0.80 and reflectivity of 30 dBZ or more within 3 km of the strongest rotation near the storm, only where that rotation is 15 m/s or more; newest scan, at most 12 minutes old. As log(1 + km²).
- B2: highest B1 of the last 30 minutes.

**C. The storm's own past,** and its neighbours', from path 1's chances alone, no person in it.
- C1: minutes since the storm's first row that day (at most 180).
- C2: highest chance of its rows 30 to 120 minutes ago (log odds; nothing there: the lowest).
- C3: how many separate peaks its chance had in the last 2 hours: above 0.10, with a fall to under half between two.
- C4: mean chance of the last 60 minutes, log odds.
- C5: the neighbours: sum over other storms within 200 km of each one's highest chance in the last 2 hours, as log(1 + sum). What A says, without people.

### The gate, on the 140 choosing days (`chosen-140.txt`)
Rows with a chance of 0.03 or more (a mark needs about 0.4 at 2.7 a day and 0.16 at 8). For each of the 11 numbers: of two storms with the same chance (20 steps), one with a tornado and one without, how often does the one with the tornado have the higher value? 0.5 is nothing.

**A number passes** if the 99% range (10,000 draws of blocks of 5 days) lies above 0.5, or all of it below, **and** the middle value stays on that side without the three days with the most tornadoes by at least 0.02. Shown beside it, deciding nothing: only storms whose tornado hasn't begun, rows of any chance.

If none passes, it ends here.

### After the gate
The numbers that pass go into one regression with the log odds of "net-line", learned in path 1's folds, 3 days clear. At most three versions are compared on the 140 days: all that passed; the same without A; the same without A and B. Each is a try. The best at 2.7 marks a day goes on, and the version without A in any case is shown.

**The one number for the count:** right marks at 2.7 a day, the version minus "net-line", both moved by `at_tornado`, on days that chose nothing (the keeper says which). A gain: 99% range above zero, and above zero without the three biggest days. Beside it: early right marks, found, other numbers of marks, the version without A.

**Tries so far: 0 of 10.** The gate's 11 numbers are listed above; they aren't marks and are counted as looks.

## Changed after the keeper's answer (2026-12-24 22:19 UTC, before the gate has run)
- **Days to count on:** the 280 days of `newer-days.parquet` that aren't among the 140. One version, once. The bar is now the **99.5%** range (GAIN.md, "With more than ten sessions"); still above zero without the three biggest days. Above zero at 90% only: a lead, for the joining session.
- **Reports are out of every candidate.** The one version that is counted has no A. A is measured and shown apart, as research: a report says a tornado was seen, and the truth is made from the same reports.
- **C2 to C5 are taken from the first step's chance (`first`),** which knows no day after 2022, instead of from "net-line", in the gate as well. All else about them stays (the peak bound of 0.10 too).
- **The regression is learned anew** in the folds from path 1's own inputs (`first`, ProbTor, the network's values) and the new numbers, not on top of `second`. The old side is the same regression without the new numbers if its inputs are complete, and `second` as it is beside it.
- **Every result is told apart** by `gain.py`: tornado to come, on the ground, just over.
- **Before debris meets a tornado,** B1 is looked at on the choosing days without any tornado, by distance from the radar.

## How late reports come (140 days, `late.py`; 90% ranges)
412 tornado reports were first sent inside their storm day. Half of them were sent 36 minutes or more after the event; 36 of 100 (28 to 42) within 15 minutes, 61 (54 to 67) within an hour. Of 768 tornadoes in Storm Events only 12 of 100 (9 to 16) had a report known within 15 minutes of touchdown, 23 (18 to 27) within an hour, 35 (28 to 42) ever that day; of the 119 of EF2 and stronger 18, 38 and 51. The match is by place (15 km) and time (15 minutes), so it is rough.

**The archive's ready-made table would have misled here:** it names the last product a report stood in. By it the reports that aren't surveys were 330 minutes late in the middle.

## Debris on days without a tornado (48 of the 140 days, before the gate)
Where the rotation is 15 m/s or more, B1 was over 2 km² in 0 to 6 of 100 scans, by distance: none within 20 km, 6 of 100 beyond 125 km. The largest came from far winter storms (2024-01-12) and a hail day (2023-09-10, 17 km²), so far away it isn't clean.

## The gate (2026-12-24 22:30 UTC, `results/gate-140-days.txt`)
36,092 rows with a chance of 0.03 or more, 3,979 right. How often the storm with the tornado has the higher value at the same chance (0.5 is nothing):

| | all, 99% range | without the three biggest days | tornado not begun, 99% range | |
|---|---|---|---|---|
| A1 report on the storm's own track | 0.547 (0.501 to 0.595) | 0.551 | 0.535 (0.490 to 0.581) | passes, just |
| A2 reports within 50 km | 0.527 (0.475 to 0.611) | 0.552 | 0.517 (0.467 to 0.603) | no |
| A3 within 100 km | 0.554 (0.477 to 0.619) | 0.554 | 0.545 (0.469 to 0.611) | no |
| A4 within 200 km | 0.576 (0.450 to 0.665) | 0.554 | 0.571 (0.445 to 0.665) | no |
| **B1 debris, newest scan** | 0.539 (0.517 to 0.553) | 0.533 | **0.502 (0.490 to 0.517)** | passes |
| B2 debris, last 30 minutes | 0.554 (0.498 to 0.589) | 0.550 | 0.522 (0.465 to 0.559) | no, just |
| C1 how long it has rotated | 0.499 (0.448 to 0.542) | 0.513 | 0.531 (0.477 to 0.584) | no |
| C2 highest chance 30 to 120 minutes ago | 0.501 (0.450 to 0.537) | 0.520 | 0.543 (0.479 to 0.588) | no |
| C3 number of peaks | 0.489 (0.436 to 0.532) | 0.492 | 0.505 (0.447 to 0.542) | no |
| C4 mean chance of the last hour | 0.491 (0.427 to 0.539) | 0.505 | 0.531 (0.445 to 0.593) | no |
| C5 the neighbours' chances | 0.509 (0.301 to 0.622) | 0.452 | 0.532 (0.326 to 0.653) | no |

- **The storm's own past says nothing clear beyond its present chance,** nor do its neighbours. The ranges for the neighbours are very wide: a middling effect isn't ruled out.
- **Debris only confirms.** Before the tornado has begun B1 is 0.502.

By the plan two versions are compared on the 140 days: **try 1 "debris"** (path 1's inputs and B1, the only one that can be counted) and **try 2 "report-debris"** (A1 as well, research only). Without A and B nothing is left. There is nothing to choose, so the rule for the count is fixed now: `debris` is counted once on the 280 days of `count-days.txt`, unless it has fewer right marks on the 140 days than the same regression without B1.
**Tries: 2 of 10.**

## The two versions on the 140 days (2026-12-24 22:32 UTC, `results/140-*.txt`)
2.7 marks a day, both moved, against the same regression without new numbers ("plain", 175 right marks; "net-line" as it is has 177, because two of its inputs aren't in the table):

| | right | 90% | 99.5% | without the three biggest days | tornado to come | on the ground | over | early |
|---|---|---|---|---|---|---|---|---|
| debris | +7 | -1 to 15 | -6 to 21 | +7 | +1 | +4 | +2 | -3 |
| report and debris (research) | +13 | 2 to 25 | -4 to 35 | +11 | +4 | +6 | +3 | -2 |

Debris isn't worse than plain, so by the rule it is counted.

## The one count (rule, 2026-12-24 22:32 UTC, before any of the 280 days is looked at)
- **Version:** `debris`, learned in the folds on all 420 days (`chance.py`, inputs `first`, `probtor10`, `net`, `net_max30`, `net_mean30`, `b1_now`), nothing changed.
- **The number:** right marks at 2.7 a day on the 280 days of `count-days.txt`, minus those of "net-line" (`second`), both moved, by `gain.py`. A gain: 99.5% range above zero, and above zero without the three biggest days. At 90% only: a lead.
- **Shown, deciding nothing:** the same against plain (what debris alone does), the kinds of right marks, early ones, found, 5 marks a day, and `report-debris` as research.
- The gain expected from the 140 days (+7) is far smaller than what 280 days can prove (about 37). So a no here means "no large gain".

## The one count: no gain (2026-12-24 22:56 UTC, `results/280-*.txt`)
280 days, 1,080 tornadoes, 2.7 marks a day, everything moved:

| | right | of 100 | to come | on the ground | over | early | found |
|---|---|---|---|---|---|---|---|
| "net-line" | 286 | 37.9 | 139 | 116 | 31 | 42 | 297 |
| plain: its inputs that are in the table, learned anew | 278 | 36.8 | 142 | 105 | 31 | 45 | 294 |
| **debris** | 278 | 36.8 | 141 | 106 | 31 | 43 | 299 |
| report and debris (research) | 273 | 36.1 | 140 | 108 | 25 | 45 | 296 |

- **The number: debris minus "net-line" -8 right marks (99.5% -41 to 15; 90% -26 to 7), without the three biggest days -1.** Not a gain and not a lead.
- **What debris alone does** (against plain): 0 (99.5% -15 to 15; 90% -9 to 9), without the three biggest days -1. The 8 fewer come from the two inputs that aren't in the table (`n_wide`, `n_chip`), not from debris. With this range more than about 15 extra right marks (5 of 100) from debris are unlikely.
- To come -1 (90% -8 to 6), on the ground +1 (-5 to 7), early -2 (-5 to 1). At 5 marks a day -7 (-23 to 7).
- **With reports as well** -5 against plain (90% -16 to 5), to come -2 (-11 to 7). The +13 of the 140 days (90% 2 to 25) didn't repeat. So keeping reports out costs nothing measurable.

**Why so little.** Reports come too late: 12 of 100 tornadoes have one within 15 minutes. Debris shows only once a tornado is on the ground, mostly close to the radar, and there the rotation has already put the storm over the level. What the storm did before is in its present chance.

## Not tried
- Debris from the second tilt, from other radars, or read by a network; other bounds than 0.80 and 30 dBZ; reports of funnel clouds or damage; anything from before 12 UTC of the storm day.
- Trees instead of a regression, and the numbers that missed the gate narrowly (B2, 90% 0.523 to 0.576).
- The day's activity with wide ranges in the gate (A4, C5): 140 days are too few to rule out a middling effect. A3 and A4 hold reports and can't be used anyway.
- The idea was tried only on path 1's storms with "net-line", not on path 2.
- ProbSevere's version since August 2025 has only few of these days.

**Tries: 2 of 10.** The idea stops here.
