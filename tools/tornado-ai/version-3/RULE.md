# Version 3: the rule
**Since 2026-12-30, 03:35 UTC, `PACKAGE.md` counts where it differs: the tries after the fourth, their opponent, and the gate.**

**In force since 2026-12-29, 03:07 UTC:** the keeper's yes to e5293e865 with eight points, all of them taken in below. Tries 2 to 4 wait for the radar-only question.

Written 2026-12-29 by the builder, under `tornado-proof/VERSION-3.md` (821b74983). Why these ideas and no others: `../VERSION-3.md`. It binds from the keeper's yes on; what is changed later stands at the end with its time.

## 1. What version 3 will know that version 2 doesn't
1. **How rotation usually goes on:** one network of our own looks at three scans over 12 minutes and has learned from every ordinary storm, not only from the few with a tornado, how strong the rotation is one scan and 15 minutes later.
2. **Many more tornadoes seen by radar:** the same network learns "one touches down here in 3 to 30 minutes" from the days of 2015 to 2020 too, once they are released.

Nothing else is new in it. **Not in it:** the air (path 2 has it), reports and warnings (never an input), the 31 radar-only ideas unless they win by their own rule (then all of them).

## 2. The network
- **Pictures, size and learning: network A of tornado-ahead, unchanged** (`GATE.md`, `learn.py` there): three looks (now, 6 and 12 minutes earlier), 48 × 48 km, 64 × 64 points, motion up; reflectivity, velocity, correlation, turning of the two lowest tilts; 264,000 weights; 25 passes at most, stopped by the left-out fold. No national grids and no ProbSevere, so it runs on all years. Its last layer gets km to the radar and the first chance of the radar-only list, not ProbTor.
- **Aims,** each from the same inner layer by a last layer of its own:

| | Aim | From | Weight |
|---|---|---|---|
| T | a mark begun here would be right about a tornado that touches down 3 to 30 minutes later | tornado record | 1 |
| R | rotation speed near the storm's place in the next scan, and the highest 12 to 18 minutes on, each less what it is now | later scans | 0.5 together |
| H | highest probability of severe hail on the storm lists in the next 15 minutes | storm lists | 0.25 |

- What can't be seen (no next scan, storm gone from the lists) is left out of that aim. Later scans are only aims, never inputs.
- **Damaging wind isn't an aim:** it would need reports, and those days belong to the hail and wind session's rules as well. Hail comes from the radar for the same reason.
- **Joined to version 2** by a logistic line of two numbers: log odds of version 2's chance and the network's T. Rows without a T keep version 2's chance. Marks stay where version 2 puts them.

## 3. Days
- **Networks learn** on the 663 days of 2020 to 2022 in `learn`, later on `old` too. **Never on 2023 to 2025.**
- **The line learns and is judged** on the 308 days of 2023 to 2025 in `learn`, in the usual folds, 3 days clear. The networks haven't seen them, TorNet hasn't either. So nothing here needs TorNet's word before 2023.
- `gate`, `october`, `exam`, blocks, 2013 and 2014: locked in the reader, tried on a shut day.

## 4. Everything that will be tried: six tries, in this order
Each is written into `LOOKS.md` before it runs. "Pairs": one row with a tornado to come and one without, the same chance within 0.2 log odds, **only from half the level of a mark on**; every tornado and every ordinary storm and half hour weighs the same. The old line's own share in the same pairs is shown and taken off (GAIN.md, 10). So "+14" means what 64 of 100 meant in `../VERSION-3.md`.

| Try | Question | Days | It goes on if |
|---|---|---|---|
| 1 | **Do the voices we have miss different tornadoes?** Path 1, path 2, networks A and W (exact form: below the table): of the tornadoes both paths miss in time, how many has each at the same number of marks, beyond a copy of path 1 with noise that is as good as that voice | the 232 | **It decides only whether models side by side are ever built again:** 5 of 100 more than the copy, 90% range above zero. Version 3 goes on either way |
| 2 | **Do more tornadoes help the network?** T alone, from an eighth, a quarter, half and all days, three draws each | 663, left-out folds, against the radar-only list "without" | all beat half by 2 pairs of 100 or more, half beats a quarter, and the straight line through the points over the doublings reaches +14 at 2.8 times the tornadoes (2,151 on `teach`, 3,923 more on `old`) |
| 3 | **Do more aims help?** T and R, against T alone | same | 2 pairs of 100 or more better than T alone: then R stays in |
| 4 | T, R and H against the better of the two | same | same: then H stays in |
| 5 | **The keeper's first question:** the network that is left, at the same chance of **version 2,** also in pairs of the same day | 308 | +5 or more, 99% range above zero, above zero in pairs of the same day and without the three biggest days |
| 6 | **The brake:** version 3 against version 2, tornadoes with a right mark before touchdown at 2.7 marks a day | 308, folds of the line | 1 of 100 tornadoes more in the middle; at least 95 of 100 as many right marks as version 2; no fewer of EF2 and stronger |

- **If try 2 says no,** tries 3 and 4 still run, because aims may help where more tornadoes don't. If neither R nor H stays then, **it ends there.** If they stay, the network goes on without `old`.
- **Try 5 comes twice at most:** first with the network from 663 days, and if that isn't enough and `old` is released, once with the network from both. That makes seven. **Three tries stay unused,** for mistakes only, each of them named. A changed network, another aim or another number of looks after a no is a new idea and not part of this rule.
- **A pass in try 5 only opens the brake.** By the table in `../VERSION-3.md` 5 more pairs are worth hardly anything at the marks, so it's no sign of a gain.
- **Rehearsal** before try 6: the T of another storm with the same highest chance, season alike, row by row, 200 times; at most 5 of 100 may win by the brake's rule.
- Seeds: 1, 2 and 3, their mean. No seed is picked.

**Try 2's line, fixed before any point is known.** Four points (an eighth, a quarter, half, all), each the mean of its draws: three draws of days for the first three, three seeds for all days. Across: doublings of the number of days, log2. The line is fitted with weights 1, 2, 4 and 8, as their learning days, because a network from few days swings most. It is read off 1.49 doublings beyond all days (2.8 times).

**The first chance in the network's last layer.** The first step is the radar-only one (`radar-only/first.py`), its trees and setting unchanged. For each left-out fold f:
- rows of f get the chance of trees learned without f;
- rows of another fold g, which teach the network, get the chance of trees learned without f **and** without g.

Always with the days within 3 days of the folds left out as well. That is ten more forests (one for each pair of folds). So no row's chance knows its own day, and nothing that teaches the network has seen the days it is judged on. On days outside `teach` it is the mean of the five.

**Try 1, exactly** (fixed 2026-12-29, before it is counted):
- Tables of the joining session (`counted/one`, `two`, `line`) and of tornado-ahead (`tornado-warned/counted.parquet`: A and W on 9,837 rows, one a storm and ten minutes, without the 48 storms two people looked at). The TORP rebuild is left out, by the keeper.
- Everything at the level that gives 2.7 marks a day on the 232 days, weighted as in version 2's count, by the common judge.
- **The question's tornadoes:** for path 2 those that path 1 doesn't have before touchdown; for A and W those that neither path has.
- **The noisy twin:** the chance the voice starts from, with noise on its log odds, one draw for each storm and half hour, as strong as it takes until it has as many right marks as the voice. For path 2 it is path 1's chance. **For A and W it is version 2's line,** on the same 9,837 rows, because all their rows come from it and path 1 is silent on part of them; `line` is also the harder opponent. 20 draws, their mean.
- If a voice is better than its starting chance even without noise, the twin is that chance with the least noise tried (0.1).
- **The number:** of 100 of the question's tornadoes, how many the voice has before touchdown, less the twin's. 90% range, 10,000 draws of blocks of 5 days.
- **It decides by A and W only.** Path 2 has been joined long ago; it shows how large the number is for a voice whose gain in the join we know (little).
- Weak point, known beforehand: rows of A and W were thinned by lot for each kind apart, so storms with a tornado have a few more of them. That holds for voice and twin alike.

## 5. After the brake
- **Gate** (714 days, by the keeper, once): the list from raw radar, storm lists and the air's measures, with T and without. T exists for all these years, so the gate can be asked. One number, 99% range above zero.
- **Freeze, exam, block 2** as in the keeper's page.
- **Freeze date: March 31, 2027 at the latest.** For the live season it would have to be ready on January 28. I don't plan for that: `old` alone takes days to read, and it isn't released yet. If it isn't frozen on March 31, it's over, and that is written down.

## 6. What is loaded, and when

| | For | Size, time |
|---|---|---|
| nothing new | tries 1 to 4, of which 2 to 4 wait until the radar-only package has failed its brake, or has passed it and is frozen: tables in the repository, and the pictures of `teach` that were read for the radar-only question | about 35 machine hours of learning |
| raw radar for the 308 days, only where version 2's chance is a quarter of its level or more, with the two earlier looks | try 5 | at most 0.7 TB and 13 hours, likely much less |
| raw radar for `old`, 1,132 days | once released and only if try 2 says yes | about 2.4 TB, 45 machine hours; part of it is read for the radar-only count anyway |

**Sources:** NEXRAD Level II (NOAA, public, `unidata-nexrad-level2`); storm lists (NOAA's yearly files, Iowa Environmental Mesonet); NOAA's hourly model for the melting level and the air's measures; NOAA Storm Events for the truth, on `learn` days only (and `old`, once released). All free to use. No code from deepnado (AGPL).
**When a file counts:** a scan from its last used ray + 15 seconds + 40 to calculate; storm lists 7.5 minutes after their minute; the model from its usual upload.

## 7. What I expect
A no is more likely than a yes: my guess is 1 in 10 that it passes the brake (1 in 4 before try 1). At most it brings 2 to 3 of 100 tornadoes more before touchdown, and block 2 with the live season sees 3 in nine of ten cases, 2 in every second. So even a real gain may stay unshown.

## 8. Settled with the keeper (03:07 UTC)
1. **Order:** tries 2 to 4 only after the radar-only package has failed its brake, or has passed and is frozen. Network A is its number 14.
2. **Version 2's chance exists cleanly only on 2023 to 2025.** So the keeper's first question and the brake rest on 308 days, not 1,045: 232 with chances from left-out folds, 55 exam days with the frozen version's rows, 21 still to be made.
3. **The gate's list has seven measures of the air, not eight.** Instability of the lowest 3 km isn't in the hourly model's files of 2015-01-21, 2016-10-01, 2018-02-14, 2019-05-01 and 2020-09-16, and is in that of 2021-05-26. The other seven are in all six (lists of fields only, no values, 2026-12-29).
4. 205 of the 714 gate days lie before August 23, 2016, in the hourly model's first version, 434 before July 12, 2018. Both lists get the same air, so it stays fair.
5. 140 of the 714 gate days were looked at by the storm twins with their tornado records. I have read that study's pages, not its tables of days.
6. The gate says less than it seems: its plain list knows neither TorNet, ProbSevere nor MRMS. Try 5 and the brake ask whether version 2 already knows it.
7. **No entry for the season from February.** "Better" is counted on block 2 and the 150 days after the freeze.

## 9. Added 2026-12-29, 16:46 UTC, before any point of try 2 is known: the one extra try
The keeper's final form (`tornado-proof/THREE-TESTS.md`, 2, dd41289f5). It replaces a first one that stood here for a minute. Why our own days and not TorNet's samples: `MORE-STORMS.md`.
- **Try 2b:** network A, T alone, seeds 1 to 3, from `teach` plus the days of `old` whose pictures the radar-only reading has made when that question is over; judged on the left-out folds of `teach`; run once, whatever try 2 says, no look in between; the eighth planned try of ten.
- **If `second` was read** (1,132 days, 2.8 times): it goes on only at +14 near the marks, less the old line's share, **and** 2 more than from `teach` alone.
- **If `first` decided alone** (560 days, 1,780 tornadoes, 1.8 times): it goes on only at 2 more than from `teach` alone **and** if the line through five points (weights 1, 2, 4, 8, 16) is at +14 at 2.8 times. Then the other 572 days are read before try 5.
- 2013 and 2014 stay shut.

How it is done, by the builder:
- Same settings and pairs as "all" in try 2; "from `teach` alone" is that point, the mean of its three seeds.
- The fifth point lies 0.87 doublings beyond "all" (1.83 times: 1,780 more than 2,151), read off at 1.49 as before.
- The first chance of the old days' rows, for the last layer, comes for a left-out fold f from the one forest learned without f (the same that speaks for f itself).
- The old days' pictures stay unlabelled until the keeper's word in the ledger.
- A larger network isn't part of it. It would need a rule of its own, pushed before try 5.

**Added 2026-12-30, 13:30 UTC, before the extra try has run (the keeper):** after try 2 the line at +14 is nearly certain and says little (+21.3 already, the old networks at +14). **The condition that means something is "2 more than from `teach` alone".** Both stay as they are. The networks without pictures rise by themselves by about 1.4 a doubling.
