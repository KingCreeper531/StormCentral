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

**What counts as a gain**, on the choosing days, in folds:
- The base is the better path alone at 2.5 marks a day.
- `line` is kept if it has more right marks at 2.5 marks a day with the whole 90% range above zero, also without the biggest day, and isn't worse at 4 and 7.
- `trees`, or anything bigger, replaces the line only if the same holds against the line, for two random draws.
- A new input is kept if the same holds against the version without it. Each is tested once, when its session says that it is ready.
- Right marks before a warning or without one are reported every time. They decide nothing alone, but no version is a candidate under 10 of 100.
- Every idea is written here before its result, and is listed with it.
