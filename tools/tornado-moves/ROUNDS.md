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
