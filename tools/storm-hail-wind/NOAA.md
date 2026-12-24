# What has to be beaten

Counted 2026-12-24, 21:45 UTC, with `noaa.py`, `ahead.py` and the rules of `DATA.md`. NOAA's version 3, next 60 minutes, 147 free days: 50 with live files (August to December 2025) and 97 of 2023 from the published storms, which hold only the first half of each storm's life. My 93 check days are left out. Ranges are 99%.

| At NOAA's 50% | Marks a day | Right of 100 | Right where people live | Reports found of 100 | Radar hail size, same number of marks |
|---|---|---|---|---|---|
| Hail 1 inch, all days | 18.2 | 38.6 [32.2 to 43.9] | 51.0 [43.7 to 59.1] | 54.0 [48.5 to 59.0] | 31.0 right |
| – live days only | 10.5 | 19.6 [13.5 to 22.8] | 41.0 [28.1 to 58.1] | 71.8 [53.3 to 83.5] | 14.6 right |
| Wind, all days | 10.6 | 35.4 [29.8 to 40.2] | 42.4 [34.5 to 48.9] | 19.9 [15.5 to 25.2] | 18.6 right |
| – live days only | 8.0 | 24.5 [13.0 to 33.2] | 30.4 [16.8 to 47.7] | 35.7 [14.7 to 49.9] | 12.5 right |
| Hail 2 inches, all days (as many marks as "2 inches on radar") | 6.3 | 19.3 [14.0 to 23.6] | 22.5 [14.5 to 28.7] | 48.8 [40.0 to 59.1] | 15.3 right |

The row for 2 inches uses ProbHail, though it isn't made for that size. "Found" counts only reports that had a storm within 5 km.

- **NOAA beats the simple rule for all three.** Right marks a day more: hail 1 inch +1.40 [0.62 to 2.39], wind +1.77 [0.94 to 2.85], hail 2 inches +0.25 [0.09 to 0.44]; without the three biggest days +1.04, +1.57 and +0.24. So ProbHail and ProbWind are the opponents. On the live days alone: +0.53 [0.10 to 1.30], +0.96 [0.13 to 2.03], and for 2 inches +0.16 [0.00 to 0.50], too few to tell.
- **Do NOAA's chances come true?** Only storms with 5,000 people or more within 10 km. Fairly well, a little too high. Hail: said 24, 45, 65, 86, came 20, 38, 57, 72 of 100. Wind: said 24, 44, 64, came 18, 35, 56. On the live days (autumn, fewer rows) the wind chances are too high: said 44, came 18 [7 to 26].
- **Wind above 80% is almost never said** (0.3 marks a day).
- **Measured gusts** of 58 mph and more: 11.8 of 100 wind marks at 50% are right [8.9 to 14.8]. Few places measure.

## What "gusts run ahead" costs (information only)
35 days with reports, every fourth of the same days; distance to the nearest outline at the report's minute.

| Reports with a storm within | 0 km | 5 km | 10 km | 15 km | 25 km |
|---|---|---|---|---|---|
| Hail 1 inch (856) | 88 | 96 | 98 | 98 | 99 of 100 |
| Wind (2,035) | 44 | 71 | 84 | 90 | 95 |
| Wind, measured 58 mph (413) | 38 | 59 | 68 | 77 | 85 |

Of the wind reports 5 to 15 km away, 43 of 100 lie ahead of the storm, 47 beside it and 7 behind. So the 5 km rule loses 29 of 100 wind reports, 10 km would lose 16 and 15 km 10. It loses them for everybody, and a wider rule would also give storms reports that aren't theirs.
