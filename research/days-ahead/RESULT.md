# How many days ahead is a forecast still worth something?

December 25, 2026. NOAA's National Blend of Models, made in the evening, at 104 US airports. The rules (`RULES.md`) were fixed first, the answers chosen on 2021, 2023 and 2025
(`RESULT-OPEN.md`), and then tested **once** on 2022 and 2024, which had been kept closed (`verdict.py`, `closed/verdict.txt`). 1,568,014 forecasts of a high or low and
1,409,863 of rain in the test.

## The answer
Compared with what's usual for the date, the forecast is **clearly better until day 9 for the high, day 10 for the low, and day 8 for the chance of rain.** The closed years
gave exactly the same three days. "Clearly" is a bar of our own: misses at least 20% smaller than the usual's (for rain a score 10% better). With another bar the days are others.
A little better it still is on day 11, where this forecast ends. Tomorrow is day 1.

| Day ahead | High off by (°F) | Low off by | High within 5 °F | gain, high | gain, low | gain, rain |
|---|---|---|---|---|---|---|
| 1 | 2.0 | | 94 of 100 | 72% (71–73) | | 52% (48–55) |
| 3 | 2.5 | 2.7 | 90 | 65% (63–66) | 57% (55–59) | 41% (39–44) |
| 5 | 3.2 | 3.1 | 82 | 54% (52–56) | 50% (48–52) | 30% (28–32) |
| 7 | 4.3 | 3.7 | 71 | 39% (37–42) | 40% (37–43) | 18% (16–20) |
| 8 | 4.8 | 4.0 | 67 | 32% (29–35) | 34% (31–37) | 13% (11–15) |
| 9 | 5.2 | 4.4 | 63 | 26% (23–29) | 29% (25–33) | 9% (8–11) |
| 10 | 5.7 | 4.7 | 59 | 19.5% (16–22) | 24% (20–27) | 6% (5–8) |
| the usual | 7.1 | 6.2 | 45 | | | |

(2022 and 2024; 95% ranges.)

## What was asked, and what held
| | open years | closed years | |
|---|---|---|---|
| High, last day | 9 | 9 (2022: 9, 2024: 10) | holds |
| Low, last day | 10 | 10 (9, 10) | holds |
| Rain, last day | 8 | 8 (8, 8) | holds |
| San Diego, shorter | 6 | 5 | holds |
| Los Angeles and San Francisco, shorter | 7 | 6 | holds |
| Brownsville and Abilene, longer | 11 or more | 11 or more | holds |
| New Orleans, longer | 11 or more | 9, the middle place's day | **doesn't hold**, isn't told |
| Ranges, 80 of 100 days inside | 81 to 85 | 82 to 85 | hold; day 1 for the high is a hair too wide (85.1), the one miss allowed |
| The forecast's own spread knows its sure days | 1.3 to 1.9 times | 1.3 to 1.9 times | holds on every day ahead |

In San Diego, Los Angeles and San Francisco the forecast isn't bad (3.5 to 4.1 °F off on day 10). The days there are so alike that the usual is hard to beat.

## For the app
1. **The high as a single number until day 7.** It's within 5 °F two times in three until day 7 on the open years and 8 on the closed; in winter and spring until day 6 or 7, in summer on every day. From day 8 on a range is more honest.
2. **How wide**, 8 of 10 days, °F to add to the number (from the open years, held on the closed ones):

| | winter | spring | summer | fall |
|---|---|---|---|---|
| High, day 8 | -9 to +9 | -10 to +8 | -7 to +5 | -7 to +8 |
| High, day 9 | -10 to +10 | -10 to +9 | -8 to +5 | -8 to +9 |
| High, day 10 | -10 to +12 | -11 to +9 | -9 to +5 | -8 to +10 |
| Low, day 8 | -9 to +8 | -7 to +6 | -5 to +5 | -7 to +6 |
| Low, day 9 | -10 to +9 | -8 to +7 | -5 to +5 | -7 to +7 |
| Low, day 10 | -10 to +10 | -8 to +7 | -5 to +5 | -8 to +7 |

   The test was for all seasons together; by season it's shown only. All places have the same range here: most likely too wide for the coast and too narrow for the plains.
3. **Rain from day 9 on** says little more than how often it rains there at that time of year (in summer from day 7 on). The chances themselves are honest: on day 7 it rained after
   "15 to 24%" 20 of 100 times, after "45 to 54%" 50. That's for 12 hours, not for a whole day.
4. **The Blend's own spread** can say which days are surer: on day 8 the high is off by 6.2 °F in the third where it's least sure, by 4.0 in the surest. Ranges made from it weren't tested, nor ranges by region; each would need a small test of its own.

## Proposed for the Discoveries page
> **How far ahead can you trust a forecast?** We compared five years of the National Weather Service's blended forecast with what really came at 104 US airports. Tomorrow's high is off by 2 °F on
> average, the one in a week by about 4, the one in ten days by almost 6. Just taking what's usual for the date is off by 7. So the forecast is clearly better than the calendar until about day 9 for highs and
> day 8 for the chance of rain in 12 hours. By "clearly" we mean misses at least a fifth smaller than the calendar's (for rain, a score at least a tenth better). In San Diego, Los Angeles and San Francisco it's
> only until day 5 or 6 for highs: the days there are so alike that the calendar is nearly as good. We set the rules first and tested them on two years we hadn't looked at.

## Not tested, and weak spots
Other forecasts than the Blend; towns away from an airport; Alaska, Hawaii, Puerto Rico; rain for a whole day. The bulletin's low is the night's, the airport's the calendar day's: at 8 places of the open years that
made day 2 look 0.3 °F worse than it is. Gauges catch snow badly. 31 forecasts or measurements over 60 °F from the usual were left out in the closed years. The published work we read (Brooks and others, 1997, Oklahoma City)
found TV rain chances hardly better than the usual by day 3 and 4; here it's day 8, 25 years and more later, with another forecast and another measure, so the two can't be set side by side as progress.

Checked by a second session with its own code, from the archive: San Diego, Chicago, Abilene and New Orleans, highs of the closed years, no difference. Lows, rain, ranges and spread weren't counted a second time.
