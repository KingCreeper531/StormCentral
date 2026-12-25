# Should a mark in a line of storms be a stretch of the line?

**No (counted 2026-12-24, 20:40 UTC).** A stretch covers a lot more ground and finds little more. Lowering the level of the point marks until they cover the same ground finds far more tornadoes. Marks stay points. The result is at the end; everything before it was written and pushed before the count.

Asked by the parent session on 2026-12-24. This is one idea with one setting. The rule below was pushed before any count.

**Why.** Of 110 missed tornadoes in lines, 18 had a mark at the right time but 10 to 25 km away (`tornado-sky`, `tools/tornado-missed`). They lay as often left as right of it, so moving the mark doesn't help. A longer mark might. But a bigger mark catches more tornadoes even if it knows nothing more, so it has to pay for its ground.

## The rule
**In a line** is a mark when the rain of 35 dBZ and more around it is one piece at least 100 km long and at least 3 times as long as wide. That is the picture part of tornado-missed's definition, unchanged. The picture is NOAA's national radar mosaic, the newest one that could be read 30 seconds before the mark begins, at most 10 minutes old. Reports and texts written afterwards aren't used. Without a picture, or without a line, the mark stays as it is.

**The stretch.** 25 km to each side of the mark along the line, and 10 km around it, so 50 km by 20 km with round ends: 1,314 km² instead of 314, 4.2 times as much. The direction is that of the piece within 50 km of the mark. The stretch moves with the storm like every mark, and holds 30 minutes.

**Right, found, covered** are the judge's own (version 4), only with the distance to the stretch instead of the point: a tornado within 10 km of it at the same moment, 5 minutes before to 30 minutes after. Nothing inside a mark begins another one.

**Ground:** the area under all marks at a moment, overlaps once, every 5 minutes, added up over the day (km² times hours).

## What decides
Right marks can't decide: at the same ground there are fewer of the bigger marks. So:

**The number: tornadoes found a day, stretches minus points, both covering as much ground as the point marks do at 2.7 marks a day.** The level of the stretches is raised until that fits.
- The bar is GAIN.md's: 99% range above zero (10,000 draws of blocks of 5 days), and still above zero without the three biggest days.
- **Each path by itself.** Path 1 (`net-line`, at the judge's better place) decides for path 1. For path 2 (`blend`) there are few days: it needs a middle value above zero there **and** path 1 has to pass.

## Days
The 71 days that both paths have scored gave the idea, so they decide nothing; the code is tried out on them. Counted on:
- path 1: its other 128 newer days (2023 to 2025)
- path 2: its other 44 open days, without the five with wrong upload times

None of them is a compare day, a closed day or off limits.

## Shown beside it, deciding nothing
- At 2.7 marks a day, both ways: right marks, tornadoes found, how much more ground
- The same comparison at the ground the stretches cover at 2.7 a day
- How many marks are in a line
- **Two controls with exactly as much ground for the same marks:** a stretch across the line, and a circle of 20.5 km. If they do as well, the line isn't what helps, only the size.

## If it passes
It is a change of the mark, not of the forecast. Then for the joined version, written down before the next block:
- whoever it is compared with gets the same marks: ProbTor, TVS and warnings in a line become stretches too
- the limits 1, 2 and 4 stay counted with 10 km around the point, because a bigger mark meets them more easily without knowing more

If it doesn't pass, marks stay points and it isn't tried again with other lengths on these days.

## The result (2026-12-24, 20:40 UTC)
| | Path 1, 128 days, 655 tornadoes | Path 2, 44 days, 441 tornadoes |
|---|---|---|
| **At the ground of point marks at 2.7 a day: tornadoes found, points and stretches** | 172 and 129 | 70 and 52 |
| **Difference a day, 99% range** | **-0.33 [-0.61 to -0.13]** | **-0.42 [-0.86 to -0.10]** |
| The same without the three biggest days | -0.20 [-0.35 to -0.08] | -0.27 [-0.54 to -0.05] |
| Marks a day then, points and stretches | 2.7 and 1.3 | 2.7 and 1.5 |

**Not passed, for either path.** The whole range is below zero, so it isn't a matter of too few days.

**What was asked: at 2.7 marks a day both ways**

| | Path 1, points | stretches | Path 2, points | stretches |
|---|---|---|---|---|
| Right marks | 167 | 176 | 56 | 61 |
| Right of 100 | 48.3 | 50.9 | 47.1 | 51.0 |
| Tornadoes found | 172 | 185 | 70 | 77 |
| Ground, km² times hours a day | 415 | 885 | 417 | 836 |

So stretches bring 9 more right marks for 2.1 times the ground (path 2: 5 for 2.0 times). **Point marks that cover this much more ground, 5.8 a day instead of 2.7, have 246 right marks** (path 2: 5.5 a day, 97), though then 33 and 40 of 100 are right. These days have more tornadoes than usual, so "of 100" is higher here than it would be on ordinary days.

**The line hardly matters.** A circle with the same ground does as well as the stretch (path 1: 132 found to 129, path 2: 50 to 52), and a stretch across the line only a little worse (127 and 51). About 36 of 100 marks of path 1 are in a line, 32 of 100 of path 2.

**Why the 18 missed ones didn't mean more:** they were 18 of 110 missed lines. To reach them, every mark in a line has to become 4 times as big, and most of those marks are right already or wrong altogether.

**Added after the count: do point marks in a line say too much about the place?** A little, perhaps. Of path 1's point marks in a line 60 of 135 are right, 44 of 100 [34 to 53], of the others 106 of 210, 50 of 100 [42 to 56]. Path 2: 14 of 38 and 41 of 80. The ranges overlap.

**Limits.** One length, one definition of a line. Rain in one piece over 100 km but wider than a third of that isn't a line here, so some lines inside big rain areas count as points. No other length is tried on these days.

To do it again: `python wider.py <work> <days> <rows> <folder>` with the days of `wider-days.json` (path 1 with `--listed`); `test_wider.py` checks that its point marks are the judge's.
