# Strong wind on a day without a storm: what may be said of it?

Daily's row says "gusts to 52 mph". Does it come true? 849 airports of the lower 48 with one-minute stations, 240 days drawn at random
(A: 120 from October 2023 to May 2025, to find; B: 120 from June 2025 to December 20, 2026, to check; three of four from October to May),
201,456 place-days. The rule was written down before the count (`RULE.md`). December 25, 2026.

- **Forecast:** the page's own formula for today (`src/lib/us-mix.ts`) worked out from NOAA's archive of the 06 UTC runs: the Blend's
  gusts at the airport and HRRR's at its grid point, the strongest of the local day.
- **Measured:** the day's strongest gust in the airport's own reports (Iowa Environmental Mesonet). They come in whole knots: 39.4 mph
  and more counts as 40.
- Left out: days with a chance of thunder of 20 % or more in the Blend, and, for the table, days with a Wind Advisory, High Wind Warning
  or Blizzard Warning for the airport's zone.

| Gusts forecast, mph | place-days A / B | 40 came, of 100 | 45 | 50 | 58 |
|---|---|---|---|---|---|
| 40 to 45 | 3465 / 3667 | 52 / 51 | 22 / 20 | 8 / 7 | 2 / 1 |
| 45 to 50 | 1537 / 1649 | 71 / 75 | 41 / 46 | 17 / 18 | 3 / 3 |
| 50 to 55 | 612 / 600 | 83 / 88 | 62 / 68 | 33 / 40 | 5 / 8 |
| 55 to 60 | 238 / 210 | 90 / 92 | 76 / 82 | 53 / 67 | 19 / 26 |
| 60 and more | 147 / 128 | 96 / 93 | 92 / 87 | 82 / 79 | 45 / 52 |

The rule: "expect" takes 75 of 100 in both sets, with 50 place-days or more on 20 days or more in each. So the forecast's own figure
can't be promised, a smaller one can:

| Forecast | Said | Came, A / B (95 % range, by days) |
|---|---|---|
| 50 to 59 mph | "Expect gusts over 40 mph today." | 85 (82–88) / 89 (85–92) |
| 60 mph and more | "Expect gusts over 50 mph today." | 82 (72–90) / 79 (65–89) |

In other units the figures are round ones close by: 65 and 80 km/h, 35 and 40 knots, 18 and 22 m/s. In knots "over 40" also from 60 mph
on (90 / 84 of 100): 45 knots, 51.8 mph, came on 80 / 71 and breaks the rule in the second set.

## The rest of the day

The hours still to come, from the 18 UTC run (12:30 to 3:30 PM there, to midnight) and the 00 UTC run (6 to 9 PM there, to 6 AM), measured by
the hour on the same days (`late.py`, `obs.py`, `late_an.py`). The hours follow the page's own way of bending them to the day's figure.

| Gusts forecast, mph | place-days A / B | 40 came, of 100 | 50 |
|---|---|---|---|
| afternoon, 50 to 59 | 246 / 229 | 83 / 87 | 50 / 55 |
| afternoon, 60 and more | 38 / 26 | 97 / 96 | 79 / 92 |
| evening, 50 to 59 | 63 / 65 | 89 / 92 | 62 / 66 |
| evening, 60 and more | 8 / 2 | 100 / 100 | 100 / 100 |

- "Over 40" holds in the afternoon as a whole and tonight. "Over 50" doesn't reach the 50 place-days the rule asks for: from noon on it's
  "over 40" at 60 mph too.
- By the hour (50 mph and more): at noon 90 / 94 of 100, at 1 PM 87 / 94, at 2 PM 73 / 69 (26 and 42 place-days), at 3 PM 57 / 75 (14 and
  12). 4 and 5 PM weren't counted. So nothing is said from 2 PM to 6 PM. The 2 and 3 PM cases are few, and all in the East (that run finds
  the West at noon), so the hour and the region can't be told apart.
- From 6 PM on: "tonight", to 6 AM. Hardly anything was counted after 9 PM.

## Built

`src/lib/wind-today.ts`, shown by `src/components/daily/outside-line.tsx` in the place of the cold and heat line. Only for gusts of the
hours still to come today; not with a thunderstorm in those hours, not where a wind, storm or hurricane alert or watch covers them or an
alert names 40 mph or more, not without an answer about alerts, not outside the lower 48 (the mix, and so the count, is for these).
It would stand on 1.35 days a year at the median airport and 3.3 on average, on more than 8.8 at one airport in ten; Rapid City 49,
Cheyenne 45, Cut Bank 45, Laramie 41.

Cold or heat on the same day: both are said, the more dangerous first, the other as its sentence alone below. Cold and heat lead, unless
the forecast has 60 mph or more and skin doesn't freeze within ten minutes. This order is a judgment, not a count.

## Limits

- It misses much: of the days that reached 50 mph the forecast had 50 or more on 44 of 100, 40 or more on 77. No line isn't "no wind".
- West and East differ: over 40 came on 91 and 84 of 100, 50 on 58 and 36. The sentence holds in both.
- Before noon it rests on the count of whole days from the early morning's forecast. No time of day was tried, so none is said, and nothing
  of tomorrow.
- The app has no chance of thunder; a thunderstorm among the hours' weather stands for it. With a chance of 20 to 40 %, 40 mph still came
  on 81 of 100 (162 place-days).
- When the Blend can't be loaded the page shows another forecast, and the sentence is missing: that one wasn't counted.
- Watches weren't told apart in the count: the app is silent under one, the count had such days in.
- Airports are open and flat. Among houses and trees it blows less, on ridges and in passes more.
- What wind does wasn't measured, so nothing is said of power cuts or trees falling. The line below the sentence follows the National
  Weather Service's advice for high wind (weather.gov/safety/wind): secure loose things, keep away from trees.
- The archive's formula is the mix's first step; what the page does later in the day with newer runs isn't in it.
- The mix never goes below HRRR's own gusts from 40 mph on. Without thunder that costs about 0.5 mph (off by 6.9 instead of 6.4 in A, 6.5
  instead of 6.0 in B), but finds more of the strong days; left as it is.

To repeat: the list of stations from IEM (`net.json`), then `get.py 0 1` (NOAA's archives on S3), `ob.py` (IEM, some minutes), `an.py`,
`more.py`, `knots.py`, `rule40.py`; for the rest of the day `late.py 0 1`, `obs.py` (IEM, hours), `late_an.py`.

## A second count, by a reader of this one

Thirty other days of 2026 (January to May, October to December), counted anew; in brackets the reader's own range:

| Forecast gust (mph) | Gusts of 40 came, of 100 | Of 50 | Cases |
|---|---|---|---|
| 45–49 | 74 (66–83) | | 272 |
| 50–59 | 91 (83–97) | 53 | 142 |
| 60 and more | | 83 (45–100) | 24, on 10 days |

By the forecast's run, from 50 mph on: 91 (85–96) of 100 at 18 UTC (114 cases), 88 (77–95) at 0 UTC (48 cases).
