# When and where to speak

The chances stay as they are ("net-line", `second` in `storms/newer-days.parquet` on tornado-tables). Only the rule that turns them into marks is looked at. The common judge's 10 km, its 5 minutes before to 30 after, and the 30 minutes a mark holds stay. Everything stands at `at_tornado`. `../tornado-proof/GAIN.md` binds: at most ten tries, each written here and pushed before its result. Times are from the clock, UTC.

Choosing: the 140 days of `chosen-140.txt`. The other 280 days of the table stay shut (`common.py` refuses them) until the keeper has said which days count, and then for one count.

## Step 0: sorting the wrong marks (written 2026-12-24 22:08, before the count)
Marks of today's rule at 2.7 a day on the 140 days. Explains only, no try. Each wrong mark goes into the first group that fits, going by all tornado minutes and the mark's place moved on (or back) with its motion:
1. **time only:** a tornado within 10 km of the moved place, but earlier than 5 minutes before or later than 30 after, up to 60 minutes either way;
2. **place only:** in the right minutes, 10 to 25 km from the moved place;
3. **both:** within 25 km and 60 minutes, but neither of the above;
4. **nothing near.**

Beside it, what would have made the wrong ones right, each an upper end that knows the future:
- **wait:** a later row of the same storm, up to 10, 20 or 30 minutes on, would have been right;
- **sooner:** an earlier row of the same storm, up to 10, 20 or 30 minutes before, would have been right;
- **place:** some shift of the mark by up to 5 or 10 km, any direction, would have made it right; and the best single shift for all marks;
- **motion:** standing still, or the motion of the storm's rows of the last 30 minutes, instead of the list's.

An upper end alone proves little, because a second chance is also a second draw. So for "wait" the same is counted the other way round: how many right marks would have become wrong by waiting as long.

### What came out (22:10)
`step0.txt`. 378 marks, 177 right (the count of tornado-ai-2's log, so the rows and the judge are the same), 201 wrong:

| group | wrong marks |
|---|---|
| time only: tornado at the place within 60 minutes | 64: over already 58, still to come 6 |
| place only: in time, 10 to 25 km off | 16 |
| both | 14 |
| nothing near | 107 |

- **Upper end:** 68 of the 201 could be mended by someone who knows the future, with a mark within 30 minutes on the same storm's rows or a place up to 10 km off. That would be 245 right marks instead of 177. 107 have nothing near and no rule for speaking can help them.
- **The wrong ones in time are too late, hardly ever too early:** 58 to 6. So waiting is the wrong way: if everybody waits 4 minutes, 8 wrong marks become right and 20 right ones wrong, and 3 right ones are lost. 10 minutes: 13 against 42 and 14.
- Sooner would have helped 21 (10 minutes), 33 (20) or 40 (30 minutes), but there the chance was below the level, and lowering it costs marks elsewhere.
- **Place:** one shift for all brings 3 more at best (2 km ahead, 2 km left, picked out of 81), any shift up to 5 km could mend 27, up to 10 km 32.
- **Motion:** standing still 166, the storm's own mean of 30 minutes 179, the list's 177. Nothing there.

**Added after that** (`more.py`, `step0-more.txt`; ways of looking, no tries): 160 of the 378 marks repeat an earlier one at the same storm or within 15 km of it in the last 90 minutes. They are right as often as first ones (80 of 160, 97 of 218), so simply forbidding them loses. After a wrong mark a repeat is right in 18 of 65, after a right one in 62 of 95, but nobody knows at that time which it was. Rising or jumping chances are not right more often than others (jump of 1 or more in log odds: 76 of 173; falling or level: 25 of 34). With three or more other storms near half the level within 40 km: 5 of 19.

## The tries (written 2026-12-24 22:10, before any of them has run)
All on the 140 days, everything learned in the usual folds (`date.toordinal() // 14 % 5`), 3 days clear. A learned score takes the place of the chance and goes through the same judge at the same number of marks. Inputs are only the course of the chance itself: the chance now (log odds), its highest and mean of the last 10, 30 and 60 minutes, its change over 5 to 15 minutes and since the last row, minutes since its highest value of the last hour, minutes the storm has been known and how many of the last 30 it was above half the level, the highest chance of other storms within 40 km in the last 10 minutes and how many are above half the level, minutes since today's rule last began a mark at this storm, age of the network's look, km to the radar, speed. Learned from the rows with a chance of 0.02 or more. No setting is tuned.

1. **Line:** logistic regression towards "right if begun now" (C = 0.05).
2. **Trees:** the same goal and inputs, small trees (7 leaves, at least 300 rows a leaf, 200 rounds of 0.03).
3. **Now or one look later:** as 2, and a second set of trees towards "right if begun at this storm's first row 4 or more minutes on" (none within 12 minutes: not right). A storm speaks only when the first chance is at least as high as the second.
4. **Place:** today's chance, but the mark moved by a learned shift, ahead and to the right, up to 5 km. Learned by trees of the same size from the rows with a chance of 0.1 or more that have a tornado within 20 km in the right minutes; inputs km to the radar, speed, direction, minutes known, and the network's value at the place minus the one at the list's place.

**What decides here:** right marks at 2.7 a day minus today's 177. The best of the four goes on to the one count on other days only if it has at least 12 more and the 90% range (10,000 draws of blocks of 5 days) lies above zero. 12 is 7 of 100; less than that could hardly be shown with a 99% range on 280 days (idea 6 of tornado-ai-2 had -34 to 34 there). If none gets there, it's a no, and the counting days stay shut.

**A weakness known beforehand:** `second` on the days that are learned from came from folds that had learned from the judged days. It is a line with three numbers, so that hardly matters (GAIN.md); a version that passes is counted with that step learned again for each fold.

### The four tries (22:11)
`tries.txt`. 378 marks each, today's rule 177 right:

| | right | more | 90% | 99% | without the three biggest days |
|---|---|---|---|---|---|
| 1 line | 186 | +9 | 0 to 18 | -6 to 24 | +12 |
| 2 trees | 186 | +9 | -2 to 20 | -9 to 26 | +13 |
| 3 now or one look later | 185 | +8 | -4 to 19 | -12 to 26 | +13 |
| **4 place** | 191 | +14 | 3 to 26 | 0 to 35 | +6 |

By the rule try 4 goes on. Waiting (3) adds nothing to 2.

**Try 5, written 22:11 before it has run, and a change of the rule above that I say openly:** the rule spoke of the best of four. Tries 1 and 4 change different things, when and where, so both together are tried once: the score of 1 (the simpler of two equals) at the place of 4, nothing else changed. If it has more right marks than 4 and meets the same bar (12 more, 90% above zero), it goes to the count instead of 4; otherwise 4 goes. No further tries after that.

**Try 5 (22:12):** 190 right (+13, 90% 2 to 25, without the three biggest days +13). Not more than try 4 (191), so by the rule **try 4, the learned place, goes to the count** and there are no further tries. Five are used.

## The one count (plan written 2026-12-24 22:12, before it; days as the keeper says)
- **Version:** try 4 unchanged (`tries.py`, `count.py` of this commit). The chances and the moment of speaking are today's; only the mark's place moves, by a learned shift of up to 5 km ahead and to the right of `at_tornado`.
- **Learned** in the usual folds, 3 days clear, on all 420 days of the table, as the second step of "net-line" is. The shift doesn't learn from the chance (it only picks the rows of 0.1 or more), so the weakness named above doesn't touch it.
- **Days:** proposed, the 280 days of the table that aren't in `chosen-140.txt`. They were counted before for the network and for idea 6, and chose nothing here.
- **The one number:** right marks at 2.7 a day, learned place minus today's place. It passes if the 99% range (10,000 draws of blocks of 5 days) lies above zero and the middle value stays above zero without the three biggest days.
- **Shown beside it, deciding nothing:** early right marks, other numbers of marks, and ProbTor at the same storms with the same shift. That is a stand-in, not the judge's "ProbTor, listed storms": the highest ProbTor within 10 km at the storms of our table (98 right on the 140 days, where the judge's has 113 in tornado-ai-2's log).
- By GAIN.md, point 6, a gain here is **a gain of the place**, not of the forecast. It says where to draw the mark, not that a storm is known to be dangerous any better.
- Once. If it fails, today's place stays.

Rehearsal on the 140 days (`rehearsal.txt`): 191 to 177 at 2.7 a day, as in the tries. The shift moves ProbTor's stand-in by +1 there. The learned shift is small: 1.2 km ahead and 0.7 to the right in the middle, 90 of 100 between -3.1 and 5 ahead and -2.3 and 3.7 to the right. Without the three biggest days the gain on the 140 days is only 6 (90% 0 to 13), so I expect a close call at best.

### The keeper's answer, and the plan as it now stands (2026-12-24 22:13, before the count)
Days: all 280 others, one version, once; the 140 days beside the exam stay untouched. This replaces the bar above:
- **The one number:** right marks at 2.7 a day, learned place minus today's place, counted with the common `gain.py` from `tables.py`.
- **Passed** if the **99.5% range** lies above zero, the middle value stays above zero without the three biggest days, and the marks with a tornado **still to come** don't fall (middle value, with and without the three biggest days).
- **A lead** if only the 90% range is above zero (and the rest holds): it goes to the joining session and isn't counted again. Otherwise a **no**.
- **ProbTor's stand-in** gets a shift of its own, learned the same way from its rows of 30 and more, without the network's map. Beside it only.
- **The second step isn't learned again for each fold,** though I had written that before: try 4 doesn't learn from its chance, which only picks the rows (0.1 and more) the shift is learned from, and the chance that ranks the marks is the same in both versions.

Rehearsal with these tools on the 140 days: `rehearsal-gain.txt`, to come +8, without the three biggest days +4.

### The result (2026-12-24 22:14): no
Counted once on the 280 days, 1,080 tornadoes, commit 095d5958 (`count.txt`). Today's rule comes out as in the keeper's own count (286 right: 139 to come, 116 on the ground, 31 over).

| at 2.7 marks a day | today's place | learned place | difference | 99.5% | 90% | without the three biggest days |
|---|---|---|---|---|---|---|
| **right marks (the one number)** | 286 | 291 | **+5** | **-25 to 29** | -11 to 20 | +9 (90% -1 to 19) |
| to come | 139 | 141 | +2 | -16 to 18 | -8 to 12 | +5 |
| on the ground | 116 | 115 | -1 | -17 to 13 | -10 to 7 | +1 |
| just over | 31 | 35 | +4 | -4 to 13 | -1 to 9 | +3 |
| before a warning or without one | 42 | 42 | 0 | -11 to 10 | -6 to 6 | +2 |
| tornadoes found | 297 | 307 | +10 | -2 to 26 | 2 to 18 | +9 |

- **Not passed, and not a lead either:** the 90% range of the named number has zero in it. The +14 on the 140 days was mostly the luck of the best of five. Today's place and today's rule stay.
- **Not named beforehand, so it decides nothing:** at 5 a day 399 to 378 right marks, +21 (99.5% -2 to 46, 90% 7 to 35), 16 of them still to come. The one number is the one that counts, and these days are used up for this idea.
- **ProbTor's stand-in** gains as little from a learned place: 120 to 118 (99.5% -8 to 16). With both moved net-line has 291 to 120. ProbTor's whole numbers don't let it make exactly 2.7 a day (2.52), and it isn't the judge's "ProbTor, listed storms", so the lead isn't quotable from here.

**What was learned about when to speak**
- Ranges for step 0 are in `step0-ranges.txt` (added after the count, on the 140 days).
- More than half of the wrong marks have no tornado within 25 km and 60 minutes. A rule for speaking can't mend them.
- Most of the rest come when the tornado is over, not before it. Waiting makes that worse, and speaking sooner needs a chance that rises sooner: that is a matter of the model, not of the rule.
- Learning from the course of the chance brought 8 or 9 more right marks of 177 on the choosing days (tries 1 to 3), none with its 90% range clearly above zero.

**Not tested:** tries 1, 2, 3 and 5 on any other days; the course of the chance as an input of the second step itself; a rule of its own for 5 or 8 marks a day; the judge's own ProbTor with these rules; the days since ProbSevere 3 apart; more than one setting for each try.
