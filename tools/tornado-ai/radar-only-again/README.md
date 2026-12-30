# The radar-only count, once more
Counted 2026-12-30, 03:31 to 03:33 UTC, after the keeper's one count (`tornado-proof/RADAR-ONLY.md`, "The result", tornado-look-test f2a8c5f7f). The rule asks for it. `again.py` is written anew from the written rules: own reading of Storm Events, own joining of a tornado's pieces, own marks, own ranges (another draw), nothing of the common judge. Distances are exact along the track, where the judge takes one point a minute.

**"Without" has no network. The result is the same: 394 to 492 right marks of 1,906, +98.**

| 706 days, 2,140 tornadoes, 204 of EF2 and stronger | keeper | here |
|---|---|---|
| right marks, without and with | 394, 492 | 394, 492 |
| difference, 99.7% range | +98, +48 to +158 | +98, +47 to +163 |
| without the three biggest days | +95 | +95 |
| still to come, without and with | 196, 281 | 196, 282 |
| tornadoes found | 425, 554 | 425, 555 |
| EF2 and stronger found | 102, 123 | 102, 123 |
| lists after 10 minutes | 371, 475 | 371, 475 |
| without networks A and W | +72 | +72 |
| networks A and W alone | +87 | +87 |
| by year, 2015 to 2020 | 27, 13, 9, 9, 30, 10 | the same |

- The one mark and one tornado more come from the exact distances.
- **A first run was wrong and is told here:** NOAA's folder holds up to three versions of a year, and all were read, so tornadoes counted twice (4,101). The right marks were 395 and 492 even so. The run above takes the newest file of each year (named in `again.txt`).
- Of the six yearly files only tornadoes that began on days of `first` were kept, by their date, unseen; the files were deleted. The kept records aren't in the repository.

`python again.py keep <yearly files> <days.txt> <kept.csv>`, then `python again.py count <kept.csv> <days.txt> <folder of radar-only-data/join_first.py> 2015-05-17`
