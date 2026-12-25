# The open years: 2021, 2023, 2025

Written December 25, 2026, before anything of 2022 or 2024 was downloaded. Rules: `RULES.md`. Tables: `open/`. 104 airports, 2,349,526 forecasts
of a high or a low, 2,117,769 of rain in 12 hours, each day from 1 to 11 days ahead.

## The test of the days came first
What came, moved by a day either way or in its place: highs one day ahead 5.2, **1.98**, 5.2 °F off, and at each of the 104 places the right day is
the best one. Lows two days ahead 4.2, **2.5**, 4.9. Rain moved by -12, -2, -1, 0, 1, 2, 12 hours: 0.1260, 0.0739, 0.0722, **0.0720**, 0.0733, 0.0760, 0.1292.

## The three answers, to be tested once on 2022 and 2024
| | clearly better than the usual until | still a little better until |
|---|---|---|
| High | **day 9** | day 11, where the bulletin ends |
| Low | **day 10** (at the edge: a gain of 20.1% where 20 are asked) | day 11 |
| Rain in 12 hours | **day 8** | day 11 |

They hold if the closed years give the same day or the one beside it.

| Day ahead | High off by (°F) | the usual | gain (range) | Low off by | gain (range) | Rain: gain (range) |
|---|---|---|---|---|---|---|
| 1 | 2.0 | 7.1 | 72% (71–73) | | | 51% (48–53) |
| 3 | 2.5 | 7.1 | 64% (63–66) | 2.6 | 56% (54–57) | 40% (37–42) |
| 5 | 3.3 | 7.1 | 53% (52–55) | 3.1 | 48% (47–50) | 28% (26–30) |
| 7 | 4.4 | 7.1 | 38% (36–41) | 3.7 | 37% (35–39) | 15% (14–17) |
| 8 | 4.9 | 7.1 | 31% (29–33) | 4.1 | 31% (29–34) | 11% (9–12) |
| 9 | 5.4 | 7.1 | 24% (22–26) | 4.4 | 26% (24–28) | 7% (6–9) |
| 10 | 5.8 | 7.1 | 18% (15–20) | 4.7 | 20% (18–22) | 5% (4–6) |
| 11 | 6.1 | 7.1 | 13% (11–16) | 5.0 | 16% (14–18) | 3% (2–4) |

The usual low is 5.9 °F off. "Like today" is worse than the usual from day 2 on for highs, and always for lows and rain.

- **Seasons:** highs until day 10 in winter, 9 in spring and fall, 8 in summer. Rain until day 9 in winter, 8 in spring and fall, 6 in summer; in summer from day 10 on
  the rain chance is no better than the usual.
- **Rain chances are honest far out**: on day 7 it rained after "15 to 24%" 20 of 100 times, after "45 to 54%" 49. High ones are a little too high: on day 10 after
  "65 to 74%" 57 of 100. They only get rarer: on day 10 the forecast hardly says more than 50% any more.
- **Year by year:** highs until day 9 in each of the three, lows until 9, 10, 10, rain until 7, 8, 8.

## Places
60 of 104 have day 9 for the high, the middle place too; 82 have 9 or 10.
- Shortest: **San Diego (day 6), San Francisco (7), Los Angeles (7)**. Their forecasts aren't bad, only 3.5 to 3.9 °F off on day 10: the usual is hard to beat there (3.4 to 4.1 °F off).
- Longest: **Brownsville, New Orleans, Abilene (11 or more)**. Three others have 11 too: Galveston, Corpus Christi, Tampa.

Each is told only if on the closed years it's 2 days or more from the middle place, on the same side.

## For the app
- **A single number** is within 5 °F two times in three until day 7 for highs over the whole year; it isn't from day 8 on (day 7 in winter and spring, 8 in fall, never in summer). For lows from
  day 10 on (day 7 in winter, 10 in spring and fall, never in summer).
- **The ranges** are in `cuts.json`: 80 of 100 days, by day ahead and season. How much warmer or colder it came than said, highs, °F:

| Day ahead | winter | spring | summer | fall |
|---|---|---|---|---|
| 5 | -6 to 6 | -6 to 5 | -6 to 3 | -5 to 5 |
| 8 | -9 to 9 | -10 to 8 | -7 to 5 | -7 to 8 |
| 10 | -10 to 12 | -11 to 9 | -9 to 5 | -8 to 10 |

  As the numbers are whole degrees and the ends count, 81 to 85 of 100 lie inside on the open years themselves.
- **The Blend's own spread knows its sure days:** in its highest third the miss is 1.3 to 1.9 times that in its lowest, on every day ahead (highs on day 8: 6.4 against 4.1 °F; range of the
  ratio 1.5 to 1.6). Asked for on the closed years: 1.25, the whole range above 1. The thirds aren't equal in size, as the spread comes in whole degrees.

## What fell out, and what was changed since the rules
- Two airports stood in the list under an old code with an empty archive: Kalispell (FCA, now GPI) and Yuma (YUM, now NYL). Changed before the first count.
- The usual for rain is from 2012 to 2020, not 2011: that year's list has only the wet hours, so the rule for missing hours threw it out at all places. At Eagle, Colorado two more years.
- 32 forecasts or measurements over 60 °F from the usual were left out as faults. No place and no year of rain fell out.
- `nightlow.py` asks again when the connection breaks. Nothing else was changed in the scripts.

## Weak spots that were looked at
- **The night's low** instead of the calendar day's, at 8 places: day 2 is 2.11 instead of 2.43 °F off, 0.3 better, under the half degree of the rules; from day 7 on it's no better. So the lows are a
  little better in truth on the first days, and the answer for the low doesn't rest on it.
- Not tested: other forecasts than the Blend, towns away from an airport, Alaska, Hawaii, how gauges catch snow.
