# Storm twins: the plan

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
