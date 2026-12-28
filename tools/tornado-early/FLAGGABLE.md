# Which lost tornadoes could a forecaster have flagged?

For a version 3, asked for by the leading session. Plan, written 2026-12-28 10:25 UTC before anything is counted. No model, no choice by result, only the 232 used days (1,743 tornadoes). Beside `WHERE-LOST.md` here and path 1's `where-lost.md`.

**Lost** means: no right mark of the join (version 2's list) before touchdown, at 2.7 marks a day. Path 1 alone is shown beside it.

**Could it have been flagged?** The first that fits:
1. **It was:** a tornado warning held at the place at touchdown and was out 5 minutes or more before. Apart: "radar indicated", nothing touched down nearby before.
2. **Something was on the screen:** no such warning, but low rotation in MRMS within 7 km of its place reached the level of 1 in 10 ordinary half hours (6.1) in two scans or more, 5 to 30 minutes before.
3. **Nothing stood out** in this rotation, or no radar was near.

**Kind,** one for each, the first that fits. The storm records' own text (written after the event) says the first two and helps with the third: this is for explaining only.
- **tropical:** hurricane, tropical storm or its remnants in the text
- **landspout, waterspout:** those words in the text
- **line:** rain of 40 dBZ in one piece, 100 km or longer and slim, within 10 km; or "QLCS", "squall line", "line of storms", "bow" in the text
- **far:** a single storm more than 100 km from the nearest radar
- **short and weak:** a single storm nearer than that, EF0 or unknown, path under 3 km
- **other single storms**

**Two radars disagree** goes across the kinds: the nearest or the second radar (within 160 km) shows a rotation speed of 18.5 m/s or more within 7 km of the storm in the 30 minutes before, the other one stays 8 m/s or more below its value. From `tornado-far/low-scans.parquet`, only on its 114 days and only where path 1 has a storm.

# The answer (2026-12-28 10:26 UTC)

In full: `results/flaggable.txt`, code: `flaggable.py`. After a first look the word rule for "tropical" was made stricter (it had caught "tropical moisture"); nothing else that matters changed.

**1,412 of 1,743 tornadoes had no right mark of the join before touchdown (212 of them only a late one).**

| Kind | All | Lost | Of the lost: **warned** 5 minutes or more before | **on the screen,** not warned | **nothing** stood out | EF2+ lost (warned) |
|---|---|---|---|---|---|---|
| line | 966 | 779 | 280 = 36 of 100 [32 to 39] | 214 = 27 | 285 = 37 | 94 (39) |
| far, single | 245 | 198 | 73 = 37 [30 to 43] | 37 = 19 | 88 = 44 | 23 (13) |
| other single | 216 | 162 | 52 = 32 [24 to 40] | 52 = 32 | 58 = 36 | 25 (12) |
| short and weak, single | 136 | 114 | 36 = 32 [24 to 39] | 38 = 33 | 40 = 35 | 0 |
| tropical | 102 | 87 | 44 = 51 [36 to 57] | 23 = 26 | 20 = 23 | 14 (10) |
| landspout, waterspout | 78 | 72 | 7 = 10 [5 to 14] | 7 = 10 | 58 = 81 | 2 (0) |
| **all** | 1,743 | 1,412 | **492 = 35** [31 to 38] | **371 = 26** [23 to 29] | **549 = 39** [36 to 43] | 158 (74) |

1. **About a third of the lost ones were flagged by a forecaster in time, and hardly differently by kind.** Leave out those where another tornado had touched down nearby before or the warning said "observed", and 174 are left (12 of 100): these were most likely flagged from the radar and the day alone. That is the honest size of what version 3 could learn from the screen.
2. **Lines hold more than half of the lost ones (55 of 100), but only because more than half of all tornadoes stood on lines.** They are lost no more often than single storms (81 of 100 against 81 and 75).
3. **Landspouts can be written off:** 81 of 100 of the lost had nothing to see in this rotation, forecasters had 1 in 10 too.
4. **Tropical ones were warned most often (51 of 100) and lost most often but for landspouts (85).** But 49 of the 102 are one day, July 8, 2024 (Beryl). Their STP is low (0.32 in the middle) and their rotation isn't weak (10.1), so the air's index may hold the score down there. That is a guess worth one look, not a finding.
5. **Far away:** 44 of 100 of the lost showed nothing. The rest was warned as often as elsewhere.
6. **"On the screen" is cheap:** 1 in 10 ordinary half hours reach that level, over 1,400 a day. These 371 can't simply be had.

**Two radars that disagree** (243 tornadoes on 114 days that both saw at the same time): at 15 of 100 [9 to 18], among the lost 11 [6 to 15], among those found 22 [12 to 30]. So 19 lost tornadoes; at 11 of them the farther radar saw more. Too few to interpret, and tornado-far found no gain in a second radar. No lever.

**Beside path 1's map:** path 1 alone loses 1,457. It says that telling storms apart sooner is the only change worth weeks (at most 28 of 100 tornadoes), and by kind that holds everywhere; this page gives no kind on which to begin first, but one to leave (landspouts).

**What it doesn't show:** what the forecaster really looked at; whether the same storm without a tornado looked alike (two of three warnings here had none); the kinds hang on the records' words. 185 are lines by the text of the whole outbreak only, but with the rain alone the shares are the same (81 lost, 35 warned, 29 on the screen). Warned storms are surveyed more carefully, so "warned" may be somewhat too high.
