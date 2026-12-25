# Tornado together: the log

An experiment. Two models give the chance of a tornado within 10 km in the next 30 minutes; this folder joins them into one list of marks. It isn't a warning and never feeds the app's alerts.

- **Path 1** (`../tornado-ai/ROUNDS.md`): storms on the radars' own lists, ProbSevere's values, and the published TorNet network on raw scans.
- **Path 2** (`../tornado-early/ROUNDS.md`): trees and a small network on NOAA's merged MRMS fields, at every place with rotation.

The rules of `../tornado-proof/RULES.md` hold. The 120 closed days, the off-limits spans and everything from 2026 on are dropped the moment a table is read (`rows.py`), before anything is counted.

## Written down before any result (2026-12-24, 18:51 UTC)

**Days.** Choosing is done on the open free days that aren't compare days and that both paths have scored. The 200 compare days are for one count of each kept version. Before this folder they had been looked at for many versions of both paths, and both paths stopped or changed because of them, so a number on them is a little too good. This log counts every further use.

**Learning.** Each path's chance for a day comes from a model that hasn't learned from it. The second step is scored in folds as well: blocks of 14 days, 3 days clear on both sides, the paths' own folds. One thing can't be undone: a chance on a learning day of the second step may come from a path's model that had learned from the day being judged. For a line with a handful of numbers that is hardly a way in; for bigger steps it is checked.

**First question: how different are they?** At the same number of marks a day for both (1, 2.7 and 5): tornadoes found by both, by one alone, by neither; right marks on the same storm; wrong marks shared. Shared means within 10 km at the later one's beginning, the earlier one moved on, while both hold.

**Joining.** Every row of either path is a candidate. Beside its own chance stands the other path's last word: known by then, at most 10 minutes old, moved on, within 10 km. One list of marks comes out, and the judge's 10 km rule keeps a storm from being marked twice.
1. `either`: the higher of the two, each set right by itself first.
2. `line`: a straight line on both chances (log odds) and whether each path says anything.
3. `trees`: small trees on the same four columns.

**What counts as a gain** (changed 2026-12-24, 18:52 UTC, still before any result: the keeper's `../tornado-proof/GAIN.md` came in and is stricter than what stood here). The one number is **right marks at 2.7 marks a day**, on open days outside the compare days, in folds.
- `line` is kept if it has more of them than the better path alone, with the 99% range of the difference above zero (10,000 draws of blocks of 5 days), and still more without the three biggest days.
- `trees`, or anything bigger, replaces the line only if the same holds against the line, for two random draws.
- A new input is kept if the same holds against the version without it. Each is tested once, when its session says that it is ready.
- What only passes at 90% is a lead: once more, unchanged, on days not looked at for it.
- Right marks before a warning or without one are reported every time. They decide nothing alone, but no version is a candidate under 10 of 100.
- At most ten ideas, each written here before its result. At most five looks at the compare days.

## The tables, and which days there are (18:52 UTC)
Version 1 of both, from branch `tornado-tables`. Path 1's chance is its second step (`second`); on its older days (2020 to 2022) only its first step, because the network may have learned from those days.

| Days | Path 1 | Path 2 | Both |
|---|---|---|---|
| Open, with the network's looks | 140 | 120 | **12** |
| Open, path 1 without the network | 663 | 120 | 59 |
| Compare days | 198 | 80 | 79 |

Twelve days are too few to teach even a line. More overlap has to come first: path 1's network on path 2's 48 other open days of 2023 to 2025, and path 2's fields on path 1's 128 other newer days.

**Two traps in the tables.**
- Path 2's table holds one in five of its rows under 0.01, but *every* right one of them. As a neighbor, such a row would tell the truth merely by being there. All of its rows under 0.01 are dropped.
- Path 2's files that came 30 minutes or more late still count as 2 minutes late on 12 of its days, most of them in June 2025 (found by the keeper). Its next version is to fix that; until then its numbers are a little too good.

**Counted again here first:** path 2 alone on its 80 compare days gives 28.5 of 100 right at 1.8 marks a day and 19.0 found; its log says 28.2 and 19.4. The small difference is the way between two thresholds.

**First count, how different they are:** on the 12 and the 59 open days, and on the 79 compare days (look 1 of 5; nothing is chosen by it). Path 1's folds and path 2's are the same.

## First answer: the two paths differ a lot (18:55 UTC)
At about 2.7 marks a day each, every tornado counted once:

| Days | Tornadoes | Both | Only path 1 | Only path 2 | Neither | Wrong marks of path 1 that path 2 shares | and the other way round |
|---|---|---|---|---|---|---|---|
| 79 compare days (look 1) | 229 | 27 | 23 | 34 | 145 | 63 of 171 | 50 of 168 |
| of them EF2 and stronger | 31 | 13 | 4 | 7 | 7 | | |
| 12 open days | 113 | 13 | 5 | 11 | 84 | 11 of 45 | 11 of 45 |
| 59 open days, path 1 without its network | 346 | 27 | 18 | 47 | 254 | 88 of 343 | 84 of 313 |

- Of the 84 tornadoes that either finds on the compare days, only 27 are found by both. About a third of the wrong marks are shared.
- Part of that is chance: two lists cut at a level always differ near it. For comparison, path 2's own trees against its trees with the network, on the 59 days: 41 found by both, 44 by one alone, and 6 of 10 wrong marks shared. The two paths differ clearly more than that.
- **What the other path lacks.** On the 59 days, of the 346 tornadoes path 1 has no storm at all for 135, path 2 no place (at 0.01 or more) for 95, neither for 77. But of the 45 that path 2 alone has above its level, path 1 had a storm for 38, with a low chance. So the paths mostly differ in how high they rate the same storm, less in where they look.
- **The plain union,** each at its own level, against path 2 alone at the same number of marks, compare days: 28.6 to 30.0 of 100 right at 1.8 marks a day, 20.3 to 16.4 at 5.0 (+4.0 [-0.5 to 6.2]), 13.8 to 12.3 at 8.8 (+1.5 [0.0 to 4.5]). On the 12 and the 59 open days no difference. Nothing is clear yet, and nothing is chosen by it.

**Checked:** path 1's table gives 157 right marks at 2.7 a day on its 140 newer days (its log: 158) and 142 on the 198 compare days (its log: 141; a recount of a known number, not a new look). My first loader moved its places 40 seconds on and got 148. That was my mistake, not path 1's, and led to idea 1.

## Idea 1: do the marks lie too far ahead? (written 18:55 UTC, before the count)
Moving path 1's places 40 seconds forward cost 9 right marks, 40 seconds back gave 8 more (seen on the 140 newer days, by accident). A tornado sits at the back of a storm, while the storm list gives the middle of the rain.
- **The change:** every mark's place is moved back by `s` seconds of its own motion, and its motion counts `f` times. Nothing else changes, and both are known at that minute.
- **Chosen** on path 1's 663 older days (first step alone), at 2.7 marks a day: s from 0 to 480 in steps of 60, f 1, 0.9 or 0.8.
- **Tested** once on the 140 newer days with the network (of which I have already seen s = -120 to 40 at f = 1, so they aren't quite fresh). For path 2 the same: chosen on its open days up to 2022, tested on those from 2023 on.
- **Gain:** the bar above. This is one idea, for both paths.

**The answer (18:59 UTC).** Right of 100 at 2.7 marks a day, path 1's 663 older days, moved back by 0, 60, … 480 seconds with the full motion: 19.4, 21.2, 22.3, 23.3, **24.0**, 23.8, 23.4, 22.9, 22.0. With 0.9 or 0.8 of the motion no better (at most 23.7 and 23.5). A smooth hill, not a single lucky step. Path 2, 60 open days up to 2022: 14.9, 14.6, 14.2, 13.7, 12.5, … : it is best as it is. That fits: its places are the rotation itself, path 1's are the storm list's cells. So for path 2 nothing changes, and for path 1 it is 240 seconds, full motion.

The one test, path 1 with its network on the 140 newer days, against its places as they are:

| Marks a day | Right of 100 | Moved back 240 s | Difference |
|---|---|---|---|
| 1.0 | 60.9 | 65.8 | +4.9, 99% [0.0 to 11.3] |
| **2.7** | 37.2 [26.4 to 49.8] | 41.1 [28.3 to 55.2] | **+3.9, 90% [1.1 to 6.4], 99% [-0.2 to 8.0]**; without the three biggest days +1.5 |
| 5.0 | 27.3 | 29.5 | +2.3, 99% [0.0 to 6.3] |
| 8.0 | 20.7 | 22.4 | +1.7, 99% [0.0 to 3.8] |

(Days weighted as they are among the free days, so the first column isn't the log's.)

**By the bar: a lead, not yet a gain.** The 99% range just touches zero. It is tried once more, unchanged (240 seconds, full motion), on the newer days that the network hasn't looked at yet. The share of right marks before a warning doesn't rise (5.5 to 7.5 of 100).

**To keep in mind:** ProbTor at the listed storms, which every candidate is measured against, stands at the same cells and would gain from the same move. A lead over it that comes from the place alone has to be called that.

**A second look at it without any tornado** (`distance.py`). How far is path 1's place from the nearest rotation that path 2 sees (chance of 0.05 or more, within 20 km), when it is moved back? No truth is needed for this, so no luck with tornadoes can make it:

| Moved back by | 0 s | 120 s | 240 s | 360 s | 480 s | 600 s |
|---|---|---|---|---|---|---|
| 59 open days up to 2022: middle distance, km | 7.8 | 7.0 | 6.4 | 6.2 | 6.6 | 7.3 |
| within 5 km, of 100 rows | 10.2 | 13.9 | 16.8 | 17.6 | 16.1 | 13.9 |
| 12 open days since 2023: middle distance, km | 9.1 | 8.2 | 7.6 | 7.3 | 7.4 | 8.1 |
| within 5 km, of 100 rows | 11.7 | 14.3 | 17.0 | 17.4 | 16.8 | 14.0 |

So path 1's places really lie some 4 to 6 minutes of motion ahead of the rotation. That supports idea 1. It doesn't replace its second test, and 240 seconds stays.

It may also matter further back: path 1 reads its network's map at the same place. Read where the rotation is, the network might say more. Only path 1's session can try that.

## Ideas 2 and 3: the join itself (written 19:00 UTC, before there are days for it)
Counted once there are at least 60 shared open days with the network's looks; if both sessions' new days come within a day, on all of them at once.
- **Idea 2, `line`:** as described at the top: both chances, whether each path says anything, one line, all days in folds. Against the better path alone (by its own count on the same days). Path 1's places as they are; if idea 1 passes its second test before, moved back.
- **Idea 3, `trees`:** the same columns, small trees, against the line, two draws.
- `either` is shown beside them and decides nothing.

## Provisional until path 2's version 2 (2026-12-24, 19:01 UTC)
- Everything above that uses path 2's table on days since 2023 rests on version 1, with its late files: the comparison on the compare days and on the 12 days, and the distances on those 12. It is counted again with version 2. The distances and the hill for days up to 2022 aren't touched by it, nor is path 1's test of idea 1.
- The join (ideas 2 and 3) uses only version 2 or later.
- **Look 1 at the compare days** was counted twice in one occasion: the first time with path 1's places wrongly moved on by 40 seconds.
- **Before the join, on open days only and only to understand:** what tells the two paths apart at the same storm? Distance to the radar, age of path 1's last look, a line or a storm of its own, how many storms around. Any column that comes out of it is an idea of its own, written here before it is counted.
- **A candidate means learning both paths twice** (`GAIN.md`, "Days beside the exam days"): once without the exam days and the 3 days around them, once with those neighbors. The joining step too.

## Idea 1 closed: the cause is the place, not the time (2026-12-24, 19:17 UTC)
The keeper looked for the cause (`../tornado-proof/place.py`): whatever the storm's speed, a tornado on the ground is about 5 km behind the listed place and 3.7 km to the right of the motion. That is a fixed distance, so my 240 seconds only came near it. The common judge (version 4) now puts ProbTor at listed storms, TVS and warnings there too.
- **Checked here without any tornado,** on the 59 open days up to 2022 (rows of path 1 with rotation seen by path 2 within 5 km; middle distance): as listed 10.2 of 100 and 7.8 km, 240 s back 16.8 and 6.4 km, 5 km behind 17.6 and 6.3 km, **5 km behind and 3.7 to the right 18.8 and 6.0 km**, 3.7 to the left instead 9.1 and 8.0 km.
- **Counted here:** path 1 moved that way has 179 right marks at 2.8 a day on its 140 newer days (the keeper: 178; as listed 158 and 159).
- **From now on** `rows.load` puts path 1's places there, with the judge's own function, before anything is matched. Path 2's places stay. The second test of the 240 seconds is dropped: it would test a cruder form of what is now the rule.
- **This is a gain of the place, not of the forecast.** So the join's base is path 1 *moved*, or path 2, whichever is better, and ProbTor stands at the better place as well.

**Settled with the keeper (19:18 UTC).** The offset doesn't count among the ten ideas. The comparison of look 1 may be repeated with path 2's version 2 as part of the same look: same days, same three lists, same numbers of marks, places as they were (`AS_LISTED=1 python differ.py …`), nothing chosen by it. All other counts use the judge's version 4.

**The times in this log** had been estimates and ran up to 50 minutes ahead. They are now those of the commits. The order was right all along: every idea was committed before its answer.

## Shared days so far: 42 (2026-12-24, 19:51 UTC)
Path 1 has added 30 days with its network (`storms/shared-days.parquet`). With the 12 from before that makes 42; the join still starts at 60 and with path 2's version 2. Only the shape was checked: all 30 are allowed days, none is a compare day, no gaps. No result was counted on them, also because path 1's own named test includes them; none goes to that session before it has reported.
- **Fixed now, before any count:** the join's input from path 1 stays its second step's chance. That step was learned anew for the 30 days, so its scale differs a little between the two files. If path 1 delivers all newer days from one second step, that file is used.
- Path 1's first chance and its network's values straight into one line, in place of its second step, would be an idea of its own.

## New inputs (2026-12-24, 20:02 UTC)
| Input | From | Its own test, as that session reports it | Here |
|---|---|---|---|
| Low scans of farther radars | `tornado-far`, 6161a64a | not passed: 95 right marks to 92 at 2.7 a day on 80 unread days, 90% [-3 to 10] | not used, not tried; costs none of the ten ideas |
| Measured wind near the ground | `tornado-low-wind`, c6a26856 | stopped at its first gate, beside path 2's chance: the four numbers tell 48 to 53 of 100 pairs apart (50 says nothing); the best one on 34 other days 52.5 [46.9 to 57.9] | not used, not tried |
| Lightning and cloud tops | `tornado-sky`, 459b274c | stopped at its first gate, beside path 2's chance, on 60 days | not used, not tried |

**So no new input is left to add for now (21:03 UTC).** Both gates could see middling effects, not small ones, and both asked only what an input adds to path 2, not to the two paths joined. The place for a new column stays in `join.py`.

**Fixed before any count (21:03 UTC): which version of path 1.** That session is testing a new second step that also reads the network where the tornado usually is (its idea 6). If it passes its own test, the join uses it; if not, the one before. The choice is made by that test alone, never by what the join does with it. If its table then holds the moved places already, they aren't moved a second time.

**Settled (21:26 UTC):** its idea 6 wasn't kept (as many right marks as before, +1), so the join takes `second` from the file with all 420 newer days (tornado-tables, 7db0aa46). That session's named test on 280 of them says the network brings 75 more right marks at 2.7 a day (99% range 24 to 135). `second6` had more early marks at 5 and 8 a day, which wasn't named beforehand: a lead. Trying it here would be an idea of its own, written down first.

## What could still bring the most, and what a live run costs (2026-12-24, 21:25 UTC)
Only to decide where to work next; nothing was chosen or learned, no compare day was used.

**Upper ends.** Sorted from the table of `tornado-missed` (tornado-sky, b5c82d40): 459 tornadoes on 71 open days, both paths at 2.7 marks a day each, 337 missed by both. Each missed one is in one group only.

| Why both miss it | Tornadoes | Of 100 of all 459, at most |
|---|---|---|
| The storm is there, its chance is low (129) or just under the level (30) | 159 | 35 |
| No trace in the national grids | 96 (71 to 133 by what counts as unusual) | 21 (15 to 29) |
| A trace, but no storm or place in either table | 30 | 7 |
| A mark in time, 10 to 25 km off | 26 | 6 |
| A mark, too early or too late | 26 | 6 |

- These are ceilings: they suppose that every one of a group is found without one more wrong mark. On 59 of the 71 days path 1 has no network, so the first group is somewhat too large for today's paths.
- Of the 10 missed ones of EF2 and stronger, 7 had only a low chance, 1 had a chance above path 2's level at some time but no right mark, and 2 weren't in either table.
- **If everything were known earlier** (`ends.py`, each path alone, 2.7 a day): 5 minutes earlier finds 0 to 3 more of 100 tornadoes. But the share of right marks before a warning or without one goes from 19 to 30 and from 14 to 37 of 100 (paths 1 and 2, 59 days), and from 10 to 14 and from 15 to 26 (12 days). So speed helps the fourth limit, hardly the others.

**Cost of path 2 live** (`cost.py`, 90 minutes of 2025-04-02, a very big day, one process): 1.85 GB to download a day, 1.0 second of one core for each step of 4 minutes, 1.5 GB of memory at the peak. The files are there 48 to 68 seconds after their time in the middle. Its trees and its small network weren't measured, nor was path 1's network; that session puts it at about 2 seconds of a core a scan, and 113 scans in the worst hour.

## Path 2's version 2 is here (2026-12-24, 21:55 UTC)
**The join isn't counted yet.** 58 open days are shared now (727 tornadoes, 101 of EF2 and stronger), two fewer than the 60 fixed beforehand. More important: path 2 reads 342 more of path 1's days tonight, and the rule above says that days which come within a day are all counted at once. So there will be one count on nearly 400 days, not a first one on 58 and a second on more. No result of the join on the 58 days was looked at.

**Look 1 repeated with version 2,** as settled with the keeper: same 79 days, same three lists, places as listed. I also ran it at 1.8 marks a day, which wasn't among the first numbers; nothing is chosen by any of it.

| At about 2.7 marks a day each | Both | Only path 1 | Only path 2 | Neither | Wrong marks of path 1 that path 2 shares | and the other way round |
|---|---|---|---|---|---|---|
| version 1 | 27 | 23 | 34 | 145 | 63 of 171 | 50 of 168 |
| **version 2** | **28** | **22** | **30** | **149** | **72 of 171** | **59 of 171** |
| of them EF2 and stronger, version 2 | 14 | 3 | 4 | 10 | | |

| Plain union against path 2 alone, right of 100, version 2 | Union | Path 2 | Difference, 90% | 99% |
|---|---|---|---|---|
| 1.7 marks a day | 30.9 | 26.5 | +4.3 [-4.1 to 8.7] | [-7.1 to 12.4] |
| 3.1 | 24.2 | 21.4 | +2.8 [-1.4 to 7.5] | [-3.7 to 10.1] |
| 4.6 | 21.4 | 17.3 | +4.0 [-0.6 to 6.2] | [-2.4 to 8.1] |
| 8.7 | 13.7 | 13.2 | +0.5 [-0.6 to 3.9] | [-1.6 to 5.4] |

So the answer to the first question stands: of 80 tornadoes that either finds, 28 are found by both. The late files of version 1 hadn't made the difference. The union still isn't clearly better anywhere.

## What exactly is counted when tonight's days are here (2026-12-24, 22:13 UTC, before any result)
- **Days:** all open days that both `storms/newer-days.txt` and `open-days/days.txt` list at that moment, 2023 to 2025. None is dropped for its result.
- **Path 1:** `second` from the file with all 420 newer days (7db0aa46), at the judge's place. **Path 2:** `blend`, version 2 or whatever version comes with the new days.
- **Idea 2 is the version `line`** of `join.py` as it is in the commit before this one: both chances as log odds and whether each path says anything. **Its base is the better of the two paths alone** at 2.7 marks a day on the same days.
- **Idea 3 is `trees 1` and `trees 2` against `line`,** and it needs both. If the line itself fails, the trees are held against the better path alone as well, and then a pass is only a lead.
- `either` is shown and decides nothing. No other setting is tried on these days before both answers are written here.
- Some of these days are also in path 1's named test and in path 2's try 2. The keeper has nothing against that. Path 2's `trees` are not compared with its `blend` here before that session has counted.

## The bar, and forecasts apart from confirmations (2026-12-24, 22:14 UTC, before any result)
The keeper's bar for new counts is 99.5% since 22:11 UTC. The rule for ideas 2 and 3 was pushed at 18:52 UTC with 99%, so by the keeper's word it stays. The 99.5% range is shown beside it, and if the join passes only at 99% that is said.
- **What decides** stays `join.py`'s number, with the days weighted as they are among the free days. Beside it, without weights, stands the common `../tornado-proof/gain.py`, on the files `join.py` writes. If the two disagree, both are told.
- **Right marks are shown in three kinds:** a tornado still to come, one already on the ground, one just over. A gain that lies only in the last two is told as "confirms better", not as "warns better".
- **The reserve:** the 140 open days beside the exam are kept for the joined version with everything that passed, and for a second one with the leads as well, once each, at 99.5%. They are the open days within 2 days of an exam day, and none of path 1's 420 newer days is among them (checked). So a count on the shared days can't touch them.
- **A known weakness:** `second` comes from a step that has learned from the days now being judged. With two chances in a line that hardly matters. If the join passes, it is counted once more with path 1's own inputs in place of `second`, learned anew in each fold.

## Path 1 in the join is now its candidate, idea 6 (2026-12-25, 02:10 UTC, before any result)
Since 00:49 UTC idea 6 is path 1's only candidate, decided by the main session. The keeper asked for this change before the count, and no result of the join has been looked at on any day.
- **Path 1:** `second6` instead of `second`, for the line and for the trees (`newer-days.parquet#second6`), at the judge's place. **The base** is the better of idea 6 and path 2 alone.
- `second` is not counted as well. It is the same count with the version that is really sent, not a new try.
- **Everything else stays** as written on 2026-12-24 at 22:13 and 22:14 UTC: days, path 2's version, the 99% bar with 99.5% beside it, the three kinds of right marks, the reserve.
- If the join passes, the second count with path 1's own inputs, learned anew in each fold, takes idea 6's inputs.
- **Rows with exactly 0** (27,785 of 414,218: storms whose first chance idea 6 puts under 0.004) are dropped while loading. Path 1 says nothing there, as with the older version, whose table has no such rows. The table was picked by the older first step, so it lacks the storms that only idea 6 scores. On 2023-07-08 that is 251 of 1,196 rows, on 2023-03-31 657 of 10,728. Path 1 has delivered the full rows the same night: `storms/newer-days-both.parquet` (tornado-tables, 3e678053). **The count takes `newer-days-both.parquet#second6`.** Checked: 1,196 and 10,728 rows on those two days, and every old row is in it with the same values.

## Path 2's version 3, and how many days there will be (2026-12-25, 02:19 UTC, before any result)
- 162 open days are shared now. 55 more of path 1's days are still read tonight, so the count will have about 217 days, not the nearly 400 named before: only part of what path 2 still reads is among path 1's newer days. It is still one count, when these 55 are there.
- **`blend` stays path 2's chance,** as fixed. That session's own test of the pictures against the trees alone wasn't passed (+2.7 of 100, 90% [-0.1 to 4.6]), and it leaves the choice to this one. Changing now would be a second choice, so `trees` is not counted here.
- The 21 reserve days that version 2 still held are out. None of them was in any count here (checked: neither the 59, the 12 nor the 79 days).


## Pause (2026-12-25, 05:02 UTC)
*Lifted by the main session at 05:05 UTC: the join is counted before path 1 freezes. What holds now stands at the end.*

On the main session's word, nothing runs here until it writes again, after December 28. The join (ideas 2 and 3) is **not counted**, and no result of it has been seen on any day. When it goes on: take path 2's version 4 from tornado-tables, all days that both lists of days share then, path 1 as `newer-days-both.parquet#second6`, and count once by the rules above. Path 1 freezes its version 1 only after that date; the measured delays of the storm lists are in `../tornado-live/TRY.md`.

## Going on, and path 1 with the lists' real delays (2026-12-25, 05:06 UTC, before any result)
*Replaced by the next part, before any result: the keeper's plan and this one crossed. The keeper's holds.*
The pause is lifted the same morning. The main session asks that the join be counted once, before path 1 freezes, and with the delays the live try measured. No result of the join has been seen on any day.
- **Path 1:** the chance of idea 6 from `storms/late-lists/real-plus-1-minute.parquet#chance` (SHA-256 66704db6...) in place of `newer-days-both.parquet#second6`. In it each storm list counts from the upload of the radar's own file plus one minute. The loop read them 58 seconds after that in the middle, at most 121 (`../tornado-live/TRY.md`). That holds for the join and for path 1 alone, which may be the base.
- **It is still one count.** The same count with the old file isn't made beside it.
- **That file holds reserve days too.** Only days that both sessions list as shared are taken from it; the others are dropped while loading, before anything is calculated.
- **Path 2** stays as it is: version 4, `blend`. The live try measured nothing about its delays.
- **Everything else stays** as written before: days, base, line and trees, 99% with 99.5% beside it, without the three biggest days, three kinds of right marks, the reserve.
- If the join passes, the later count with idea 6's own inputs needs those inputs with the same delays, from path 1.
- If version 4 isn't there by 12:00 UTC, the keeper is told before anything is done.

## The count as the keeper has settled it (2026-12-25, 05:07 UTC, before version 4 is opened and before any result)
1. **The count, once, by the fixed rule:** all open days that both sessions list as shared when version 4 is there; path 1 is idea 6, `newer-days-both.parquet#second6`; path 2 is `blend` of version 4; the base is the better of the two alone at 2.7 marks a day; 99% decides with 99.5% beside it; above zero also without the three biggest days; right marks in three kinds.
2. **It also has to hold with the storm lists' real times,** as the main session asks. The same version is counted again on the same days with path 1's rows from `storms/late-lists/real.parquet#chance`, learned in the same folds. It holds if the difference to the better path alone is above zero in the middle, also without the three biggest days. This can only take a pass away, never give one. `real-plus-1-minute`, the closest to how the loop reads the lists, is shown beside it and decides nothing.
3. `line` first. `trees 1` and `trees 2` only against `line`, both needed.
4. A pass isn't the version yet. It then needs its own hand-over (raw files in, rows out, 170 days in at most six hours on 4 cores) and the keeper's run from the raw files before path 1 freezes. Without a pass, path 1 freezes idea 6 alone.
5. The keeper gets the written files (old, new, days) and counts them again with `gain.py`.

The late-list files hold reserve days. Only the shared days are taken from them, the rest is dropped while loading. The 140 days beside the exam stay out of everything.

**Rehearsed at 05:13 UTC** with random chances in place of both paths' on every fourth of the shared days: `join.py`, the 99.5% range (new in `count.py`) and `gain.py` run through in under a minute, and from the real-times file only the listed days are loaded. No real chance was joined or counted.

## Ideas 2 and 3, counted once (2026-12-25, 06:54 UTC): not passed
Path 2's version 4 (tornado-tables 78bef7c3), 232 shared open days, 1,743 tornadoes. None of these days is a compare day, a closed day or a reserve day. Right of 100 at 2.7 marks a day, days weighted as they are among the free days:

| | Right of 100 | Found | EF2+ | More right than path 1 alone, 90% | 99% | 99.5% |
|---|---|---|---|---|---|---|
| Path 1 alone (idea 6), **the base** | 41.0 [32.4 to 50.0] | 29.3 | 64.9 | | | |
| Path 2 alone (`blend`) | 37.2 [30.3 to 44.0] | 28.2 | 60.7 | -3.8 [-7.6 to -0.6] | [-9.6 to 1.3] | [-10.2 to 1.6] |
| **The line** | 43.7 [34.8 to 51.3] | 29.8 | 63.9 | **+2.7 [0.3 to 4.3]** | **[-1.5 to 5.4]** | [-1.9 to 5.7] |
| The line, without the three biggest days | 38.0 (base 35.9) | 30.1 | 60.6 | +2.1 [0.6 to 4.3] | [-0.5 to 5.4] | [-0.7 to 5.6] |
| Trees, two draws | 45.2 and 45.5 | 30.4 | 64.2, 64.5 | +4.2 [0.9 to 5.7], +4.5 [0.7 to 5.9] | [-0.6 to 6.9], [-1.2 to 7.1] | |
| Trees, without the three biggest days | 39.0 both | 30.3 | 61.4, 61.3 | +3.1 [1.3 to 5.4], +3.1 [1.3 to 5.7] | [0.1 to 6.6], [0.1 to 7.0] | |

- **Idea 2 (the line) isn't passed:** the 99% range reaches below zero.
- **Idea 3 (the trees) isn't passed:** against the line +1.5 [-0.6 to 2.5] and +1.8 [-0.6 to 2.7]; against path 1 alone the 99% range reaches below zero too.
- **All are leads:** above zero at 90%, with and without the three biggest days.
- **With the lists' real times** (nothing to take away any more): line +1.7 [-0.5 to 3.5], trees +3.1 and +3.6. With real times plus one minute: line +2.6 [-0.1 to 4.2].
- **The common `gain.py`, days not weighted, is less sure:** line 369 right marks against 359, +10 [-16 to +37] at 90%; trees +6 [-23 to +36]. Tornadoes still to come: +19 [+2 to +38] for the line; already on the ground: -12 [-27 to +3]. So the lead is much weaker there, and by that count alone it wouldn't be one.
- **Seen beside it, deciding nothing:** at 5 and 8 marks a day the line is above path 1 also at 99.5% (+2.3 [0.6 to 4.9], +3.4 [1.7 to 4.9]). That is not the number that was fixed beforehand. Whoever wants to use it has to write it down first and count it on other days.
- **`either`,** shown only: +3.7 [0.9 to 4.8], 99% [-0.2 to 5.8].

**What follows, by the plan:** path 1 freezes idea 6 alone. These 232 days are used up for the join. The reserve hasn't been touched and stays closed.

`counted/`: the days and each list's rows from a chance of 0.2 on, for `gain.py`. The levels at 2.7 marks a day lie between 0.46 and 0.53, and the cut file for path 1 against the line gives exactly the same count as the full one.

## A lead, named for a later count (2026-12-25, 06:57 UTC, before that count)
*Void since the same morning: the keeper had already named it at 06:58 UTC, more strictly (`VERSION-2.md` on tornado-look-test: marks with a tornado still to come at 5 a day, 99%, 307 days). Only that rule holds. No day of it had been read.*

By GAIN.md's rule 5, once more, unchanged, on days that nobody has looked at for it.
- **What:** `line` as counted this morning, against idea 6 alone. **The number: right marks at 5 a day.** 8 a day is shown and decides nothing.
- **Learned from** the 232 days of `counted/days.txt` and nothing else, leaving out for each judged day the days within 3 of it. Path 2 is `blend` of version 4 or, if that is what goes on by then, a later version, named before the count.
- **Days:** those of `storms/newer-days.txt` that path 2 hadn't read by version 4 (188), once it has read them all. Not the reserve.
- **It counts if** the 90% range lies above zero there too, and the middle also without the three biggest days. At 5 marks a day the four limits of RULES.md have to be looked at anew; this says nothing about them.

## Where the two paths differ on the used days: what will be looked at (06:57 UTC, before looking)
Asked by the main session, only to know what a second opinion would have to bring. No model, no choice, no new day: the 232 days, idea 6 and `blend` alone, each at 2.7 marks a day.
- **Tornadoes** found by both, only one, neither. **Wrong marks** that both make (same storm, `together` in `differ.py`) or only one.
- **For each:** EF2 and stronger, length of the path; distance to the nearest radar; hour by the sun; winter half of the year; a tornado warning in force at the place and time; the listed storm there (within 15 km, the last 10 minutes): its rotation rank, its speed; and by the nearest radar's list, whether other storms of 45 dBZ or more stand within 75 km: alone (none or one), in a row (five or more, their spread at least 2.5 times longer than wide), or in a group. That is a rough measure of a line. Wrong marks also: a tornado within 25 km and an hour.
- **How close the other path was:** its highest chance within 10 km in the half hour before, against its own level.
- 90% ranges over blocks of 5 days for the difference between "only path 1" and "only path 2". With so many rows some will stand out by chance.

## Where the two paths differ on the used days (2026-12-25, 07:28 UTC; `where.py`)
232 days, 2.7 marks a day each; 1 is idea 6, 2 is `blend`. Nothing is chosen by it.

**Tornadoes**

| Of 100 | only 1 | only 2 | both | neither | only 1 minus only 2 |
|---|---|---|---|---|---|
| number | 190 | 174 | 338 | 1041 | |
| EF2 and stronger | 18 | 16 | 37 | 5 | +2 [-6 to +9] |
| path of 5 km and longer | 57 | 42 | 69 | 35 | +15 [+5 to +26] |
| on the ground 10 minutes and longer | 33 | 27 | 54 | 15 | +6 [-1 to +14] |
| nearest radar beyond 80 km | 36 | 48 | 45 | 49 | -12 [-22 to -1] |
| beyond 120 km | 8 | 17 | 9 | 20 | -9 [-17 to -1] |
| 7 pm to 7 am by the sun | 44 | 46 | 46 | 42 | -2 [-14 to +9] |
| 4 to 9 pm | 42 | 45 | 53 | 36 | -3 [-17 to +9] |
| October to March | 26 | 16 | 25 | 15 | +11 [-0 to +22] |
| warning in force there | 69 | 76 | 84 | 43 | -7 [-18 to +2] |
| listed storm within 15 km | 100 | 99 | 100 | 96 | +1 [+0 to +3] |
| of those: rotation rank 5 and more | 89 | 95 | 99 | 65 | -6 [-11 to -1] |
| of those: 40 knots and faster | 25 | 28 | 31 | 27 | -3 [-13 to +6] |
| of those: alone | 3 | 8 | 4 | 4 | -5 [-10 to +0] |
| of those: in a row | 36 | 35 | 36 | 39 | +0 [-8 to +8] |
| of those: in a group | 61 | 56 | 60 | 57 | +5 [-4 to +13] |

**Wrong marks**

| Of 100 | only 1 | only 2 | both (of 1) | both (of 2) | only 1 minus only 2 |
|---|---|---|---|---|---|
| number | 411 | 469 | 261 | 265 | |
| tornado within 25 km and an hour | 23 | 24 | 36 | 36 | -1 [-5 to +4] |
| nearest radar beyond 80 km | 56 | 44 | 47 | 46 | +12 [+4 to +18] |
| beyond 120 km | 15 | 18 | 12 | 11 | -3 [-10 to +3] |
| 7 pm to 7 am by the sun | 46 | 45 | 49 | 49 | +1 [-8 to +9] |
| 4 to 9 pm | 39 | 52 | 47 | 49 | -13 [-21 to -6] |
| October to March | 33 | 20 | 21 | 22 | +13 [+4 to +23] |
| warning in force there | 38 | 45 | 65 | 69 | -7 [-13 to -0] |
| listed storm within 15 km | 100 | 100 | 100 | 100 | +0 [+0 to +1] |
| of those: rotation rank 5 and more | 94 | 94 | 99 | 99 | +0 [-3 to +3] |
| of those: 40 knots and faster | 35 | 29 | 29 | 28 | +5 [-1 to +12] |
| of those: alone | 4 | 10 | 6 | 7 | -5 [-11 to -2] |
| of those: in a row | 30 | 35 | 33 | 30 | -5 [-11 to +1] |
| of those: in a group | 65 | 55 | 61 | 63 | +11 [+5 to +17] |

**How close the other path was,** its highest chance there in the half hour before, against its own level:

| | Number | Said nothing | Under half | Half to just under | Above |
|---|---|---|---|---|---|
| Tornado only path 1 finds: path 2 | 190 | 14 | 101 | 50 | 25 |
| Tornado only path 2 finds: path 1 | 174 | **55** | 56 | 41 | 22 |
| Neither finds: path 1 | 1,041 | **513** | 409 | 92 | 27 |
| Neither finds: path 2 | 1,041 | 330 | 564 | 123 | 24 |

"Above": the chance was high enough there, and still no mark was right about that tornado. Why wasn't looked at; an earlier mark that still held, or a time or place just outside, are likely reasons.

**What stands out**
- **They aren't two kinds of tornadoes.** EF2, hour, line or group, speed: hardly any difference between those only one finds. Three do stand out: those only path 1 finds have longer paths (5 km and more: 57 against 42 of 100), those only path 2 finds are farther from the radar (beyond 80 km: 48 against 36), and path 1 does it a little more in the winter half.
- **Wrong marks** that only path 1 makes are more often beyond 80 km (56 against 44), in the winter half and in a group. Those only path 2 makes come more often between 4 and 9 pm (52 against 39).
- **Both paths' wrong marks look alike, and 39 of 100 are the same.** Of those, about two thirds stood under a tornado warning, and 36 of 100 had a tornado within 25 km and an hour. The forecasters were taken in by the same storms.
- **6 of 10 tornadoes are found by neither,** 1,041 of 1,743. They are weak and short (5 of 100 EF2 and stronger, a third with a path of 5 km), 57 of 100 had no warning, and half are beyond 80 km. 96 of 100 did have a listed storm within 15 km, but only 65 of 100 of those had a rotation rank of 5 or more.

**What a better second opinion would have to bring**
1. Something about storms that path 1 throws out at once: at half of the tornadoes neither finds it had said nothing at all (first chance under 0.004), at 3 of 10 of those that only path 2 finds as well. A second opinion that only looks at path 1's surest storms can't help there.
2. For the wrong marks: something the radar's rotation doesn't show, because both paths and the forecasters agree on about a quarter of path 1's (39 of 100 shared, 65 of 100 of those under a warning).
3. Better sight beyond 80 km from the radar, where path 1 makes more of its wrong marks and finds less.

With so many rows a few of these differences are chance; none was fixed beforehand as a test.

## Version 2: the line is frozen before its days are read (2026-12-25, 07:29 UTC)
The rule is the keeper's `VERSION-2.md` (tornado-look-test, 4d3d5ff5). Path 2 hasn't read any of the 307 days yet, and nothing of them was opened here but their dates.
- **`version-2-line.json`** (SHA-256 191766f0...): the five lines of this morning's count, learned only on its 232 days. `version2.py say` makes both lists for `gain.py` from what the paths said and reads no truth. On the 232 days it gives this morning's `line` and `one` again, to the last digit.
- **Path 1's rows** for all 307 days: `storms/late-lists/as-counted.parquet#chance`, one file for the 188 and the 119. On the 232 days it is the same as `newer-days-both.parquet#second6` (largest difference 0.00005, rounding).
- **Path 2 delivers** day, t, lat, lon, east, north, id and `blend` for places of 0.01 or more. That is all the join takes; smaller ones were always dropped.
- **With the lists' real times:** the same frozen lines on path 1's rows from `real.parquet`, not learned again, because one fixed version has to stand both. This morning they were learned again; so this is a little stricter.
- The days, all 307, are allowed, and none is among the 232.
