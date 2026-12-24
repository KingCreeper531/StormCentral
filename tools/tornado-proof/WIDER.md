# Should a mark in a line of storms be a stretch of the line?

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
