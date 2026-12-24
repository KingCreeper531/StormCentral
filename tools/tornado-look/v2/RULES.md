# Tornado look 2: the rules

Written 2026-12-24 01:05 UTC, before the first model was scored in earnest. One smoke test came before: trees learned on 195 days of October 2020 to spring 2021 were run on version 1's choice days, to see whether the scripts work. Nothing was chosen from it.

**Question.** Can a small model that reads NOAA's ProbSevere storm values (and later perhaps the network's score) mark storms so that at least 25 of 100 marks are right while 20 of 100 tornadoes are found? If not: is it clearly better than NOAA's own ProbTor at the same number of marks?

**Since 2026-12-24 02:10 UTC the common rules in `../../tornado-proof/RULES.md` come first:** its free days, its judge, its limits (against ProbTor on all outlines and on listed storms), its proof. Where the text below says something else, they count. Round 1 was still counted the old way.

## Same as version 1
Truth, tornadoes joined over county lines, 12 to 12 UTC days, 10 km, 5 minutes before to 30 minutes after, marks that hold 30 minutes, 90% ranges over whole days, ProbSevere gaps, and the four limits: `../RULES.md`.

## Different from version 1
- **Storms:** every storm that ProbSevere outlines, not only those with strong rotation on the storm list. A storm is followed by NOAA's number. The same number after more than 20 minutes is a new storm. Its place is the middle of its outline.
- **ProbTor** is counted on the same storms, by the same rules, and only that comparison counts for limit 3. TVS and warnings are counted as in version 1, on the same days.
- **Every input counts from the file's upload**, plus half a minute for the calculation. ProbTor gets no half minute. Files up to March 2023 have lost their upload time: 2 minutes, as in version 1.
- **Never an input:** warnings, reports, anything from a later file.

## Days
- **Learning and choosing:** 2020-10-14 to 2025-12-31, whole days with everything on them. Left out: version 1's 60 proof days, version 1's 72 choice days and the days next to those.
- **Comparing ideas and choosing thresholds:** every day is scored by a model that hasn't learned from it. Five folds of blocks of 14 days in a row over all the years; the 3 days on either side of a block aren't learned from by the model that judges it. All seasons are in it. The last model learns from all these days.
- **The change to ProbSevere 3.0**: the last old file is of 2025-08-05 14:28 UTC, the first new one of 20:48 UTC. The new version takes a storm's surroundings from another weather model (HRRR instead of RAP). NOAA's free records of the paper on it (zenodo.org/records/10891478, CC BY 4.0) hold both for the same storms: from them old values are mapped to new ones, and an input that doesn't map well goes out (MLCIN first). The days since the change show whether that worked, for each input and for the calibration. Added 2026-12-24 01:25 UTC, before any result of the folds was read.
- **First look:** version 1's 72 choice days, for a comparison with version 1's numbers. Ideas aren't chosen by them.
- **Proof (changed 2026-12-24 01:50 UTC, before any result of the folds was read):** the days are drawn, locked and opened by version 1's session, a fresh block for each frozen candidate, at most one candidate a week. This session never learns which days, and opens no file of 2026. ProbTor, TVS and warnings are counted on the same days.
- **Rounds:** one idea at a time, logged in `../../tornado-ai/ROUNDS.md`. Kept or dropped by the folds of the learning days; version 1's choice days are shown beside them, because 178 tornadoes are too few to choose by.
- **Bar for the app:** more right marks than ProbTor at the same number of marks a day with the whole range of the difference above zero, and at least a quarter of the right marks before a warning or without one.

- **Closed days (2026-12-24, 10:45 UTC):** 120 days for the final exam are in `../../tornado-ai/closed-days.txt`. No script reads them unless `OPEN=1` is set, and that is for the final count of a frozen model only. **For this model the exam is only the 55 of them in 2023 to 2025.** Reason: when the list came, the 65 of 2020 to 2022 had already been learned from, and ideas and settings had been chosen while they were among the days. None of the 55 had been learned from or counted; for some of them the network had already looked at storms, and those looks were deleted unread. No further day within two days of the 55 is used. 33 such neighbors are compare days that had been counted before: they stay in that count, but the final model doesn't learn from them. 11 of the 55 are since the change to ProbSevere 3.0.

## Version 1's drawn tornadoes
Decided 2026-12-24. Whole days of 2023 to 2025 are learned from, also those with tornadoes that version 1 drew for its proof. Leaving those days out would leave only the quiet ones, and version 1 is frozen, so nothing learned here can change it. The price: **version 2 may never be quoted on version 1's 800 tornadoes or 60 days.** The two are compared on version 2's days of 2026 only. Version 1's proof results weren't meant to be read here before the freeze. The totals of its RESULT.md were passed on 2026-12-24 at 01:38 UTC (network 31 of 100 right and 19 found, ProbTor at 30% 14 and 33, one day with 29 of the network's 49 right marks), before any result of the folds was read. No day or tornado was named except 2024-04-26. No idea, threshold or limit is set by them.

## Freeze
Model file, thresholds and scripts get a hash in `frozen.json`, pushed before the first 2026 file is opened, after someone else has looked for leaks.
- **Strong level:** as in version 1, the threshold for which the smallest of (right ÷ 25), (found ÷ 20), (found EF2+ ÷ 40) is largest; the higher one when equal.
- **Weaker level:** the lowest threshold that makes no more marks than ProbTor at 30% on the same days.

The thresholds come from the scores in the folds. The final model learns from more days than each of those, so its chances are checked against theirs on the same scale.

## Verdict
- **Usefulness, also reported:** right marks before a warning, and every main number with and without the biggest day. Ranges are drawn over whole days, and once more over blocks of five days. Added 2026-12-24 01:40 UTC.
- **Always reported,** whatever comes out: how often ProbTor is right on the days of 2026 at each level, with ranges.
- **Good enough:** all four limits of version 1 for the strong level.
- **A smaller gain** holds if the model has more right marks than ProbTor at the same number of marks, with the 90% range of the difference above zero, at the strong and at the weaker level.
- **Calibration:** the chance shown against how often it was right, in ten steps, for whole storms and files.
