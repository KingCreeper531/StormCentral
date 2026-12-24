# Rotation check: the answer

**No, not as a yes-or-no check that hardly loses any tornadoes.** At the level the rules allow, looking at the measured rotation takes away 14 of 100 false alarms of ProbTor. The rules (`RULES.md`, written first) asked for at least 25. So it ended there: the 200 compare days were **not opened**, and there is no test result.

## What was counted
150 open days from October 2020 to November 2025, each with at least one tornado. ProbTor at 30% at listed storms made 4,262 marks; 429 were right and 419 tornadoes were found. For 0.7% of the rows no low scan could be read (0.5% for all heights); those marks stood.

| Check | Level chosen | Fewer wrong marks | Tornadoes lost |
|---|---|---|---|
| **ProbTor, lowest scans (main check)** | 10 m/s | **14.4%** (90% range 12.9 to 15.9) | 8 of 419 (1.9%; range 0.6 to 3.0) |
| ProbTor, any height | 15 m/s | 15.8% (14.3 to 17.2) | 6 of 419 (1.4%; 0.3 to 2.6) |
| TVS, lowest scans | 7 m/s | 10.0% | 6 of 313 (1.9%) |
| TVS, any height | 11 m/s | 12.4% | 4 of 313 (1.3%) |

All four miss the 25%. The level is the highest whole number at which at most 1 in 40 found tornadoes is lost. "Lost" means: found by ProbTor (or TVS) alone, no longer found with the check.

A quarter fewer wrong marks needs 13 m/s in the lowest scans; that loses 18 of 419 tornadoes (4.3%). It would be inside the 1 in 20 allowed in the test, but not inside the margin set for choosing. The rule was not softened afterwards.

Of the 8 tornadoes lost by the main check, 3 were EF2 or stronger (of 101 found) and 4 had no warning in effect where and when they began (of 131). For the tornadoes still found, the first right mark came 0.1 minutes later on average, more than 5 minutes later for 16. On the 9 days since 2025-08-06, when ProbSevere changed: 10% fewer wrong marks, 0 of 6 tornadoes lost; too few to say anything.

## Looked at afterwards: a lead, not a result
Would a higher ProbTor threshold do the same job? On these same days, no (`after.py`, not planned beforehand):

| | Marks | Right marks | Tornadoes found |
|---|---|---|---|
| ProbTor 30% + 10 m/s | 3,708 | 427 | 419 |
| ProbTor alone, raised to about 36% | the same | 412 | 405 |
| ProbTor 30% + 14 m/s | 2,893 | 414 | 415 |
| ProbTor alone, raised to about 46% | the same | 353 | 353 |

At 14 m/s that is 61 more right marks (90% range 39 to 84) at the same number of marks. (Tornadoes found add up to more than "419 minus lost", because a mark that begins later sometimes catches a tornado the early one missed.) So the measured rotation seems to know something ProbTor doesn't use fully. That speaks for giving the number itself to a model, together with everything else, rather than for a fixed cut.

Reasons for caution: these are the days the levels were chosen on; several levels were looked at; every day had a tornado, so ordinary days with only false alarms are missing; the ranges don't cover the choice of the level. It needs its own question, a rule written first and days of its own.

## Not tested
- Any day not used for choosing. The compare days are still unused by this check.
- Days without a tornado.
- By distance from the radar: planned for the test, which didn't take place.
- Rotation as an input of a model.

Tables: `open-days/`. Scripts: `check.py`, `level.py` (planned), `after.py` (afterwards).
