# The second step: does the network's score make better marks?

Written 2026-12-25 02:09 UTC, after the gate (GATE.md, passed) and before anything here is learned or counted. `../tornado-proof/GAIN.md` binds.

## The one version
- **Which rows get pictures:** rows of `newer-days.parquet` with a first chance of 0.02 or more (the network learned from no others) and a `second` of 0.05 or more. The level at 2.7 marks a day is 0.23, so a row below 0.05 would need six times the odds to matter. The radar within 150 km that works, newest look and those near 6 and 12 minutes before, everything as in the gate. That is about 42,000 rows and roughly 18,000 scans (140 days about 7,700, the 280 about 10,000).
- **The score:** network A of `nets2/`, unchanged: the mean of its five. They learned from 2020 to 2022 only, so no day here is known to any of them.
- **The step:** path 1's own ("net-line": a logistic line, same function and strength, its seven inputs: first chance, ProbTor and five of the TorNet network) with A's score as the eighth. Goal: the table's `right`, as in path 1. Learned only from the rows that have a score, in the usual five folds, 3 days clear, on the 420 days. Rows without a score keep `second`.
- **Not on top of `second`.** It only picks the rows that get a picture.

## The one number
Right marks at 2.7 a day, new minus net-line, on the 280 other newer days, once, with `gain.py`. It passes if
1. the 99.5% range lies above zero,
2. the middle value stays above zero without the three biggest days,
3. "to come" doesn't fall, with and without those days,
4. it is also ahead (middle value) of **the same step without A**, learned from the same rows. Otherwise the gain would come from learning that line on fewer rows, not from the pictures.

## Before it, on the 140 choosing days
A rehearsal of exactly this version, learned in folds on the 140 alone. It counts as try 8 of ten. If it has fewer right marks than net-line there, the 280 days stay shut and it is a no. Otherwise it goes on unchanged. From about 37 more right marks on, the 280 days show a gain; with fewer it may well be there and not be shown.

## Shown beside it, deciding nothing
The three kinds, 5 marks a day, marks before a warning, found tornadoes, and ProbTor at the same places. The 140 days beside the exam, the closed days and the compare days stay untouched.

## Changed after tornado-scans' reading (2026-12-25 02:11 UTC, before anything was learned or counted)
- **The rehearsal's opponent.** `second` was learned on 420 days, my step in the rehearsal only on the 140, so it could lose for that reason alone. The rehearsal is therefore decided against **the same step without A**, learned from the same rows and days: A has to give more right marks at 2.7 a day (middle value). Net-line is shown beside it. On the 280 days nothing changes: there net-line is the opponent, and the step without A comes second.
- **Two scales, one level.** Rows without a score keep `second` in both. Before marks are counted: chances said against what happened, for the rows with a score, on left-out folds. If the sum of the new chances is more than a tenth off the number of right rows on the 140 days, I stop and say so.
- **In time.** All five networks take 0.02 seconds for a storm on one core (0.3 for twenty). A look counts from 55 seconds after its last ray; the 40 seconds of calculation in `known` have room for that.
- `second.py` gives `second` again from path 1's own fold models: largest difference 0.0005, from rounding.
- 140 days: 19,256 rows, 6,493 scans.

## THE PLAN AS IT NOW STANDS (2026-12-25 02:11 UTC, the keeper's answer; before anything was learned or counted). It replaces what differs above
- **Base: idea 6** (`second6`, path 1's candidate since tonight: trees that also read the radar at the tornado's usual place), no longer net-line. A gain that idea 6 already has would be worth nothing. The keeper looked at the gate's scores against it: at the same chance of idea 6, A still wins 64.7 of 100 pairs (99% 57.1 to 70.3). They also counted the gate again with their own truth and pairs: A 67.2 (58.5 to 72.9), B 66.1, control 54.1.
- **New version:** a logistic line of two numbers, the log odds of `second6` and A's score, no squeezing, towards the table's `right`; the usual folds, 3 days clear, only from rows that have a score. Rows without one keep `second6`. Pictures for rows with a first chance of 0.02 and a `second6` of 0.05 or more.
- **The one number:** right marks at 2.7 a day on the 280 days, new minus idea 6, once, `gain.py`: 99.5% range above zero, above zero without the three biggest days, "to come" not falling, with and without them. The step without A falls away: one number alone doesn't change the order.
- **Rehearsal** on the 140 days against idea 6 (try 8): more right marks (middle value), or the 280 stay shut. Idea 6 was the best of twelve on just these days, so it looks too good there.
- **Said against happened** only on the 140 days, before the rehearsal; more than a tenth off and I stop.
- **Shown beside it:** the three kinds, marks before a warning, tornadoes marked 10 and 15 minutes before touchdown, 5 marks a day.
- The 280 days' scans may be read now, but no score meets an outcome before the rehearsal is through.

**Goal corrected, 2026-12-25 02:13 UTC, tried with invented scores only:** learned towards "a mark is right at the tornado's usual place" (`base.py`, the common judge), not the table's `right`, which is judged at the list's own place. Idea 6 was learned towards the former. With the latter, rows with a score would have said 3,402 right rows where idea 6 says 4,570, and rows without a score would have been put before them. With the right goal and a score that knows nothing, idea 6 keeps its weight of 1.0 and the chances fit (said 4,518, happened 4,616).

**Scans:** 140 days 9,037; the 280 days in two halves by every second day, 4,707 and 7,452 (`handover2/` is the second half: moments without truth, and jobs).

**Full rows (2026-12-25 02:13 UTC, from the keeper, found by tornado-together):** `newer-days.parquet` lacks the storms that only idea 6 scores, and a `second6` of 0 means "not scored". The rehearsal and the count wait for path 1's full rows of idea 6; rows of 0.05 and more that are new there get their pictures too.

**Before the rehearsal, after tornado-scans' second reading (2026-12-25 02:14 UTC):** if more than 5 of 100 rows that should have a score have none, I look for the reason first. `gain.py` runs without `--listed` (the places are moved already). Once the full rows are there, every scored row has to be found again with the same first chance and place; new rows get their pictures in a folder of their own.

**Ready for the rehearsal (2026-12-25 03:03 UTC; tried with invented scores once more, no real one has met an outcome):** `second.py` now reads `newer-days-both.parquet` (every row idea 6 scores). The rows it adds have a first chance under 0.004 and so get no pictures; nothing new had to be read. 140 days: 446 of 25,679 rows without a score (1.7 of 100). All scored rows found again, same first chance and place. My truth and path 1's `right_there` agree in 174,155 of 174,159 rows. The scores of the second half of the 280 days are there too (tornado-scans-scores, 70e7d7ee), unopened.

## THE REHEARSAL (2026-12-25 03:03 UTC, try 8 of ten): **NO. The 280 days stay shut**
Idea 6 with the pictures' score against idea 6 alone, 140 choosing days, 2.7 marks a day, learned in folds on days the step hadn't seen (`rehearsal-gain.txt`):

| right marks | idea 6 | with A | difference | 99.5% range | without the three biggest days |
|---|---|---|---|---|---|
| **all (decides)** | 199 | 196 | **-3** | -14 to 6 | -2 |
| to come | 86 | 93 | +7 | -8 to 25 | +1 |
| on the ground | 98 | 91 | -7 | -28 to 7 | 0 |
| just over | 15 | 12 | -3 | -12 to 3 | -3 |
| before a warning or without one | 9 | 9 | 0 | -7 to 7 | -1 |

At 5 a day 278 and 274 (-4, 99.5% -21 to 11), found tornadoes 276 and 262. The plan asked for more right marks than idea 6 (middle value); there are fewer. So it ends here: nothing of the 280 days has been counted, the scores made for them are never used, my own half of the reading was stopped.

The chances themselves fit (said 4,446, happened 4,537), and every fold gave A real weight (0.53 to 0.83 beside 0.81 to 0.91 for idea 6). It isn't a mistake of scale.

**"To come" +7 is not a result.** It wasn't the named number, its range holds zero, and it is +1 without three days.

**Why the gate passed and this didn't** (`why.py`, the gate's rows against idea 6; explains only): in how many of 100 pairs A is higher for the storm with a tornado to come, by idea 6's chance:

| idea 6's chance | tornadoes, days | A | 99% range |
|---|---|---|---|
| all | 273, 35 | 63.8 | 55.3 to 69.7 |
| below 0.05 | 116, 29 | 63.6 | 52.8 to 72.1 |
| 0.05 to 0.15 | 142, 30 | 67.0 | 58.9 to 72.6 |
| 0.15 to 0.3 | 88, 23 | 56.6 | 46.3 to 66.9 |
| 0.3 and more | 74, 19 | 61.7 | 45.6 to 71.4 |

What A knows is shown only below 0.15. Marks at 2.7 a day begin at 0.42. A doubles or triples a small chance at best, which isn't enough to reach the marks, and up there it isn't shown to know anything that idea 6 doesn't. The upper bands are thin, so "not shown", not "nothing".

Not tested: B in the second step, other numbers of marks than 2.7 and 5, path 2's pictures, the 280 days.
