# Rounds

Rules: `../tornado-look/v2/RULES.md`. "Folds" are the learning days of October 2020 to December 2022 (656 days), each scored by a model that hasn't learned from it. "Choice days" are version 1's 72 days (70 with ProbSevere files), shown only, not chosen by. Ranges are 90%. ProbTor is counted on the same storms.

**The baseline for every round from the third on is ProbTor at the listed storms:** the highest ProbTor within 10 km of a storm with rotation rank 5 or more or a TVS, as the common judge counts it. On the folds of 2020 to 2022 it has 15.4 of 100 right (13.0 to 17.7) at 21.7 of 100 found and 4.3 marks a day.

**Ideas tried so far: 13** (round 1: 7 ways to learn and 2 ways to smooth; round 2: 3 ways to learn and 1 way to smooth). One smoke test came before the rules.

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

## Round 2: storms by their rotation, with the values of their outline
Each chain of storm-list cells with rotation rank 3 or more (version 1: 5) is a storm. What is known of it: the cells of the last 30 minutes (rank, TVS, height, echo, range), ProbSevere's values of the outline it sits in or next to, where in that outline it is, other rotating storms nearby. Places come from the radars, not from the outline's middle. From here on the common judge counts.

Folds, 726 days of October 2020 to December 2022, at about 20 of 100 found:

| | right | range | marks a day | minutes ahead | right marks before or without a warning |
|---|---|---|---|---|---|
| ProbTor, all outlines | 6.1 | 5.1 to 7.0 | 10.2 | 1.4 | 94 of 443 |
| ProbTor, listed storms (rank 5+) | 15.4 | 13.0 to 17.7 | 4.3 | 5.7 | 111 of 469 |
| trees, everything | 16.0 | 13.7 to 18.2 | 3.7 | 4.9 | 69 of 425 |
| trees, everything, mean of 3 files | 16.1 | 13.8 to 18.2 | 3.6 | 4.8 | 66 of 416 |
| regression, everything | 13.0 | 11.1 to 14.7 | 5.0 | 4.8 | 96 of 467 |
| trees, storm list alone | 9.4 | 7.7 to 11.0 | 6.3 | 4.8 | 83 of 429 |

For comparison, tornado warnings: 25.9 right (23.9 to 28.0), 38.5 found, 4.2 a day.

At the same number of marks (2.5 a day), right marks more a day: against ProbTor on all outlines 0.134 (0.056 to 0.216), against ProbTor on listed storms -0.015 (-0.096 to 0.056).

**Result:** the better place is worth a lot, the model isn't. ProbTor at the listed storms has the same place and does as well. Not a candidate. Kept as the frame for the network.

First sign for round 3, on the 72 choice days, file by file: among the rows with a look by the network, ProbTor has an average precision of 0.05, with the network's score 0.08 to 0.10.
