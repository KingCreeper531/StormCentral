# Storm twins: the plan

**Changed on 2026-12-24 after the first count and before any sign was computed: see "The main run" at the end. Where it differs from the text above it, it counts.**

Written 2026-12-24, before any pair was counted by these rules and before any sign was compared between tornado storms and their twins.

**Question.** Two supercells of the same day and the same radar rotate equally strongly, and their rotation changes equally. One makes its first tornado half an hour later, the other makes none. What was different before?

**Marks.** [R]: read in the source. [S]: only a search summary was read. [own]: own arithmetic or choice. No number marked [S] is given here; it may only appear once the paper has been read. If this finds something nobody else reports, the wording is "we found none", never "nobody has".

## Order of work
1. This plan is written down.
2. **Count the pairs** at steps A, B and C. No sign is computed for that.
3. Signs, limits and one main run are frozen and pushed.
4. Open days: signs, controls, balance.
5. Closed days, once.

## Storms
- Strongly rotating supercells since 2013, 25 to 100 km from one shared radar, at least 30 minutes old, no tropical cyclones.
- 50 quiet and 50 tornadic velocity pictures are looked at with the outcome hidden, to count false rotation and wrong storm types.
- The unit for all ranges is the **weather spell**: storm days in a row.
- Any day ever used by this project, or listed in a paper we use, counts as open forever.

## Time
- T is the start of the storm's first tornado: the earlier of the report and the first debris signature. **Zero is T minus 30 minutes.**
- A pair is dropped if either storm shows debris or a very tight couplet in the hour before T.
- The twin gets the same clock time, never its own strongest moment. No tornado and no debris up to 30 minutes after T, and still alive at T.
- Reports belong to a storm's track, not to a circle around it.

## Matching
Exactly equal: day, volume scan, radar, storm type. Then one closeness score of low-level rotation (mean of 4 scans, Level 2), its 30-minute trend, beam height and storm age.

| Step | Closeness | Beam height | Distance between the two |
|---|---|---|---|
| A | 0.2 SD | 200 m | 20 to 100 km |
| B | 0.4 SD | 300 m | 20 to 150 km |
| C | 0.6 SD | 400 m | 20 to 200 km |

The first step with enough pairs is used, chosen while the signs are still hidden. There is no step D. Up to 3 twins for each tornado storm; every comparison counts, none are averaged.

**Balance, checked before any sign:** a second rotation measure that was left out of the matching, missing values, broken tracks, change in distance from the radar from 45 minutes before zero to T, viewing angle, people per km², and whether a tornado warning was in effect at zero.

## Four main signs
Only these decide. Each is one number at zero, from earlier scans only.
1. **Off the predicted path** (tornado storm further to the right): motion over the last 30 minutes by the same automatic tracker, less the motion predicted from HRRR wind 40 to 80 km ahead. Up to 100 km from the radar.
2. **Updraft area** (tornado storm larger): connected area of differential reflectivity (ZDR) of 1 dB or more, 1 km above the freezing level, mean of 3 volumes, both beams within 500 m of that height. 25 to 100 km.
3. **Converging air under the rotation** (tornado storm more): lowest beam, mean convergence along the beam within 2 km of the rotation's centre. Within 60 km; the viewing angle must be balanced.
4. **Upright rotation** (tornado storm smaller offset): distance between the rotation centres nearest to 1 and 4.5 km height, both moved to one time first. Within 80 km.

**Leads, never findings:** a ZDR arc with a gap that is filled with specific differential phase (KDP) above 0.5; low-level spin in HRRR ahead of the storm; crossing an old boundary; the angle from KDP foot to ZDR arc; place in the group; total lightning of the last 20 minutes; contact with another cell (no difference expected).

**Left out:** rotation strength (it is matched), minutes of rotation, rotation coming down, air temperature behind the storm.

## Controls
- **Fake tornadoes, the most important one:** quiet storms only. The "event" is the moment their rotation first reaches the middle value of tornado storms at T, with the same recipe. A sign that is as large here announces stronger rotation, not a tornado.
- **Quiet against quiet:** no difference may appear.
- **Debris after T** must show a difference.
- With and without the rotation match: a sign that changes direction is no finding.
- Twins alive at zero, at T, and at T plus 30 minutes. Difference against the distance between the twins. EF2 and stronger only. Near towns only.
- **When they part:** pairs are matched afresh at 15, 20, 30, 40 and 50 minutes. The parting is the earliest lead at which a sign beats the fake tornadoes.

## What counts as a finding
All of these, on the closed days: p below 0.05 after Holm's correction over the four signs; at least 60 of 100 comparisons won by the tornado storm; the same direction with and without the rotation match; a gap larger than for fake tornadoes, with the range above zero. Ranges come from redrawing whole spells.

**Pairs needed in the closed days** [own], for 80% power in the strictest of four tests, with 1.9 times more for wrong labels and shared days:

| True difference | to beat zero | to beat a fake gap of 0.15 SD |
|---|---|---|
| 0.43 SD | 116 | 328 |
| 0.5 SD | 86 | 210 |
| 0.8 SD | 33 | 61 |

The aim is 210. Below 90 after step C there are no claims, only the count. From 90 to 210 only large differences can be settled.

## Stop when
- false rotation is still 10 points more common in one group after cleaning;
- the balance still shows clear differences after one repair on open days;
- debris after T doesn't show, or quiet storms differ from quiet storms;
- fake and real tornadoes give the same for all four signs on the open days. Then the closed days stay closed, and that is the result;
- nothing passes on the closed days. Then that is published with the largest difference still possible, without a second look.

## Sources
Coffer 2019 (NOAA repository 52891), Coffer 2025 (arXiv 2503.15466), Coffer 2017 (48429), Markowski 2020 (10.1175/MWR-D-20-0076.1), Potvin 2019 (25686), Bunkers 2022 (52735), Healey and Van Den Broeke 2023 (60497), Homeyer 2020 (31667), Van Den Broeke 2021 (10.3390/atmos12050581), Murphy and Homeyer 2023 (NSF 10512811), Nixon 2024 (69378), Fischer, Flournoy and Lyza 2023 (55774), Beveridge 2019. Read in the source [R]: the weather service's quick guide on supercell tornadoes, 2021. The others are not yet confirmed as read here.

## What was done before this plan
- **Days** were split on 2026-12-24 (`split.json`): two thirds open, one third closed, in blocks of five days, without the 200 days on which tornado models are compared. The plan asks for one third open and two thirds closed, by spell. How the two are brought together is written here before any closed day is opened.
- **Tornado records** were read for the open days of 2016 to 2025, as yearly totals and as a list of days.
- **A trial** on 14 open days matched pairs by older rules (other radars allowed, up to 90 minutes apart, no trend). Its balance table showed three values close to signs for those pairs: mid-level shear, width of the couplet, hail size. The measuring code was tried on 11 open storms, 4 of them with a tornado, and its numbers were seen. These 14 days are open forever.
- `pairs.py` still holds the older rules.

## Step 1: the count of strict pairs
On the open days from October 2020 to 2022, with the matching above. All 213 tornado days, 1,515 tornadoes: **step A 0 pairs, step B 2, step C 6.** With rank 3 instead of 5 as "strong": 0, 2 and 9. That is far below 90, so **no claim is made from strict pairs**. Why so few: of 468 first tornadoes of listed rotating storms, 119 storms rotated strongly half an hour before, 61 of these were old enough and at the right distance, and 25 had a strongly rotating quiet storm at the same time on the same radar.

"Closeness" here is the root mean square of the differences in rotation, trend, beam height and age, in standard deviations.

**Counted twice.** After the first full count (0, 2 and 7), still before any sign, a mistake was found in the unfolding of velocities: in weak or noisy echo it could jump several folds, up to impossible 119 m/s (about 3 of 100 scans in one sample, mostly from a few radars). Noisy gates are now left out first, single gates are put back to their neighbours, and a scan with impossible jumps near the rotation counts as missing. The numbers above are from after that.

## The main run: risk sets
Exact twins are too rare, so every tornado storm is compared with all quiet storms that could have made one, and what differs between them is accounted for by calculation (conditional logistic regression).

**A set** is one tornado storm at zero, 30 minutes before its first tornado at T, and all quiet storms of the same day that
- were on the radars within 60 minutes of zero, taken at their qualifying moment nearest to zero;
- rotated strongly in the 30 minutes before (rank 5 or more in the storm lists, or a TVS);
- were 25 to 100 km from a radar and at least 30 minutes old;
- had no debris and no tornado up to 30 minutes after T, and were still alive at T. For a moment after zero, both limits move along with it.

The same radar isn't required. A set only compares within itself, so the day's weather drops out. A quiet storm may stand in several sets; ranges come from redrawing whole spells.

**Accounted for, fixed now:** low-level rotation as a smooth curve (natural cubic spline, 3 degrees of freedom), its 30-minute trend, beam height, storm age, distance to the radar, people per km², and for sign 3 the viewing angle.

**Unchanged:** the four main signs, their directions, Holm's correction, the controls and the stop rules. The fake tornadoes use the same kind of sets and still decide.

**Checks on the calculation**
- Made-up data first, with a known effect and with none: the method must find the first and not the second.
- The second rotation measure (azimuthal shear), which is left out of the model, must show no difference.
- The result must hold with only the sets that have a quiet storm within 0.5 SD of the tornado storm's rotation.

**A finding** needs all of: p below 0.05 after Holm; an odds ratio of at least 1.4 per SD; the same direction with and without the rotation terms; clearly larger than for fake tornadoes.

**Second looks, reported beside it:** loosely matched pairs from any radar and up to 90 minutes apart; storms of rank 3 or more.

**Days.** Open: every free day from October 2020 on, and a third of the spells before. Closed: two thirds of the spells of 2013 to October 2020 (`closed.json`, `closed-spells.txt`). A spell is storm days in a row, with at least 10 reports of hail or thunderstorm wind each; runs of more than 7 days are cut at their quietest day. Two kinds of closed days are marked, and the result is given with and without them: days of which only the list of tornadoes was known, and days on which another project here had read radar close to a tornado.

**Power** is worked out from the open days before anything closed is opened: how many sets, and which odds ratio can be seen in 80 of 100 cases. If only odds ratios above 2 can be seen, that is said before going on.

## The calculation on made-up data, before any real sign (`clogit.py test`)
Made-up signs were put on the real sets known by then (98 tornado storms, 50 spells), drawn up to about 215 sets, 100 rounds each. In them rotation drives both the tornado and the sign.
- **No effect, ideal data:** p below 0.05 in the expected direction in 3 of 100 rounds, below 0.0125 in none. Without the rotation terms a sign that does nothing looks real almost every time.
- **Known effects** of 1.4, 1.7 and 2.0 come back as 1.42, 1.70 and 2.02.
- **The trap:** if rotation is measured with an error of half a standard deviation, a sign that does nothing reaches p below 0.0125 in 22 of 100 rounds, and passes an odds ratio of 1.4 as well in 12. Accounting for rotation is only as good as its measurement. So the fake tornadoes and the second rotation measure decide, not p alone, and the error of the rotation is measured from scan to scan before any sign is computed.
- **What about 215 sets can show** with 80% power in the strictest of four tests: an odds ratio of about 1.5 per SD of the sign, or 1.7 if only 6 of 10 storms are near enough to measure it. This is before the check against fake tornadoes, which needs larger effects.

## Rules added on 2026-12-24 after the made-up data, before any real sign
**A sign counts only if all three hold,** on top of what "A finding" asks for:
1. It holds after correcting for the measured error of the rotation, with the size of the error found from scan to scan.
2. It beats the same calculation on the fake tornadoes.
3. It holds with the second rotation measure in place of the first.

If the measured error is too large for the correction to be trusted, the sign is **"not decidable"**, not "found". What "too large" means is fixed on made-up data, before any sign is computed.

**Reported as well:** the odds ratio with its range without the quiet storms that qualify only after zero, because "alive" and "no tornado" move along with them.

**Said in the result:** the sets hold only storms that are on the radars' storm lists with strong rotation. Most tornadoes are not in them: on the open days loaded so far, 98 tornado storms for 2,630 tornadoes.

## When the correction can be trusted (fixed before the final size of the error is known)
Made-up data, about 215 sets, 100 rounds for each line, the same error on rotation and trend. The numbers are how often a sign that does nothing reaches p below 0.0125 in the expected direction:

| Error | known exactly | taken 30% too small |
|---|---|---|
| 0.3 SD | 0 of 100 | 1 |
| 0.5 SD | 2 | 12 |
| 0.7 SD | 15 | 30 |
| 1.0 SD | 38 | 53 |

The correction (SIMEX) removes the false finds at small errors only. **The rule:** once the errors of rotation and trend are measured, this test is repeated with exactly those sizes, at the high end of what the scans allow, with at least 400 rounds. The correction is trusted only if a sign that does nothing reaches p below 0.0125 in at most 3 of 100 rounds. Otherwise the signs are "not decidable" by this calculation, unless a better measurement of the rotation is found before any sign is computed.

## 100 pictures with the outcome hidden
Verdicts written and pushed (51e206b6) before the key was read:

| | 50 tornado storms | 50 quiet storms |
|---|---|---|
| Rotation in a storm of its own | 21 | 8 |
| Long wind-shift line that only looks like it | 18 | 13 |
| Hardly any rotation, or none | 9 | 25 |
| No usable scan | 2 | 4 |

False rotation is 32 points more common among quiet storms, far above the 10 at which the study stops. So the storms have to be cleaned first. A rule chosen on the verdicts alone, not on the outcome: measured rotation of at least 10 m/s keeps 57 of the 60 storms with rotation or a line, and 4 of the 33 without. It is not used until it has been checked on 100 new pictures, again with the outcome hidden.

## The error of the rotation, measured
From 1,434 storms of the open days, scan to scan, no outcome read: rotation 0.22 to 0.33 SD, its 30-minute trend at most 0.52 SD. An error that all scans of a storm share can't be seen this way. The test on made-up data with 0.33 and 0.52, 1,000 rounds: a sign that does nothing reaches p below 0.0125 in 1.9 of 100 rounds (3 allowed), a true 1.4 comes back as 1.42. So the correction can be trusted **for the storms before cleaning.** Cleaning makes the storms more alike, and the same error becomes a larger share. The test is repeated with the cleaned sets, and only that one counts.

## The rule checked on 100 new pictures: not passed
Only storms with 10 m/s or more, none from the first round, outcome hidden, verdicts pushed (224947e8) before the key was read:

| | 31 tornado storms | 69 quiet storms |
|---|---|---|
| Rotation in a storm of its own | 18 | 13 |
| Long wind-shift line | 12 | 37 |
| Hardly any rotation, or noise at the edge of the echo | 1 | 19 |

False rotation is still 24 points more common among quiet storms (90% range 14 to 35). The limit is 10. **By this plan that is a stop: no sign is computed with this cleaning.** Any further step is decided and written down here before it is taken.

What stays uncertain: one viewer, an AI, one scan of each storm, and only 31 tornado storms, because no more were left on the days loaded so far. That storms of their own are more common among the tornado storms was seen while looking. It is not one of the signs, and it is a reason why the groups aren't alike yet.

## What the cleaned sets could show
Made-up data with the errors measured after cleaning, at their high end. The closed days are taken as 2.24 times the open ones (estimated, not read). No effect: 1,000 rounds; power: 200 rounds, with a fifth of the tornadoes on the wrong storm.

| | 10 m/s or more | also without lines |
|---|---|---|
| Sets in the closed days | about 155 | about 74 |
| Error of rotation / of its trend | 0.57 / 0.56 SD | 0.57 / 0.65 SD |
| A sign that does nothing reaches p below 0.0125 (3 of 100 allowed) | 7.8 | 4.6 |
| Smallest odds ratio per SD of the sign with 80% power | about 1.7 | about 2.3 |
| The same if only 6 of 10 storms are near enough | about 2.1 | about 3.5 |

**In neither version can the correction for the rotation's error be trusted by the rule fixed above**, so any sign would be "not decidable". And the version closest to the question, supercells without lines, could only show effects above 2.
