# Do all our extra ideas together help a list that knows only the radar?

Written 2026-12-28 09:21 UTC by the keeper, on the parent session's word, before anything of these days was read. Path 1 builds it, the keeper counts. It runs nowhere and never touches official warnings.

**Why.** Many single ideas came close and fell short alone. Picked together afterwards, they would be the lucky ones. So **all of them go in, the failed ones too,** by a list fixed here, and are judged once on days no idea of ours has seen: 2015 to October 2020. Those days have raw radar, storm lists and NOAA's hourly model, but neither ProbSevere nor MRMS.

**The question:** a plain radar-only list with all these ideas against the same list without them. **Not** the question: is a version good enough. That is for a secret block.

## The two lists
- **Without:** path 1's way without everything from ProbSevere and without the TorNet network. First step: its trees on what the storm lists say about the storm and its last half hour. Second step: the first chance and the rotation of the two lowest tilts, as idea 6 measures it where the tornado usually is (rotation, shear, their change, lowest correlation, distance from the radar). The marks stand at `at_tornado`'s place.
- **With:** the same chance, and in **one learned step** one small weight for each number below. The marks stand where idea 31 says.
- **The step:** a logistic line: log odds of "without" + the sum of weight × number. Each number less its middle, over the distance between its quartiles, cut at 3 either way, both measured on the days that teach. **A missing number is 0,** and nothing says that it is missing, as people steer the radars. Learned towards "a mark begun here would be right". All weights are held small by one common strength (L2 on the sum of the log loss: 10, 100, 1,000 or 10,000), the one with the lowest log loss on left-out folds; if two are level, the stronger.
- **Rows:** where "without" has a quarter of its own level at 2.7 marks a day or more. That border is a number fixed on the teaching days. Below it both lists say the same.
- **When a file counts:** storm lists 7.5 minutes after their minute; a volume from its last used ray + 15 seconds + 40 to calculate. The same for both lists. NOAA's hourly model from its usual hour of upload.

## The ideas, all of them
Measured as in the branch named, nothing tuned again.

| | Number | From | What became of it alone |
|---|---|---|---|
| 1 to 10 | `depth`, `depth_change`, `mid`, `vrot_change`, `tilt`, `column`, `column_change`, `overhang`, `cross`, `top_div` | tornado-volume, `whole.py` | three passed a gate, 8 more right marks where 9 were needed; the column failed a second gate on MRMS |
| 11, 12 | `wide` and its change: size of the rotation | tornado-ahead, TIGHT.md | not shown |
| 13 | growth of the couplet over 20 minutes | tornado-ahead, `tornado-warned/read.py` and `score.py` | not passed |
| 14 | network A, learned from scans towards "touches down in 3 to 30 minutes" | tornado-ahead, `nets2` | gate passed, no better marks |
| 15 | network W, learned from tornado warnings | tornado-ahead, `tornado-warned/nets` | not passed |
| 16, 17 | debris in the lowest scan: now, and the highest of 30 minutes | tornado-so-far, B1 and B2, with the correlation from the raw volume | -8 |
| 18 to 22 | the storm's own past and its neighbours', C1 to C5, from the first chance of "without" | tornado-so-far | nothing clear |
| 23 to 25 | `right`, `along`, `right_more`: how it moves against the others | tornado-moves, `measure.py` | nothing |
| 26, 27 | mean and highest rotation of the last half hour over all weather radars within 160 km (`m_max30`, `h_max30`) | tornado-far | +3 |
| 28 to 30 | km to the second nearest radar; motion toward the nearest one and across | tornado-early, round 14 | +0.3 |
| **31** | **the place:** the mark at the rotation measured in the newest scan | tornado-scans, `place-setting.json` | +17 where 22 were needed |

**Networks A and W** have learned from the teaching days: there each day is scored by the one that hasn't seen it, on the old days by the mean of the five.

**Out, each for a reason that isn't its result:**
- needs MRMS or national pictures: `met`, `meets`, `crowd`, `inflow`, `end` (tornado-moves), the nine numbers about lines, path 2's trees and pictures
- needs satellite, lightning, airport stations or the radars' wind profiles, which can't be had for these years: tornado-sky, tornado-low-wind, airport radars
- has learned from these years: the TorNet network, the forest of the TORP rebuild
- a second way for the same mark, of which only one can hold: its own track, the choice of the neighbour, a stretch instead of a point, a learned shift
- written by people: reports, warnings

**An idea may still fall out only because it can't be calculated,** said by path 1 with the reason **before the first number meets a tornado.** If 26 and 27 cost more than a third of all reading time, they go out too; the 40 days of the trial tell. Afterwards none comes in or goes out.

## Settled with path 1 before anything was counted (2026-12-28 10:49 UTC)
Each point holds for all years, those that teach included, and for both lists.
1. **Velocity is unfolded by the app's own way for one tilt** (`unfoldSweep`, tornado-scans/UNFOLD.md). NOAA's unfolded files aren't public before March 31, 2020. About a quarter of the rotations of 25 m/s and more come out more than a fifth different from NOAA's, mostly weaker.
2. **The melting level** (numbers 6 and 7) is the height at which the hourly model's temperature crosses 0 °C, going down from 500 mb: on a straight line between the levels 500, 700, 850 and 1,000 mb, from `TMP` and `HGT`. Those fields are in the files of 2015 as of today; the model's own melting level only since September 2016. Before it is used, path 1 tells how far it lies from the model's own on the teaching days. If that is more than 300 m in the middle, numbers 6 and 7 are left missing where the model's own is missing. *Path 1's answer (2026-12-28 10:50 UTC): 65 m in the middle, 222 m at the 90% mark, no lean to either side, on 12,431 places of 46 teaching days. So it is used for all years.*
3. **Rows:** one every even minute for each listed storm, as there is no ProbSevere file to go by.
4. **Network A** gets the first chance of "without" translated to the scale it learned with: the chance that has the same rank among version 1's first chances on the teaching days. One table, made there without any outcome, as in tornado-ahead's gate. Network W needs nothing.
5. **Numbers 26 and 27** use the first low scan of each volume only.
6. **Without a second tilt near 0.9 degrees** a scan gives no rotation, as in version 1. That is so for both lists.
7. **Locks:** path 1's reader refuses the held days, and any tornado record outside `teach`. Older scripts of path 1 had loaded the whole Storm Events file of 2020 for the days after October 14; the earlier rows were dropped by date, unseen.
8. **"Without" knows nothing of the air.** So a win here can come from things that version 3 already has from ProbSevere, MRMS or TorNet. None of the 31 ideas is a plain value of the air. If one is ever judged on old days, both lists get the plain values first.
9. **What is read is fixed by the first step alone** (path 1's question, 2026-12-28 11:44 UTC; answered 11:46 UTC, before anything but the trial was read). The border in "The two lists" needs the second step, and that needs the reading. So there are two borders now:
   - **The reading border:** an eighth of the first step's level at 2.7 marks a day, the level taken on `teach` from left-out folds, by numbers of marks alone. In the trial that would be about 0.02. It is one number for all years. A storm's numbers are made where its first chance is there or above.
   - *Fixed, 2026-12-28 11:57 UTC, before the reading (radar-only df30c55e, `first.json`):* 2.7 marks a day at 0.16392, 1,790 marks on 663 days; **the reading border is 0.02049.** On days outside `teach` the first step is the mean of the five folds' chances, the same for both lists, as with networks A and W. A storm's rotation looks begin at a first chance of 0.0112, as in version 1, for both lists too. `teach` loads 1.4 TB and takes about 21 hours on one machine.
   - **The counting border** stays: a quarter of the level of "without". A row gets the numbers only where it lies above both borders. Below either one both lists say the same.
   - *Why an eighth:* measured on version 1 (420 days, no outcome read). At a quarter, 23 of 100 marks of the second step would begin on a row under the reading border, at three sixteenths (0.03) 16, at an eighth 7. Such a mark is the same in both lists, so a high border is fair, but it hides a gain.
   - *A check without outcomes, once `teach` is read:* of the marks of "without" at 2.7 a day, how many begin under the reading border? Version 1's first step knows ProbTor, this one doesn't, so it may be more than 7. If it is more than 10 of 100, the border is halved once more and the missing rows of `teach` are read, before any number of the 30 meets a tornado. *Checked 2026-12-29 05:02 UTC: 0.7 of 100 of the 1,790 marks (path 1, radar-only 66137d357; level 0.19682, counting border 0.0492). The border stays.*

## Days (`radar-only-days/`, drawn by `radar_only_days.py`, seed 20261228)
| | Days | Tornadoes | For |
|---|---|---|---|
| `teach` | 663, October 14, 2020 to 2022 | | both lists, the weights, every trial. Used up long ago, no closed or compare day |
| `first` | 707 | 2,208 | opened once, first step |
| `second` | 689 | 2,633 | opened once, only if the first step leaves it open |
| **`held`** | **1,444:** 2013 and 2014, and a third of 2015 to 2020 | 4,301 | **nobody touches them.** For later |
| `trial` | 40: 32 of `teach`, 8 of `first` | | the time it takes, nothing else |

- In blocks of 14 days; three blocks in a row always go one to each, so each set has every season of every year.
- **Nobody loads a tornado record, a report or a warning for `first`, `second` or `held`.** The scripts refuse these days. The numbers of tornadoes above are all that is told.
- 2013 and 2014 have no hourly model until August 2014, so the ZDR column can't be measured there as it is.
- *309 of the held days were set aside on December 28, 2026 for another question* (does the air ahead tell which of two storms makes a tornado?). It ended the same day at its first gate, for too few pairs, before anything of these days was read. **So they are back among the held** (2026-12-28 10:47 UTC), all 1,444.
- **"Nobody has seen them" is too strong, corrected 2026-12-28 10:34 UTC.** Two studies for the Discoveries page (storm twins, swirls in lines) had already used some days of 2013 to 2020: the storm twins alone 135 of `first`, 165 of `second` and 264 of `held`, with their tornado records and part of their scans. I hadn't checked that when I drew. What holds: none of the 31 ideas here, no setting and no weight was found or chosen on any of these days, and whoever builds the two lists hasn't loaded their tornadoes. So the test stays fair. From now on all of `first`, `second` and `held` are shut for those studies too.

## The order
1. **Trial:** 40 days. Told: rows, megabytes and seconds a day, and what all of it would take on how many machines. For the 8 days of `first` the rows are kept, unseen. *Done, 2026-12-28 11:44 UTC (radar-only 847773332):* 7,800 rows, 1.8 GB and 74 s a day on 4 cores at a border of 0.041; at the reading border of point 9 about 45 hours for all 1,370 days by path 1's estimate, so about 22 for `teach` and 23 for `first`. Numbers 26 and 27 take 4 of 100 of the computing and stay. All 30 numbers can be calculated. Of the 8 days of `first` path 1 saw time, size, failures and the number of rows, and on one of them (2019-06-03) it checked the ten numbers against older code, radar only. **`first` is read only after the brake and the freeze** (points 4 to 6), so half of the hours are spent only if the brake is passed.
2. **Everything is built on `teach`,** in the usual folds, 3 days clear.
3. **Rehearsal with dealt-out values.** Each storm gets all numbers and the found rotation of another storm with the same highest chance (steps of 0.3 in the log odds) in the same season, row by row from its beginning (if the other is shorter, its last row again). 200 times, the weights learned anew each time. **At most 5 of 100 may win** by the rule below. More, and the rule is wrong and comes back to me.
   - *Added 2026-12-29 05:02 UTC, before the rehearsal and before any of the 30 numbers met a tornado:* **a second rehearsal of 200 rounds with the marks left at today's place.** Another storm's rotation puts a mark somewhere wrong, so the first rehearsal loses by the place alone and can hardly show whether 30 useless numbers would win. At most 5 of 100 may win in each of the two.
   - *How path 1 reads the rule, agreed at the same time (radar-only d3745b27d, 5fb49f3e1):* two strengths are level if their loss differs by at most 0.01 of 100; the loss has half the strength times the sum of the squared weights; the found rotation is dealt as km ahead and to the right of the expected place; a storm alone in its step of chance gets the nearest one of its season; a win is counted by the 99.7% and by the 95% range, and 5 of 100 has to hold for the laxer one. The step learns whether a mark at **today's** place would be right, in the real run too, so that weights and place stay two things.
4. **The brake.** The real ideas on `teach`, left-out folds: if "with" isn't at least **1 of 100 marks** ahead in the middle (18 right marks on 663 days), the old days stay shut. Less couldn't be seen there anyway. A pass here proves nothing, as the place was found on these days.
   - *Passed, 2026-12-29 05:12 UTC, run once (radar-only 49c744144): **533 right marks to 451 of 1,790, +82 where 18 were asked;** still to come +49, found 623 to 509 of 2,077. Counted again by the keeper with a script of its own: 534 to 452. It lies in all three years and all five folds; 53 days are better, 14 worse.* Without the place +74, the place alone +8. Both rehearsals before it: useless numbers win in 1 and 0 of 100.
   - *Why it is bigger than expected, and what it can't say:* networks A and W carry most of the weight, and "without" has no network at all, while versions 1 and 2 have TorNet. There A and W brought nothing. A and W also stopped learning at the pass that was best on the very fold they are judged on here, and the place was picked on these days. None of that is so on `first`.
5. **Freeze:** code, both lists, weights, strength, border, with SHA-256. I read it and look for leaks.
   - *Agreed, 2026-12-29 05:15 UTC, before anything of `first` is read:* outside `teach` the mean chance of the five folds' models stands for the first step, for "without", and for networks A and W; the step is learned once on all of `teach` with strength 1,000, its scales from all of `teach`; borders 0.02049 and 0.0492. Each list's level is set on the counted days by numbers of marks alone.
   - ***Frozen and checked, 2026-12-29 05:47 UTC:*** radar-only 23ccc22b3, `tools/radar-only/frozen/`, SHA-256 of its list of 83 files 45a45b438246c586cdd5fc38c46e8f18fa17ed411d0120c65f7b19ffbbe6d186. The keeper ran it from the raw files on 2021-06-22, 2021-12-29 and 2022-12-30 as days outside `teach`: all four lists the same as the builder's (28cac03b…, f0ad55ef…, 0b0759d7…, fd69d8cd…). It refuses `second` and `held`, and every tornado record outside `teach`.
   - *One line may be mended after the freeze (2026-12-29 07:07 UTC, asked by path 1; no outcome of `first` was near):* the reader stopped the whole day on a radar file with a damaged header (`W.altitude(v)` in `read.py`, the one call there without a guard). It may be put in a `try`: the height is then missing, as when none is found, and the file is listed as broken. A day that was read without a stop can't change by it. **Seen and right, 2026-12-29 07:38 UTC:** radar-only 5f5241c05, nothing else changed; the list of 83 files is now c48e79d1920d87e012ee3c5ed81f6dd68bb0ea443869b32f804ef5e6e3664b09. One checked day read again gives the same four lists.
   - *Known before the count:* radars of 2015 often have no tilt near 0.9 degrees, so more scans than on `teach` give no rotation, for both lists (point 6 above). The share of each year is told before the count.
   - *Known before `first` is read:* on `teach`, left-out folds, networks A and W alone have +77 right marks, all 30 numbers +82, the package without the two networks +42. So the two networks carry it.
6. **Reading:** *allowed by the keeper, 2026-12-29 05:47 UTC, the 1.5 TB by the parent session.* Any machine makes the rows for `first` with the frozen code. No outcome is near. Days with no lists or volumes at all are named before the count and fall out for both.
7. **The count,** by me, once; path 1 counts again.
   - *Written 2026-12-30 03:16 UTC, before the count and before any tornado record of 2015 to 2020 was loaded for it:*
   - The program is `radar_only_count.py` here. On `teach` it gives what is known: 451 and 533 right marks of 1,790.
   - **706 days, not 707.** 2015-05-17 falls out for both lists by point 6: NOAA's archive has no radar volume of it, although 329 rows asked for one. (From about 18:30 UTC on May 16 to 15:40 UTC on May 18, 2015 nearly all of the raw radar is missing.) May 16 stays in, with 94 volumes; there both lists mostly say the same. 50 more days have no volume because no storm asked for one, 28 have no line at all. They stay in as days without marks or nearly so.
   - **Lists after 10 minutes instead of 7.5:** every row of both lists counts 150 seconds later, and its place moves on with its own motion. The levels are set anew.
   - Tornadoes that began on a day that isn't counted are dropped as soon as they are read, also at the edge of a counted day. That is so for both lists.
   - Told by path 1 before the count: of 145,981 volumes read 2.2 of 100 gave no rotation (3.0 up to 2018, 0.3 after). Of the rows above the reading border 97.5 of 100 have at least one of the numbers; in 2015 89.
   - The four lists (without 33c787caf84f84d8, with b589931e968877bb, no-networks 1ec561dd80081917, networks-only eb3fa599c281cf3f; radar-only-data 5c171f6b9) were pushed before. The keeper reads three of the days again from the raw files, drawn by lot, before the count.

## The result: it wins (counted once, 2026-12-30 03:28 UTC)
**"Without" has no network. With all our ideas together this radar-only list has 98 more right marks of 1,906 on 706 days of 2015 to 2020, and without networks A and W still 72 more.**

| 2.7 marks a day, 1,906 marks, 2,140 tornadoes | without | with | difference | 99.7% range |
|---|---|---|---|---|
| **right marks** | 394 (20.7 of 100) | 492 (25.8 of 100) | **+98** | **+48 to +158** |
| of them still to come | 196 | 281 | +85 | +35 to +147 |
| tornadoes found | 425 | 554 | +129 | +60 to +210 |
| with a right mark before touchdown | 220 | 333 | +113 | |
| EF2 and stronger found, of 204 | 102 | 123 | +21 | |

- **All the other limits hold:** +95 without the three biggest days; still to come +76 without them; +104 with the lists after 10 minutes (371 to 475).
- In all six years (+27, +13, +9, +9, +30, +10). 64 days are better, 15 worse, 627 the same. At 5 marks a day 512 to 635 of 3,530, at 1 a day 234 to 282 of 706.
- **Counted again** by the keeper with other code: 394 and 492. With the tornadoes moved to other counted days both lists have 0 right. Three days drawn by lot and read again from the raw files: every number the same. Everything the program said is in `radar-only-count.txt`.

**Beside it, deciding nothing** (right marks against "without")
| | | 99.7% range |
|---|---|---|
| the package without networks A and W | +72 | +30 to +122 |
| networks A and W alone | +87 | +42 to +139 |
| the package against the two networks alone | +11 | 90%: -5 to +28, so not shown |
| only the place (the chance of "without" at place 31) | +17 | -3 to +38 |
| only the chance (at today's place) | +82 | +35 to +139 |

**What it says and what not**
- Many small ideas, most of which fell short alone, help together, on days on which none of them was found or tuned. Each half of the package does most of it alone; what the 28 other numbers add to the networks isn't shown.
- **It doesn't say that a version 3 is better than version 2.** Version 2 knows ProbSevere, MRMS and TorNet, and "without" knows none of them. In version 2's surroundings networks A and W had brought nothing.
- The days are a random third of all days of these years, so 25.8 of 100 is no number from stormy days only. It isn't the proof of a version either: the four limits weren't asked, and these lists run nowhere.
- *2,140 tornadoes, not 2,208 as in the table above:* the judge joins the pieces of one tornado in its own way, on `teach` too (2,077, not 2,151). One of them lay on the day that fell out.

***On top of version 2 it brings nothing** (2026-12-31, `VERSION-3.md`, end): 247 tornadoes marked before touchdown with it, 252 without, on 308 used days. The win above holds for a list that knows only the radar.*

**What follows,** by the rules above and `VERSION-3.md`: `second` isn't read. The package may go into version 3, all of it or nothing. `first` is used up for judging.

## The one number
**Right marks at 2.7 a day, "with" minus "without",** days not weighted, by `gain.py` and the common judge, 10,000 draws of blocks of 5 days.

| | It wins | It's over: no | Else |
|---|---|---|---|
| **First step,** 707 days | the **99.7%** range lies above zero | the middle is at zero or below | `second` is read |
| **Second step,** all 1,396 days | the **95%** range lies above zero | everything else | |

(Two looks at these bars let a useless package win about as often as one look at 95%.) **For a win also:** above zero in the middle without the three days with the most tornadoes; marks with a tornado still to come don't fall, with and without those days; above zero in the middle when the lists come after 10 minutes instead of 7.5.

**What can be seen,** roughly (the range of a joined list like this was about 1.8 of 100 marks to either side on 663 days):

| The ideas are really worth, right of 100 marks | 0 | 0.5 | 1 | 1.5 | 2 | 3 |
|---|---|---|---|---|---|---|
| it wins, of 100 | 2 | 12 | 35 | 65 | 88 | 100 |

All that the single ideas once showed would be about +3; half of it is more likely. **So a no means "not shown".**

**Beside it, deciding nothing** (the first line fixed 2026-12-29 05:15 UTC, before the freeze): the package **without networks A and W**, and **A and W alone.** Then: both lists with their marks at the measured rotation, so that one sees what is place and what is forecast (GAIN.md, point 6); the weights; the package without each group; found, EF2 and stronger, early; by year and by distance; 5 marks a day.

## What a win means
*Since 2026-12-29 03:03 UTC `VERSION-3.md` counts wherever something about a version 3, its block or the days of `held` differs here: a win still brings all of it into version 3, version 3's block is block 2, and 714 days of `held` (2015 to October 2020) are its gate. Asked by the parent session.*

- **All of it goes into version 3, or nothing.** Version 3 is version 2's list with the same 30 numbers in the same kind of step, the weights learned on days that are used up, and the marks at the measured rotation. One version, no choice by result.
- **The first sentence of any result says that "without" has no network,** and what is left without A and W (fixed 2026-12-29 05:15 UTC). If only A and W carry it, it says: "a network helps a list that has none", and nothing more.
- It says: "on 1,396 days of 2015 to 2020 all our extra ideas together gave a radar-only list X more right marks". It doesn't say that version 3 is better than version 2, as that one knows ProbSevere, MRMS and TorNet already. That can only be shown beside, on used days.
- **Block 3 only says whether version 3 is good enough,** by the four limits.
- After the count `first` and `second` are used up, for judging. They may teach later versions, 3 days clear of `held`.
