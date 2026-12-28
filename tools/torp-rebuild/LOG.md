# Log of our rebuild of TORP's published recipe
Every try, also the failed ones. Times UTC.

- **2026-12-25** The full paper, Mahalik 2019 and NSSL's 2024 testbed report read (RECIPE.md). shareok.org is closed to us.
- **One day (2013-05-20 UTC):** 675 volumes, none failed. 3.3 MB and 0.5 s of one core each, 7 a second on 4 cores. The highest shear within 10 km of a tornado's point is over 0.006 in 94 of 100 (82 of 87; the paper: 92 of all, 98 of surveyed ones). In the pictures the tornadic ones sit on the couplet at the hook.
- Seen there: near the radar and at the edge of folded patches there are strong false objects (shear over 0.03). That is what the paper describes too.
- `ten-circulations.png`: ten found circulations of that day (reflectivity, unfolded velocity, shear; the circle is 2.5 km).
- **Unfolding.** First a method of our own. Held against NOAA's own unfolded velocity on 78 scans of 36 learning days (July to December 2022, near reports; counter of the branch tornado-scans, no tornado truth): ours made 6 false rotations of 15 m/s and more, the app's `unfoldSweep` on main 1; scans with more than 1 of 100 gates a fold off: 4 of 100 against 0; of 30 rotations of 25 m/s and more 4 against 2 had a shear that differs by over a fifth. **Ours thrown away, main's taken.** The first 1,500 or so volumes were read again. The one day above was read with ours.
- **Which volumes:** all of 2011 to 2018 within 5 minutes of a report's point, nearest radar. 2011 to 2016: 264,991, of them 180,443 since the radar had dual polarisation (dual.json, found by halving). Read: all 14,976 with a tornado's point nearby and 50,000 of the 165,467 others, by lot. 2017 and 2018: all 7,358 and 25,000 of 65,496. The paper had 86,124 for all eight years; why ours are more isn't clear.
- **The rules are fixed** (keeper, version 5 of `../tornado-proof/TORP.md` on `tornado-look-test`, 03:26 UTC). From them for later: marks need a motion (own track without the speed cap, against the listed storm's), every lowest scan counts, scans near listed storms from rank 3 on, at most twelve versions on the 140 days, two days measured first. Folds are whole years from now on.
- **To do, from the keeper's reading:** with the test, count the tornado reports that have no row at all (no shear within 10 km) and what they would take off "found"; and try half of the kernel instead of two thirds on 2011 to 2016.
- **The table of the first 6,500 volumes:** 84 of 100 tornado points over 0.006 (surveyed 90; paper 92 and 98). So the open points were tried before reading everything: 9,000 volumes of 2011 to 2016, six ways each (`variants.py`).
- **That count was worthless, and nothing was taken from it.** "Half" and "masked" seemed to win by 6 points. In truth the second round of learning broke down: area 0.65, against 0.77 for the first round and 0.81 for all points at once. Learned soundly, "half" and "base" are alike (0.809 and 0.808). The range printed there only drew days again and knew nothing of the chance in learning.
- **Why the second round broke:** it leaves out every object without a tornado that the first forest has right. With 39 of 100 of them over 50% in the first round, the last forest never sees plain noise as "no".
- **The paper's scans, found by counting** (choose.py `mix`): four combinations were counted. A literal hour for the whole country, 90 s for hail and wind, 5 min for tornadoes: 86,700, the paper 86,124. The others: 253,297, 158,983 and 79,692. Strong, but not proof. In this mix the two rounds reach 0.73, all points at once 0.80 to 0.82 (folds 2013 and 2015, 40 trees, 5,200 volumes). **This makes the test easier than the mix written down first**, because there are fewer scans of storms near tornado days without a tornado. The paper's numbers can only be compared on it.
- **The noise:** the highest shear alone separates badly (0.61), though it's the paper's best predictor. Pictures of twelve strong false objects: about half stand in clear air (insects, cars, clutter), where a few specks pass 20 dBZ. The mask only took out single gates. Now four sizes are kept side by side, chosen on the learning years.
- Everything is read again, all 86,700, from 04:40 UTC. No result of 2017 or 2018 has been seen.
- **Conditions of the keeper** (04:42 and 04:43 UTC), all taken over before any count: FAITHFUL.md and settle.py.
- **Paused at 04:55 UTC on 2026-12-25** by the parent session, until it writes again (after December 28). The reading of the 86,700 volumes runs to its end; nothing is chosen, learned or tested. The choice of mask and learning way had not begun to count.

- **Going on** (05:03 UTC): the owner lifted the pause. When the reading is through: the choice, learning, the one test.
- **The choice ran earlier than told.** At the pause I said that the waiting job was cancelled; the stop command had missed it. It began after its first 15,000 volumes, a few minutes after the pause had been lifted. It is the count as pushed (5b0bd863), folds 2013 to 2016. **Fixed before looking at it:** these four and 2012 on the same table are the choice; there is no second one.
- **The choice** (15,000 volumes, 2012 to 2016 left out in turn, two seeds, 40 trees; how many tornado points of 100 are found where 70 of 100 are right):

| Mask | all points at once | the paper's two rounds |
|---|---|---|
| 0 | 24.7 | 14.8 |
| 10 km² | 24.5 | 15.2 |
| 50 km² | 25.4 | 17.2 |
| 200 km² | 25.5 | 17.8 |
| 0, clean | 24.6 | 15.2 |
| 50, clean (four folds) | 25.3 | 17.5 |

  All points win in every year and with every mask. The masks lie 1.0 apart, the two seeds up to 1.7 to 2.5, so by the rule the smaller cut: **mask 0, learning from all points.** Every mask leaves 85 to 86 of 100 tornado points over 0.006 their own object (EF2 and more: 91 to 92). The cleaner mask didn't cure the second round, so that idea was wrong.
- **Counts that fit the paper** (no model in them, scaled to 62,405 volumes): 17,648 tornadic learning points, the paper 17,336. The first round's false share of 39 of 100 gives about 110,000 false alarms, and with 42,843 hail and wind points nearly the paper's 166,145. So joining within 9 km, the labels and the mix are most likely right. Joining as the text says would give 1.7 times as many objects.
- **Where the model is weak** (fold 2015, all points, 40 trees): tornado points over 0.006 against automatic objects without a tornado: area 0.89, EF1 and more 0.92. But 13 of 100 points are under 0.006 and count as 0%. Automatic objects within 5 km of a tornado: 0.88; at 5 to 10 km 0.79, at 10 to 15 km 0.76, at 15 to 20 km 0.68. The paper calls all of them tornadic. The whole: 0.80.
- **Fixed before the test:** both ways learn from all 62,405 volumes with 500 trees, mask 0; both are counted once on 2017 and 2018 against FAITHFUL.md, and the one that counts is "all points".
- **The one test, 09:36 UTC: fallen short** (RESULT.md). Area 0.816 (needed 0.87), best CSI 0.25 (0.33), and the highest reflectivity instead of the highest shear leads. The paper's own two rounds: area 0.61.
- **The one repair** (allowed by the parent session, 09:49 UTC). Reason, found by the keeper on the learning years: our azimuthal shear is 1.5 to 2 times smaller than the paper's. I had seen 84 instead of 92 of 100 on the first night and hadn't followed it up. Step 1: window and smoothing by the paper's counts alone, rule in scale.py, written before the count. Step 2: the mask at reports, and the way of learning, by the number of settle.py. Then a stop: the last test only if the learning years come near the limits.
- **Step 1, the count** (3,987 volumes, 1,416 tornado points, 2,446 of hail and wind; of 100 with 0.006 or more):

| Smoothed first | Window | Surveyed (98) | All tornadoes (92) | Hail, wind (65) | Mean distance | None a volume (about 9) | Tornadic points (17,336) |
|---|---|---|---|---|---|---|---|
| **no** | **2,000 m** | **93.0** | **88.5** | **65.8** | **3.1** | **9.5** | **23,950** |
| no | 1,000 | 93.9 | 89.3 | 68.7 | 3.5 | 16.8 | 31,166 |
| no | 1,500 | 93.8 | 89.1 | 68.4 | 3.5 | 13.0 | 27,465 |
| no | 2,500 | 92.3 | 87.1 | 58.8 | 5.6 | 7.1 | 21,029 |
| yes | 1,000 | 91.5 | 85.8 | 54.5 | 7.7 | 10.6 | 24,544 |
| yes | 1,500 | 91.4 | 85.5 | 52.9 | 8.4 | 8.1 | 22,079 |
| yes | 2,000 | 90.6 | 84.7 | 49.2 | 10.2 | 6.0 | 19,961 |
| yes, as it was | 2,500 | 89.9 | 83.8 | 42.7 | 12.9 | 4.6 | 17,916 |

  Taken by the rule: not smoothed, 2,000 m. Four of the five counts come nearer to the paper, the tornadic points move away (as feared). Hail and wind were 42.7 here before the repair. The keeper's 26 had been a mistake (reports whose peak was an automatic object too were missing); counted properly it's 31 in its sample of 2013 to 2016. So that gap was smaller than thought. No setting reaches 98 and 92.
- **Step 2 of the repair, 10:50 UTC: not near the limits, stopped** (RESULT.md). The way taken by the rule (all points, shear inside the rain mask): area 0.787, best CSI 0.23, 16.5 found where 70 are right. Needed: 0.85, 0.30, 20. The two rounds: area 0.50 and 0.54. 2017 and 2018 weren't counted again. The machine was restarted in between; step 2 was counted anew from the beginning, the reading of the other volumes wasn't taken up again (16,500 read).
- **One more use** (parent session, 10:52 UTC): the tested version, unchanged (forest ab67aa28…, code 503735f8, on `torp-rebuild-data`), as one more voice for the join of the two tornado paths on their 232 used days. The forest has seen none of those if they are from 2020 on (it learned from 2011 to 2016 only). I get places and times without scores or outcomes; the joining session writes the rule and counts, the keeper reads it first. **From here on this session no longer stands apart from the candidates.** If the contest with TORP is taken up again, that has to be weighed.
- **The list for the voice** (tornado-together 1dac79b8, SHA-256 ae2392be…): 259,455 places on 200 days of 2023 to 2025, no outcomes in it. Checked: no day of 2026, of the closed weeks, of the 2 days beside them or of the builders' closed days. 251,384 places are within 160 km of a radar. The matching rule is in voice/voice.py, pushed (3380c8f4) before anything was loaded; afterwards one mistake mended: a newer scan without any object counts as the newest too. 54,738 volumes, all their lowest scans (2.7 each), 13 MB and 3 s each: about nine and a half hours, from 10:55 UTC.
- **Agreed with the joining session** before any chance was worked out: 0 for "scan there, no object", empty with a reason for "no scan", the strongest object within 10 km, the nearest only shown beside it; a scan counts from 45 seconds after its last ray. Its rule is with the keeper.
- **Because the forest is now lent to a candidate, this session opens nothing that TORP's authors may send.** Only the keeper does. If something arrives here, it stays closed and the parent session is told.
- **The keeper has approved the counting rule** (THIRD.md at 47f0334e, program 019476f6 on tornado-together; told by the joining session, 10:59 UTC). The chances may be sent when they are ready.
- **The machine slept** from about 11:09 UTC on December 25 until 09:06 on December 28; 1,300 volumes had been read. Going on since then with the same code and rule. From 09:19 UTC split by radar over four machines (voice/part.sh, parts.json, packages pinned). Before a helper starts, one volume (KAMA, 2025-04-24 01:06) must give the same chances to the last digit: c65545bf75194c91. For that the forest adds up in one thread now; that moves at most the last digit.
- **The reading for the voice is through, 13:12 UTC** (four machines, no volume failed). Joined with voice/join.py: 259,455 places, each exactly once. 247,199 have a scan (176,522 of them an object within 10 km, 70,677 none: chance 0), 8,071 are beyond 160 km, 4,185 have no scan. Age of the scan, middle: 109 s. Checksums of the parts: 126eb9eb…, de940f0b…, 5d8b5fe0…, b1b6efcc…; of the joined file 822a780f22391bc848ff345a07763dc0d6f6eb5b26b1bc3c079c1cb6eb1a1e95 (`third-voice.parquet` on `torp-rebuild-data`). On 7,821 places where this machine and one of the other three had read the same scan, the chances are equal to the last digit.
- **A weakness of the rule, left as it is because it was fixed before the reading:** 1,876 of the 4,185 places without a scan belong to KHDC and KLIX near New Orleans. KHDC took over from KLIX, and the rule asks the nearest radar even on days when that one wasn't running. The other one may have seen part of them.
- **Handed over 13:15 UTC, counted once by the joining session** (its message of 13:16): the voice is not a lead for the join, and by its rule no other form is tried on these days. The numbers aren't written here because of the rule on publishing. This session looked at no outcome.

# What comes next
Nothing more for the join. The contest with TORP waits for its authors.
