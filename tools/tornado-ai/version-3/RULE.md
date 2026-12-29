# Version 3: the rule (DRAFT for the keeper, nothing loaded, nothing learned)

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
| 1 | **Do the voices we have miss different tornadoes?** Path 1, path 2, networks A and W, TORP rebuild: of the tornadoes both paths miss in time, how many has each at the same number of marks, beyond a copy of path 1 with noise that is as good as that voice | the 232 | **It decides only whether models side by side are ever built again:** 5 of 100 more than the copy, 90% range above zero. Version 3 goes on either way |
| 2 | **Do more tornadoes help the network?** T alone, from an eighth, a quarter, half and all days, three draws each | 663, left-out folds, against the radar-only list "without" | all beat half by 2 pairs of 100 or more, half beats a quarter, and the straight line through the points over the doublings reaches +14 at 3 times the tornadoes (about what `old` adds) |
| 3 | **Do more aims help?** T and R, against T alone | same | 2 pairs of 100 or more better than T alone: then R stays in |
| 4 | T, R and H against the better of the two | same | same: then H stays in |
| 5 | **The keeper's first question:** the network that is left, at the same chance of **version 2,** also in pairs of the same day | 308 | +5 or more, 99% range above zero, above zero in pairs of the same day and without the three biggest days |
| 6 | **The brake:** version 3 against version 2, tornadoes with a right mark before touchdown at 2.7 marks a day | 308, folds of the line | 1 of 100 tornadoes more in the middle |

- **If try 2 says no,** tries 3 and 4 still run, because aims may help where more tornadoes don't. If neither R nor H stays then, **it ends there.** If they stay, the network goes on without `old`.
- **Try 5 comes twice at most:** first with the network from 663 days, and if that isn't enough and `old` is released, once with the network from both. That makes seven. **Three tries stay unused,** for mistakes that have to be mended. No idea is put into them.
- **Rehearsal** before try 6: the T of another storm with the same highest chance, season alike, row by row, 200 times; at most 5 of 100 may win by the brake's rule.
- Seeds: 1, 2 and 3, their mean. No seed is picked.

## 5. After the brake
- **Gate** (714 days, by the keeper, once): the list from raw radar, storm lists and the air's measures, with T and without. T exists for all these years, so the gate can be asked. One number, 99% range above zero.
- **Freeze, exam, block 2** as in the keeper's page.
- **Freeze date: March 31, 2027 at the latest.** For the live season it would have to be ready on January 28. I don't plan for that: `old` alone takes days to read, and it isn't released yet. If it isn't frozen on March 31, it's over, and that is written down.

## 6. What is loaded, and when

| | For | Size, time |
|---|---|---|
| nothing new | tries 1 to 4: tables in the repository, and the pictures of `teach` that were read for the radar-only question | about 35 machine hours of learning |
| raw radar for the 308 days, only where version 2's chance is a quarter of its level or more, with the two earlier looks | try 5 | at most 0.7 TB and 13 hours, likely much less |
| raw radar for `old`, 1,132 days | once released and only if try 2 says yes | about 2.4 TB, 45 machine hours; part of it is read for the radar-only count anyway |

**Sources:** NEXRAD Level II (NOAA, public, `unidata-nexrad-level2`); storm lists (NOAA's yearly files, Iowa Environmental Mesonet); NOAA's hourly model for the melting level and the air's measures; NOAA Storm Events for the truth, on `learn` days only (and `old`, once released). All free to use. No code from deepnado (AGPL).
**When a file counts:** a scan from its last used ray + 15 seconds + 40 to calculate; storm lists 7.5 minutes after their minute; the model from its usual upload.

## 7. What I expect
A no is more likely than a yes: my guess is 1 in 4 that it passes the brake. At most it brings 2 to 3 of 100 tornadoes more before touchdown, and block 2 with the live season sees 3 in nine of ten cases, 2 in every second. So even a real gain may stay unshown.

## 8. Open before this binds
1. **Order with the radar-only question.** Network A is its number 14, and tries 2 to 4 meet the tornadoes of `teach`. I'd begin them only after that package has passed or failed its brake, so that nothing seen here can touch it.
2. **Version 2's chance exists cleanly only on 2023 to 2025.** So the keeper's first question and the brake rest on 308 days, not 1,045. For 232 of them it comes from left-out folds; the 55 exam days have the frozen version's rows; the 21 others have to be made.
3. **One of the eight measures of the air is missing on the gate's days:** instability of the lowest 3 km isn't in the hourly model's files before its fourth version (December 2020), as far as I found. So the list there has seven. That needs one look into file lists, no values.
4. **205 of the 714 gate days lie before August 23, 2016,** in the model's first version, 434 before July 12, 2018. Both lists get the same air, so it stays fair, but the plain list may be weaker there.
5. **140 of the 714 gate days** were looked at by the storm twins with their tornado records. I have read that study's pages, not its tables of days.
6. **The gate says less than it seems.** Its plain list knows neither TorNet, ProbSevere nor MRMS, so the network may bring something there that version 2 already has. Try 5 and the brake are the ones that ask this.
