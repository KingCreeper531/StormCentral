# Tornado marks from public radar data, on one page

**State on 2026-12-28: it has passed its final test on 170 secret days, and it is still an experiment.** It isn't in any app, warns nobody, and never replaces a warning of the National Weather Service. About 6 of 10 marks are wrong, and about 3 of 4 tornadoes have no right mark.

## What it does
Every two minutes it looks at each storm with rotation on the radars' own storm lists and gives it a chance. Above a fixed level it sets a **mark:** "a tornado within 10 km of this storm in the next 30 minutes". The mark moves with the storm and holds 30 minutes.

**It uses** the storm lists of the weather radars, NOAA's ProbSevere files, and the two lowest radar tilts. The tilts are read by a published network (TorNet, MIT Lincoln Laboratory), and the rotation in them is measured. **It never uses** warnings, watches, reports or anything else a person writes during the event. A file counts only from the time it was really uploaded.

**There are two versions.** Version 1 is what is described above. Version 2 is version 1 joined with a second model that reads NOAA's national radar grids and its hourly weather model. Both were frozen before the test, and each was judged by itself.

## The final test
170 secret days, 104 of them in 2026, with 700 tornadoes in the 48 states. The list of days was fixed before either version existed. The checksum of all marks was published before the first tornado was read. It was counted once. Ranges are 90%.

| | marks a day | right of 100 marks | tornadoes found of 100 | EF2 and stronger found | middle: minutes before touchdown |
|---|---|---|---|---|---|
| **Version 1** | 2.3 | **40** (35 to 44) | **26** (19 to 32) | 36 of 45 | 1 |
| **Version 2** | 2.3 | **42** (37 to 46) | **25** (17 to 32) | 36 of 45 | 5 |
| ProbTor at the same storms, about as many | 2.0 | 22 (16 to 27) | 11 (4 to 18) | 22 of 45 | 5 |
| TVS, the radars' own sign | 23.7 | 4 (2 to 6) | 27 (20 to 33) | 27 of 45 | 6 |
| **Tornado warnings,** counted the same way | 6.0 | 29 (26 to 31) | **46** (38 to 51) | 39 of 45 | 8 |

Right means: a tornado of NOAA's record within 10 km of the moving mark, from 5 minutes before to 30 minutes after the mark begins. The warnings are counted as marks at listed storms to make them comparable. That isn't how the Weather Service verifies them, and it isn't a verdict on them.

**Four limits were fixed beforehand** ([`RULES.md`](RULES.md)): at least 25 of 100 marks right, 20 of 100 tornadoes and 40 of 100 of EF2 and stronger found, more right marks than ProbTor and TVS at the same number of marks, and a tenth of the right marks before a warning or without one. Both versions meet all four. **That version 2 is better than version 1 isn't shown;** more days decide that in October 2027. All numbers, with the weak points: [`block-1/README.md`](block-1/README.md).

## Every miss counts
Version 1 on these 170 days (version 2 in brackets):
- **395 marks: 237 were wrong** (233 of 399). In 115 of the wrong ones a tornado warning was in effect at that place too (143).
- **700 tornadoes: 519 had no right mark** (525). Of the missed ones 266 touched down under a warning (267).
- 31 tornadoes had a right mark and no warning at touchdown (26).
- EF3 and stronger: 10 of 10 found. EF2: 26 of 35. EF1: 91 of 274. EF0: 44 of 207. Unknown strength: 10 of 174.

## What it can't do
- **It is rarely early.** Of version 1's 158 right marks only 85 have a tornado still to come (version 2: 96 of 166). In 53 it is on the ground already, in 20 it has just ended. 34 of the 700 tornadoes were marked 15 minutes or more before touchdown (39).
- **It isn't better than the warnings.** They find far more tornadoes. At best it is a second look beside them.
- **It depends on the weather.** 14 stormy days hold 116 of version 1's 158 right marks. On the 51 days with 1 to 4 tornadoes 7 of 30 marks were right.
- **Other days look different.** On 420 open days before the test (1,471 tornadoes) 31 of 100 marks of version 1 were right and 27 of 100 tornadoes found. On 55 calm days of an exam it was 25 and 21. The good number of the final test shouldn't be expected everywhere.
- **It doesn't see every tornado's storm.** Without rotation on a radar's list, or farther than about 150 km from a radar, version 1 sets no mark. Weak and short tornadoes are missed most.
- **The truth has gaps.** A tornado nobody saw or surveyed counts as none, so some "wrong" marks may have been right. For the last months of 2026 only the first reports exist.
- It says nothing about how strong a tornado is, how long it lasts or where exactly it goes.

## No comparison with TORP
We wanted to hold these marks against NOAA's Tornado Probability Algorithm as well ([Sandmæl et al. 2023](https://repository.library.noaa.gov/view/noaa/48189)). Its trained model isn't public, so we rebuilt the published recipe. **Our rebuild doesn't reach the paper's numbers:** area under the ROC curve 0.82 on 2017 and 2018, the paper has 0.89 there. The one repair our rules allow didn't help ([its result](https://github.com/KingCreeper531/StormCentral/blob/torp-rebuild/tools/torp-rebuild/RESULT.md)). So there is no comparison: a win against a weak copy would say nothing about TORP. It says nothing against the paper either, as steps we don't know may be missing. **These marks haven't been counted against TORP, and we don't claim to be better.** Only TORP's own output could decide that; the rules for it are fixed in [`TORP.md`](TORP.md).

## How to check it
- **Many ideas were tried and most failed.** All of them are listed with their numbers in [`LEDGER.md`](LEDGER.md). An earlier version of another kind failed its final test ([its result](../tornado-look/RESULT.md)) and wasn't used.
- **An exam came first,** on 55 closed days, only to catch a gross mistake. Both versions passed it ([exam/README.md](exam/README.md)).
- **The days, every mark and every tornado are published by January 31, 2027 at the latest,** right or wrong, found or missed. Until then the days stay secret, so that TORP could still be compared on them if its authors have its output. The checksums ([`blocks.json`](blocks.json), [`block-1/marks.json`](block-1/marks.json)) show then that nothing was changed.
- The tests are run by a separate part of the same project, not by an outside body.
