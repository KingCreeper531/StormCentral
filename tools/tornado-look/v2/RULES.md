# Tornado look 2: the rules

Written 2026-12-24 01:05 UTC, before the first model was scored in earnest. One smoke test came before: trees learned on 195 days of October 2020 to spring 2021 were run on version 1's choice days, to see whether the scripts work. Nothing was chosen from it.

**Question.** Can a small model that reads NOAA's ProbSevere storm values (and later perhaps the network's score) mark storms so that at least 25 of 100 marks are right while 20 of 100 tornadoes are found? If not: is it clearly better than NOAA's own ProbTor at the same number of marks?

## Same as version 1
Truth, tornadoes joined over county lines, 12 to 12 UTC days, 10 km, 5 minutes before to 30 minutes after, marks that hold 30 minutes, 90% ranges over whole days, ProbSevere gaps, and the four limits: `../RULES.md`.

## Different from version 1
- **Storms:** every storm that ProbSevere outlines, not only those with strong rotation on the storm list. A storm is followed by NOAA's number. The same number after more than 20 minutes is a new storm. Its place is the middle of its outline.
- **ProbTor** is counted on the same storms, by the same rules, and only that comparison counts for limit 3. TVS and warnings are counted as in version 1, on the same days.
- **Every input counts from the file's upload**, plus half a minute for the calculation. ProbTor gets no half minute. Files up to March 2023 have lost their upload time: 2 minutes, as in version 1.
- **Never an input:** warnings, reports, anything from a later file.

## Days
- **Learning:** 2020-10-14 to 2025-07-31. Left out: version 1's 72 choice days, the days next to them, and version 1's 60 proof days.
- **Comparing ideas:** inside the learning days, five folds of blocks of eight days in a row. Each day is judged by a model that hasn't seen its fold.
- **First look and a comparison with version 1's numbers:** version 1's 72 choice days. Ideas aren't chosen by them.
- **Choosing the thresholds:** 2025-08-01 to 2025-12-31, the first months of ProbSevere 3.0.
- **Version 1's 800 drawn tornadoes** are neither learned from nor chosen by: from 2023 on every storm that comes within reach of one is cut out for the time it matters, and the right marks that are left are weighted up for the share that was drawn (800 of 5,623).
- **Proof:** every day of 2026 up to 2026-12-21 that isn't one of version 1's 60 proof days. No 2026 file is opened before the freeze.

## Freeze
Model file, thresholds and scripts get a hash in `frozen.json`, pushed before the first 2026 file is opened, after someone else has looked for leaks.
- **Strong level:** as in version 1, the threshold for which the smallest of (right ÷ 25), (found ÷ 20), (found EF2+ ÷ 40) is largest; the higher one when equal.
- **Weaker level:** the lowest threshold that makes no more marks than ProbTor at 30% on the same days.

## Verdict
- **Good enough:** all four limits of version 1 for the strong level.
- **A smaller gain** holds if the model has more right marks than ProbTor at the same number of marks, with the 90% range of the difference above zero, at the strong and at the weaker level.
- **Calibration:** the chance shown against how often it was right, in ten steps, for whole storms and files.
