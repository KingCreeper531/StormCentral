# Log: motion and meetings

Plan, numbers and limits: `PLAN.md`. Times from the clock, UTC. Tries used: 0 of 10.

- **2026-12-24 22:07 to 22:18** Storm lists and pictures of the 140 choosing days are being fetched. The keeper gave the days: gate on the 140, one count on the 280 others at the 99.5% range.
- **Measuring code tried on 2023-01-24, 2023-02-16, 2023-03-24 and 2023-06-10, without any tornado.** The rule for a merger was made stricter once, after eight series of pictures (`PLAN.md`). The motion is only taken while a cell keeps its number, after a check on 14 days.
- Plan and gate code pushed before any tornado was read.

## Before the gate (22:58 UTC, no tornado read yet)
37,341 rows of 11,800 storms; 116 of the 140 days have a storm with a chance of 0.01 or more.

**Are the "mergers" real?** 40 series of pictures drawn at random from 171 mergers on eight days, looked at by one viewer, an AI, before any tornado was read (`sheet.py`). One was drawn twice. Of 39: **23 real** (59 of 100, 95% range 43 to 73), 5 not (cells of a chain or two bands that stay apart), 11 unclear (a small echo at the edge of a rain line). Many real ones are a line catching up with a cell ahead of it. How many mergers are missed wasn't counted.

**The smallest effect the gate can see** (80 of 100 chance to pass the strictest of eight tests; outcomes made up from the chance itself):

| number | rows that have it | odds ratio |
|---|---|---|
| right | 14,946 | 1.27 for a standard deviation |
| along | 14,946 | 1.22 |
| right_more | 5,918 | 1.41 |
| met | 36,042, 1,112 yes | 1.95, yes against no |
| meets | 36,042, 3,329 yes | 1.52 |
| crowd | 37,095 | 1.19 |
| inflow | 37,095 | 1.17 |
| end | 37,095 | 1.13 |

So only middling effects can be seen, and for mergers only a large one. Numbers 1 to 3 are missing for 60 and more of 100 rows, because the cell had just got a new number, jumped or has too few neighbours.

**A mistake found by this:** at first the regression didn't settle and gave ranges far too narrow (a visible effect of 1.03). Fixed before any tornado was read; it now gives the same numbers as scikit-learn, stops with an error if it doesn't settle, and finds a planted effect of 1.30 again (1.34).

## The gate (23:01 UTC, plan and visible effects pushed before in e1ee8e9f)
385 tornadoes behind 851 rows with one still to come; 814 rows left out because one near had already begun. Odds ratios at the same "net-line" chance, for a standard deviation or yes against no; 95% ranges; `gate.json`.

| number | expected | odds ratio | p after Holm | halves | without the 3 biggest days | |
|---|---|---|---|---|---|---|
| **end** | less | **0.66 (0.57 to 0.79)** | below 0.001 | 0.66, 0.64 | 0.75 | **stands out** |
| inflow | less | 0.74 (0.59 to 0.93) | 0.067 | 0.86, 0.66 | 0.83 | not by the rule |
| crowd | less | 0.82 (0.71 to 0.95) | 0.067 | 0.83, 0.82 | 0.79 | not by the rule |
| right_more | more | 0.83 (0.71 to 0.95) | 0.081 | 0.80, 0.86 | 0.79 | the other way round, not clear |
| along | less | 0.95 (0.82 to 1.09) | 1 | 0.92, 0.98 | 0.91 | nothing |
| right | more | 0.99 (0.85 to 1.12) | 1 | 0.88, 1.07 | 0.98 | nothing |
| meets | yes | 1.04 (0.81 to 1.31) | 1 | 1.23, 0.92 | 1.17 | nothing |
| met | yes | 0.86 (0.38 to 1.26) | 1 | 0.95, 0.80 | 0.62 | nothing; 20 rows of 1,085 with a tornado |

So a storm with strong echo to its left and little to its right (seen along the ordinary storms' motion) has more tornadoes than its chance says. Mergers and the storm's own odd motion show nothing here; large effects of mergers aren't ruled out by 20 rows.

## Try 1 of 10: "net-line-end" (rule, 23:01 UTC, before anything of the 280 days is fetched)
- **The version:** the seven inputs of "net-line" and `end` as the eighth, in the same regression (`train.Line`, c = 1), learned towards the same "right" on the 420 days of `newer-days.txt` in the usual five folds, 3 days clear, rows with a first chance of 0.004 or more. `end` for every row, from the newest picture and lists that were there 30 seconds before `known`; missing: the middle value, as for the others. Nothing is tuned, no other version is looked at.
- **Against:** "net-line" as published (`second`). First it is learned again here the same way; it has to come out the same as `second`, or I look for the mistake before counting.
- **The one number:** right marks at 2.7 a day on the 280 days that chose nothing, new minus old, both moved by `at_tornado`, with `gain.py` of the keeper. **It counts** if the 99.5% range (10,000 draws of 5-day blocks) lies above zero and the middle value stays above zero without the three biggest days. Above zero only at 90%, and without the three biggest days: a lead for the joining session.
- **Shown beside it, deciding nothing:** the kinds of right marks, early ones, tornadoes found, 5 marks a day.
- `inflow` and `crowd` didn't pass and aren't used.

## What is behind `end`? (rule, 23:11 UTC, before its result and before the count; asked by the parent session)
Only explains, on the 140 days, same rows and truth as the gate. The version named above doesn't change, whatever comes out.
- **One more number, `near_right`:** km to the nearest strong echo (45 dBZ and more, at least 32 km2 in one piece) in the quarter to the storm's right, 15 to 100 km away; none: 100.
- Three fits: `near_right` alone, and `end` and `near_right` together. **It is the place itself** if `end` stays clear of 1 (95%) beside `near_right`; **it is only the distance** if `end` isn't clear any more and `near_right` is. Anything else: can't be told apart.
- Shown beside it: the amount of strong echo on the right and on the left as two numbers.

**Its result (23:17 UTC, 36,127 rows; odds ratios for a standard deviation, 95% ranges): the place itself, not the distance.**

| fit | |
|---|---|
| `end` alone | 0.66 (0.57 to 0.79) |
| `near_right` alone | 1.17 (1.01 to 1.33) |
| both together | `end` 0.66 (0.56 to 0.79), `near_right` 1.00 (0.88 to 1.17) |
| strong echo on the right, on the left | 0.79 (0.67 to 0.93), 1.44 (1.20 to 1.72) |

Both sides count, the strong echo on the left at least as much as the free side on the right. Half of the rows have no strong echo on the right at all. This explains only; the version to be counted stays as named.

## Before the count (00:27 UTC, no tornado of the 280 days counted yet)
- 420 days, 41,041 pictures, none broken. `end` is missing in 4,000 of 414,218 rows (1.0%, 26 days): no picture had been uploaded in time; the middle value there, as the rule says.
- Checked against the gate's own `end` on its days: the same up to 0.05 (the place is worked out a little differently and falls on a neighbouring point), more only on days where pictures came late (up to 0.26 on 2024-06-08).
- Two mistakes found and mended before any count: the version took a picture one step less old than the gate allowed, and 71 rows share storm and minute with another one, so the numbers are joined row by row now.
- "net-line" learned here again is the published one: largest difference 0.0004.
- The weight of `end` in the five folds: -0.40, -0.44, -0.36, -0.31, -0.37; the others hardly move.
- Counted with `gain.py` of tornado-look-test at ad8b619.

## Why doesn't it help? (rule, 00:28 UTC, after the count; only explains, only the 140 choosing days)
`where.py`: the gate's own fit for `end`, once for rows with a chance of 0.01 to 0.1 and once for 0.1 and more (marks at 2.7 a day begin at about 0.23, too few rows there alone). If `end` works below and not above, that is why.

**Its result: no, that isn't why.** Odds for a standard deviation of `end`: 0.65 (0.53 to 0.81) at a chance of 0.01 to 0.1 (34,317 rows, 608 with a tornado), 0.66 (0.55 to 0.80) at 0.1 and more (1,964 rows, 243 with one). So on the choosing days it works where the higher chances are, too. Why the marks don't get better stays open. What is known: 4,211 of the 4,881 rows above the old level are also above the new one, so only a small part of the marks can change; the gate looks only at tornadoes that haven't begun, and half of the right marks are about ones that have. Whether `end` is weaker on the 280 days was not looked at.

## Result of try 1, counted once: NO
280 days that chose nothing, 1,080 tornadoes, 2.7 marks a day, both moved by `at_tornado`.

| | net-line | with `end` | difference, 99.5% range | 90% range | without the 3 biggest days, 90% |
|---|---|---|---|---|---|
| **right marks (the one number)** | 286 (37.9 of 100) | 283 (37.4 of 100) | **-3 (-24 to +16)** | -15 to +9 | -1 (-11 to +9) |
| to come | 139 | 140 | +1 (-14 to +14) | -7 to +9 | +1 (-7 to +8) |
| on the ground | 116 | 111 | -5 (-22 to +11) | -15 to +5 | -5 (-13 to +2) |
| over | 31 | 32 | +1 (-14 to +16) | -8 to +10 | +3 (-5 to +11) |
| before a warning or without one | 42 | 42 | 0 (-10 to +10) | -6 to +6 | -2 (-7 to +3) |
| tornadoes found | 297 | 293 | -4 (-25 to +16) | -16 to +7 | -6 (-17 to +5) |

Shown only, at 5 a day: right 378 and 380, +2 (-14 to +21); early 76 and 70, -6 (-18 to +4).

By the rule: not passed, and no lead either (the 90% range holds zero, the middle is below it). A gain of more than about 16 right marks (2 in 100 marks) is unlikely. The version isn't used, no columns go to the joining session, the reserve days stay untouched. 1 of 10 tries used; no second one is named: nothing else passed the gate.

Not tested: mergers with enough cases (20 rows with a tornado), mergers the rule missed, the thin line of outflow air, `end` in another kind of model.
