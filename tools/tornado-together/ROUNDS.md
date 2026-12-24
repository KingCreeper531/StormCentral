# Tornado together: the log

An experiment. Two models give the chance of a tornado within 10 km in the next 30 minutes; this folder joins them into one list of marks. It isn't a warning and never feeds the app's alerts.

- **Path 1** (`../tornado-ai/ROUNDS.md`): storms on the radars' own lists, ProbSevere's values, and the published TorNet network on raw scans.
- **Path 2** (`../tornado-early/ROUNDS.md`): trees and a small network on NOAA's merged MRMS fields, at every place with rotation.

The rules of `../tornado-proof/RULES.md` hold. The 120 closed days, the off-limits spans and everything from 2026 on are dropped the moment a table is read (`rows.py`), before anything is counted.

## Written down before any result (2026-12-24, 18:55 UTC)

**Days.** Choosing is done on the open free days that aren't compare days and that both paths have scored. The 200 compare days are for one count of each kept version. Before this folder they had been looked at for many versions of both paths, and both paths stopped or changed because of them, so a number on them is a little too good. This log counts every further use.

**Learning.** Each path's chance for a day comes from a model that hasn't learned from it. The second step is scored in folds as well: blocks of 14 days, 3 days clear on both sides, the paths' own folds. One thing can't be undone: a chance on a learning day of the second step may come from a path's model that had learned from the day being judged. For a line with a handful of numbers that is hardly a way in; for bigger steps it is checked.

**First question: how different are they?** At the same number of marks a day for both (1, 2.5 and 5): tornadoes found by both, by one alone, by neither; right marks on the same storm; wrong marks shared. Shared means within 10 km at the later one's beginning, the earlier one moved on, while both hold.

**Joining.** Every row of either path is a candidate. Beside its own chance stands the other path's last word: known by then, at most 10 minutes old, moved on, within 10 km. One list of marks comes out, and the judge's 10 km rule keeps a storm from being marked twice.
1. `either`: the higher of the two, each set right by itself first.
2. `line`: a straight line on both chances (log odds) and whether each path says anything.
3. `trees`: small trees on the same four columns.

**What counts as a gain** (changed 2026-12-24, 19:00 UTC, still before any result: the keeper's `../tornado-proof/GAIN.md` came in and is stricter than what stood here). The one number is **right marks at 2.7 marks a day**, on open days outside the compare days, in folds.
- `line` is kept if it has more of them than the better path alone, with the 99% range of the difference above zero (10,000 draws of blocks of 5 days), and still more without the three biggest days.
- `trees`, or anything bigger, replaces the line only if the same holds against the line, for two random draws.
- A new input is kept if the same holds against the version without it. Each is tested once, when its session says that it is ready.
- What only passes at 90% is a lead: once more, unchanged, on days not looked at for it.
- Right marks before a warning or without one are reported every time. They decide nothing alone, but no version is a candidate under 10 of 100.
- At most ten ideas, each written here before its result. At most five looks at the compare days.

## The tables, and which days there are (19:00 UTC)
Version 1 of both, from branch `tornado-tables`. Path 1's chance is its second step (`second`); on its older days (2020 to 2022) only its first step, because the network may have learned from those days.

| Days | Path 1 | Path 2 | Both |
|---|---|---|---|
| Open, with the network's looks | 140 | 120 | **12** |
| Open, path 1 without the network | 663 | 120 | 59 |
| Compare days | 198 | 80 | 79 |

Twelve days are too few to teach even a line. More overlap has to come first: path 1's network on path 2's 48 other open days of 2023 to 2025, and path 2's fields on path 1's 128 other newer days.

**Two traps in the tables.**
- Path 2's table holds one in five of its rows under 0.01, but *every* right one of them. As a neighbor, such a row would tell the truth merely by being there. All of its rows under 0.01 are dropped.
- Path 2's files that came 30 minutes or more late still count as 2 minutes late on 12 of its days, most of them in June 2025 (found by the keeper). Its next version is to fix that; until then its numbers are a little too good.

**Counted again here first:** path 2 alone on its 80 compare days gives 28.5 of 100 right at 1.8 marks a day and 19.0 found; its log says 28.2 and 19.4. The small difference is the way between two thresholds.

**First count, how different they are:** on the 12 and the 59 open days, and on the 79 compare days (look 1 of 5; nothing is chosen by it). Path 1's folds and path 2's are the same.
