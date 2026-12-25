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
