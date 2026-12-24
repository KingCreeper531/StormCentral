# Tornado network test: the rules

Written before the first result. After that only the empty places under "Frozen" are filled in, and only from the choice days.

**Question.** Is the published TorNet baseline network (MIT Lincoln Laboratory, MIT license, 4,665,409 parameters) good enough to be shown in Storm Central as a setting marked "Experiment"?

## Days
- **Choice days:** the official test days of 2021 and 2022, cut from 12 to 12 UTC, at least 6 hours away from any training day: 36 days a year, 72 together. A test day is one whose day of the year leaves 17, 18 or 19 when divided by 20.
- The model card doesn't say which years the weights were trained on. The public training script uses only the training part of the split, never its test part, so test days count as unseen whichever years were used. The end of 2020 is left out: it would add 8 winter days.
- **Check on that:** the network's AUC on the official test samples of 2021 and of 2022, against the published .876. If the whole 90% range of a year lies above .906, that year may have been seen and is left out.
- **Proof days:** 60 random days of 2023 to 2026, five per calendar month, spread over the years, for "right out of 100". 800 random tornadoes of 2023 to 2026 for "found out of 100". Drawn with seed 20261223 after the freeze. No file of 2023 or newer is opened before the freeze. (One look at names and upload times in NOAA's file list, for the ProbSevere delay below, was made before: nothing was opened.)

## Truth
- NOAA Storm Events tornadoes in the 48 states. Pieces of one tornado (a new row at each county line) are joined when the next piece begins within 3 km and 3 minutes of the end of the one before. A tornado's strength is the highest of its pieces. Months that Storm Events doesn't have yet: tornado reports from Iowa State's local storm reports, as points.
- A tornado is at the point along the straight line from its beginning to its end that belongs to the time.

## Storms
- Storm cells from the National Weather Service radars' storm lists (Iowa State's archive), only when the cell is listed by the nearest working radar, within 150 km of it, with rotation rank 5 or more or a TVS. "Working": it listed any cell within 20 minutes.
- Cells are linked into storms by movement: a cell belongs to the storm whose last cell, moved on with its own motion, is nearest, within 12 km, with at most 20 minutes between them. The radar's own cell number isn't used.
- A storm's place at any time: between two of its cells on the line between them, before the first and after the last moved with the cell's motion.
- A storm's window: from 10 minutes before its first cell to 10 minutes after its last. All four sources are looked at in this window only.

## Marks
- A mark begins when the source first says "tornado" for the storm and holds 30 minutes. If it still says so after that, a new mark begins.
- **Right:** a tornado is within 10 km of the storm's place at the same moment, at some moment from 5 minutes before to 30 minutes after the mark begins. **Found:** a tornado with at least one right mark. Each tornado counts once. All tornadoes count, also those without a storm on the list.
- **Network:** two levels. Strong: one scan at or above the strong threshold. Weaker: two scans in a row (at most 12 minutes apart) at or above the weaker one. A mark begins 7 minutes after the scan's start (the slow end for the storm list), or when both KDP files were uploaded if that is later (at most 12 minutes; then without them), plus half a minute for the calculation.
- **TVS:** 7 minutes after the scan's start.
- **ProbTor:** the highest value of the ProbSevere objects that hold the storm's place or are within 5 km of it, from every file (every 2 minutes). A mark begins at the file's upload. Files of 2021 and 2022 were copied into the archive in March 2023, so their upload time is lost: 2 minutes after the time in the name is used, the slow end (90% mark) of newer files. This is an assumption.
- **Warnings:** tornado warnings of the National Weather Service whose first polygon holds the storm's place while in effect. One mark per warning and storm, from its issue time.

## Numbers
- Marks a day, right out of 100, found out of 100, found out of 100 of EF2 and stronger, minutes from the first right mark to the tornado's beginning (middle value).
- 90% ranges: whole days drawn again with replacement, 2,000 times.
- "At the same number of marks a day": the other source's threshold is moved until it makes as many marks on the same days (against TVS the network's own threshold is moved). The difference is in right marks a day.
- "Before the warning or without one": no tornado warning in effect when the mark began that held the storm's place then, or the tornado's beginning.

## Steps
- **A.** Same samples through the original network and the rebuilt one: within 0.001.
- **B.** At least 20 tornadic TorNet samples of 2020 to 2022, gate by gate against what the app's decoder makes of the raw files, also only within 10 km of the strongest rotation. Scores within 0.02.
- **C. Quick stop** on the choice days: stop only if the upper end of the network's 90% range of "right out of 100" at 20 of 100 tornadoes found lies below ProbTor's value at 20 found (its most, if it never gets there).
- **D. Freeze.** Strong threshold: the one for which the smallest of (right ÷ 25), (found ÷ 20), (found EF2+ ÷ 40) is largest on the choice days; the higher one when equal. Weaker threshold: the lowest one for which right out of 100 is at least that of ProbTor at 30% and marks a day are at most three times the strong level's; none if there is no such threshold below the strong one. Written into `frozen.json` with its hash.
- **E.** The proof on the proof days. If it takes too long: a smaller random part, chosen before looking, and how much wider the ranges get.

## Limits, all of them, for the strong level on the proof days
1. At least 25 of 100 marks right, the low end of the 90% range at 18 or more.
2. At least 20 of 100 tornadoes found, and 40 of 100 of EF2 and stronger.
3. More right marks than ProbTor and than TVS at the same number of marks a day, with the 90% range of each difference above zero.
4. At least 10% of its right marks before the warning or without one.

A weaker level only if its right out of 100 is at least ProbTor's at the same number of marks. Missing any limit: not good enough.

## Amendments
Written 2026-12-23 20:55 UTC, before any storm of the choice days was scored and before the comparison in 1 was looked at. The sentences above stay as they were.

1. **Step B, "Scores within 0.02".** That sentence can be read in two ways, and neither answers what it is for: is our input as good as TorNet's? On 40 tornadic samples 31 scores were within 0.02 and 9 were not. (Those 40, seen by now, are from the training part of the split.) What decides instead: all official test samples of 2021 and 2022 that can be rebuilt from raw files and whose TorNet file has arrived, at least 300 with at least 100 tornadic, go through the network twice, with TorNet's input and with ours. Step B passes if AUC and the area under the precision-recall curve with our input are at most 0.01 lower than with theirs, and the mean scores of tornadic and of other samples each differ by at most 0.02. If it fails: stop and report.
2. **Velocity.** The app's own unfolding left 3.09% of the gates of those 40 samples a fold off (2.97% within 10 km of the rotation), with the weather service's unfolded velocity (Level III) as a guide it is 0.10% (0.23%). Chosen by this, not by the scores. The guide is used everywhere, choice days and proof alike: N0G or, before 2022, N0U for the first tilt, NAG or NAU for the second.
3. **When a mark can begin.** The two velocity files must be there too. On the choice days both were uploaded 1.9 minutes after the scan's start in the middle, 2.9 at the 90% mark, so the storm list (7 minutes) stays the slow end. Where a KDP or velocity file came later than that, its own upload time counts (KDP: at most 12 minutes, then without it).
4. **A scan without both velocity files** gets no mark. It counts as missed and isn't left out. The same for a scan without a volume file.
5. **ProbSevere gaps.** NOAA's archive has no files for May 17 to 19, 2021. Days with more than a tenth of the files missing are left out of every comparison with ProbTor, for both sides, and stay in everywhere else. The same on the proof days.

## Frozen
Written 2026-12-23 23:45 UTC, from the choice days only, before any file of 2023 or newer was opened. The numbers are in `frozen.json`, its hash in `frozen.sha256`, the counts behind them in `choice-days.json`.

- **Strong level:** one scan at 0.78 or above.
- **Weaker level:** two scans in a row at 0.18 or above.
- **Quick stop:** not stopped. At 20 of 100 tornadoes found the network has 12.8 of 100 marks right (90% range 5.3 to 25.6), ProbTor 11.1 (5.1 to 23.1).
- No threshold meets all limits on the choice days: at 0.78, the best one by the rule above, right and found both stand at 73% of what limits 1 and 2 ask for.
