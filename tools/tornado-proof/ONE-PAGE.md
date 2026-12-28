# Tornado marks from public radar data, on one page

**State on 2026-12-25: an experiment before its final test.** It isn't in any app, warns nobody, and never replaces a warning of the National Weather Service. The numbers below come from days that were open to those who built it. A test on secret days follows. This page is then rewritten with its result, good or bad.

## What it does
Every two minutes it looks at each storm with rotation on the radars' own storm lists and gives it a chance. Above a fixed level it sets a **mark:** "a tornado within 10 km of this storm in the next 30 minutes". The mark moves with the storm and holds 30 minutes.

**It uses** the storm lists of the weather radars, NOAA's ProbSevere files, and the two lowest radar tilts. The tilts are read by a published network (TorNet, MIT Lincoln Laboratory), and the rotation in them is measured. **It never uses** warnings, watches, reports or anything else a person writes during the event. A file counts only from the time it was really uploaded.

## How it did
420 days of 2023 to 2025 that weren't used to choose anything, 1,471 tornadoes in the 48 states, every day scored by a version that hasn't learned from it. Ranges are 90%.

| | marks a day | right of 100 marks | tornadoes found of 100 | EF2 and stronger found | middle: minutes before touchdown |
|---|---|---|---|---|---|
| **These marks** | 2.9 | **31** (27 to 35) | **27** (22 to 32) | 92 of 149 | 1 |
| ProbTor at the same storms, about as many | 2.6 | 16 (13 to 20) | 12 (9 to 16) | 42 of 149 | 6 |
| TVS, the radars' own sign | 25.5 | 3 (3 to 4) | 24 (21 to 27) | 65 of 149 | 5 |
| **Tornado warnings,** counted the same way | 5.7 | 25 (23 to 28) | **44** (39 to 48) | 107 of 149 | 4 |

Right means: a tornado of NOAA's Storm Events within 10 km of the moving mark, from 5 minutes before to 30 minutes after the mark begins. The warnings are counted as marks at listed storms to make them comparable. That isn't how the Weather Service verifies them, and it isn't a verdict on them.

## Every miss counts
- **1,230 marks: 848 were wrong.** In 316 of the wrong ones a tornado warning was in effect at that place too.
- **1,471 tornadoes: 1,075 had no right mark.** Of the missed ones 438 touched down under a warning.
- 103 tornadoes had a right mark and no warning at touchdown.
- EF3 and stronger: 21 of 25 found. EF2: 71 of 124. EF1: 191 of 579. EF0: 84 of 482. Unknown strength: 29 of 261.

## No comparison with TORP
We wanted to hold these marks against NOAA's Tornado Probability Algorithm as well ([Sandmæl et al. 2023](https://repository.library.noaa.gov/view/noaa/48189)). Its trained model isn't public, so we rebuilt the published recipe. **Our rebuild doesn't reach the paper's numbers:** area under the ROC curve 0.82 on 2017 and 2018, the paper has 0.89 there. The one repair our rules allow didn't help ([its result](https://github.com/KingCreeper531/StormCentral/blob/torp-rebuild/tools/torp-rebuild/RESULT.md)). So there is no comparison: a win against a weak copy would say nothing about TORP. It says nothing against the paper either, as steps we don't know may be missing. **These marks haven't been counted against TORP or the rebuild, and we don't claim to be better.** Only TORP's own output could decide that; the rules for it are fixed in [`TORP.md`](TORP.md).

## What it can't do
- **It is rarely early.** Of the 382 right marks only 190 have a tornado still to come. In 132 it is on the ground already, in 60 it has just ended. 80 tornadoes of 1,471 were marked 15 minutes or more before touchdown, 108 ten minutes or more.
- **It isn't better than the warnings.** They find far more tornadoes. At best it is a second look beside them.
- **It depends on the weather.** On 140 calmer days only 18 of 100 marks were right (14 to 24), on the 280 others 35. ProbTor falls in the same way.
- **It doesn't see every tornado's storm.** Without rotation on a radar's list, or farther than about 150 km from a radar, there is no mark. Weak and short tornadoes are missed most.
- **The newest ProbSevere is hardly tested.** NOAA has used version 3 since August 5, 2025. The open days since then are 75 calm ones with 73 tornadoes: 40 marks, 8 of them right, ProbTor 5 of as many. That shows nothing either way.
- **The truth has gaps.** A tornado nobody saw or surveyed counts as none, so some "wrong" marks may have been right.
- It says nothing about how strong a tornado is, how long it lasts or where exactly it goes.

## How it was tested, and how to check it
- **Many ideas were tried and most failed.** All of them are listed with their numbers in [`LEDGER.md`](LEDGER.md). This version was the best of twelve on 140 other days. Its lead over the version before it (367 to 343 right marks at 2.7 a day) isn't proven. Its lead over ProbTor is.
- **The first version failed its final test** ([its result](../tornado-look/RESULT.md)) and wasn't used.
- **Limits fixed beforehand** ([`RULES.md`](RULES.md)): at least 25 of 100 marks right, 20 of 100 tornadoes and 40 of 100 of EF2 and stronger found, more right marks than ProbTor and TVS, and a tenth of the right marks before a warning or without one.
- **An exam before the final test,** on 55 closed days with 126 tornadoes, only to catch a gross mistake: passed, 22 right marks to ProbTor's 10 at the same number of marks ([exam/README.md](exam/README.md)). That was expected and proves little. On these calm days 25 of 100 marks were right (9 to 33) and 21 of 100 tornadoes found.
- **The final test:** 170 secret days, 104 of them in 2026. Their list was fixed before this version existed, and its checksum is public ([`blocks.json`](blocks.json)). Each version is tested there once and judged by itself. Beside this one a second may be tested there: this version joined with another model that reads NOAA's national radar grids. It was frozen on December 28, 2026, with the days still unopened ([exam/README.md](exam/README.md)), and its result is told too, good or bad.
- **After it, every mark and every tornado is published,** right or wrong, found or missed (`record.py`), with the program, so that anybody can count again.
- The tests are run by a separate part of the same project, not by an outside body.
