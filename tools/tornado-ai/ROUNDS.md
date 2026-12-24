# Rounds

Rules: `../tornado-look/v2/RULES.md`. "Folds" are the learning days of October 2020 to December 2022 (656 days), each scored by a model that hasn't learned from it. "Choice days" are version 1's 72 days (70 with ProbSevere files), shown only, not chosen by. Ranges are 90%. ProbTor is counted on the same storms.

**Ideas tried so far: 9** (7 ways to learn and 2 ways to smooth, all in round 1). One smoke test came before the rules.

## Round 1: ProbSevere's own values, all storms
Seven ways: values now only, with the last 30 minutes, with neighbours and shape, everything together (each as small trees), and logistic regression on the values now and on everything. The chance was also tried as the mean of the last 2 or 3 files. Old surroundings are mapped to ProbSevere 3.0's scale.

Folds, right of 100 at 20 of 100 found:

| | right | range | marks a day | minutes ahead |
|---|---|---|---|---|
| ProbTor | 14.4 | 12.2 to 16.7 | 4.7 | 7.3 |
| trees, values now | 13.1 | 11.3 to 14.9 | 5.3 | 8.9 |
| trees, with time | 14.9 | 12.8 to 17.0 | 4.7 | 7.8 |
| trees, with neighbours and shape | 15.3 | 13.3 to 17.4 | 4.4 | 9.0 |
| trees, everything | 14.8 | 12.7 to 16.9 | 4.8 | 8.8 |
| trees, everything, mean of 3 files | 15.0 | 12.9 to 17.1 | 4.6 | 8.8 |
| regression, values now | 13.7 | 11.3 to 15.9 | 5.0 | 8.5 |
| regression, everything | 15.4 | 13.1 to 17.7 | 4.3 | 8.2 |

Trees with everything against ProbTor at the same number of marks, right marks more a day: at 1.7 marks a day -3% (range of the difference -0.080 to 0.052), at 3 marks +7% (-0.036 to 0.102), at 5 marks +7% (-0.025 to 0.121).

Choice days at 5 marks a day: 10.7 right (6.3 to 14.7) against ProbTor's 10.5 (5.9 to 15.1).

**Result: no.** No clear gain anywhere, every range includes zero. ProbTor already gets nearly everything out of ProbSevere's own numbers, so more of the same is closed.

**What the misses showed:** the place. Of 2,036 tornadoes 1,016 began within 10 km of an outline's middle, and 51 of 100 of those got a high chance. 754 began 10 to 25 km from the nearest middle, and only 9 of 100 of those did. Their nearest outlines are longer (middle value 39 km against 24 km), but only half are over 40 km, so it isn't only a matter of long lines.

 Kept only as the first step that picks out storms for the network.
