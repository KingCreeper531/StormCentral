# How wide should the range for days 8 to 10 be? By region, or one width for all?

Written December 25, 2026, before anything of 2026 was downloaded. The first count (`../days-ahead/RESULT.md`) gave one width for all places, by season. It's too wide on the coast
and too narrow on the plains. The question: does a width by region fit better, so that an app should use it?

## The widths
- NOAA's National Blend (NBE, run of 01 UTC), highs and lows 8, 9 and 10 days ahead, at 104 airports, against what the airport had that day. Day 1 is tomorrow.
- A range runs from a to b in whole °F, what came minus what was said: **the narrowest with at least 80 of 100 days inside.** Of equally narrow ones the one with the most inside, then the most even one.
- **By region:** one for each of high/low, day ahead, season and region (120). **One width:** the same without region (24). Both from all days of 2021 to 2025, in `widths.json`.
  The one width that held on 2022 and 2024 (`../days-ahead/cuts.json`) runs along as a third.
- Days that are over 60 °F off are faults and left out, and counted.

## Which region a town belongs to
By position and height alone (`region.py`), so that the app can do the same. The airports are sorted by it too (`places.csv`):
- **coast**: within 60 km of the sea (`coast.json`, a rough line made from the map's outline by `make-coast.cjs`; without the Great Lakes)
- **mountains**: west of 103.5° W and 800 m or higher; **west**: west of 103.5° W and lower
- **plains**: from 103.5° W to 92.5° W; **east**: the rest
- **Alaska, Hawaii, Puerto Rico**: none. They keep the one width, untested there.

Against the regions made by hand in the first count, only Bangor and Baltimore move, from east to coast.

## Does it help at all? Each of the five years left out once
Yes, in every year. Score by region minus one width: -0.49, -0.47, -0.36, -0.36, -0.46 (each 95% range below 0), together -0.43 (-0.50 to -0.37); against the width that held before
-0.34 (-0.40 to -0.27), although that one was made on three of these years. By region 81 to 82 of 100 lie inside everywhere; with the one width 72 on the plains and 89 on the coast (highs).
The mean width is hardly smaller, 14.9 against 15.1 °F: it's put where it belongs. Had it not helped here, 2026 would stay closed.

## The test: January to November 2026, once
Given by the keeper of the days for highs and lows alone, all days, the 104 airports. Rain, wind, thunder and the rest of the bulletin are thrown away while downloading. December 2026 isn't asked for.
Afterwards these days are used up for ranges. `width.py test` prints the answer; nothing is changed after it.

0. **Are the days right?** What came, moved by a day either way, has to fit worse on day 8 (`width.py days`). If not, the mistake is found first, and told.
1. **It fits:** 75 to 85 of 100 inside, days 8 to 10 together, for each of the 5 regions and each of the 4 seasons, high and low: 18 numbers. **Up to three may miss** (see below). The 120 single ones are only shown.
2. **It's better:** the score of a day is the width plus 10 times what the real value lies outside; lower is better (the usual score for a range of 80%). By region has to have the lower mean on the same
   rows, with the whole 95% range of the difference below 0, against **both** one widths. Ranges from blocks of 10 days, drawn 2,000 times, seed 20261225.
3. Both hold: ranges by region. Else: **the one width stays**, which held already.

## Would a good range pass this test at all?
A step added by the keeper of the days before 2026 was asked for. Each opened year was treated as if it were the test: widths from the other four, days of January to November, the full verdict. First written
down: if with one miss allowed at least 4 of 5 years hold, the rule stays; else the smallest number of misses with which 4 of 5 hold, but 3 at most; not even then: 2026 stays closed.

| Year | of 18 numbers missed | which | score minus one width | minus the old width |
|---|---|---|---|---|
| 2021 | 0 | | -0.48 (-0.67 to -0.32) | -0.30 (-0.43 to -0.16) |
| 2022 | 3 | too narrow: lows on the plains 74.9, winter highs 74.1, winter lows 73.5 | -0.49 (-0.64 to -0.33) | -0.30 (-0.48 to -0.11) |
| 2023 | 0 | | -0.38 (-0.50 to -0.26) | -0.32 (-0.46 to -0.17) |
| 2024 | 7 | too wide, 85.2 to 88.5: highs in the east and on the plains, in spring and winter; lows on the coast, on the plains and in winter | -0.36 (-0.52 to -0.21) | -0.36 (-0.52 to -0.20) |
| 2025 | 0 | | -0.44 (-0.55 to -0.32) | -0.40 (-0.51 to -0.28) |

With one or two misses allowed 3 of 5 years hold, with three 4 of 5. So **three may miss**; the bars and the score stay. That the ranges by region are better held in all five. A year can simply be easier or harder to
forecast than the others: about one test in five would say no to a good range.

## Known beforehand
- Winter is January and February only, and stands on few days. The first days of January are missing on days 8 to 10, as their forecasts were made in December.
- "West" stands on 8 airports, the other regions on 22 to 26. For towns high above the next airport, or right at a border between regions, nothing is shown.
- A range missed because it's too wide is told as that.
- Airports, not towns; one forecast, not every app's. Places near a border between regions get a jump in width; how large the jump is wasn't asked.
- The Blend changes over the years; 2026 is the one the app shows.

# The second part (written December 25, 2026, after `STOPPED.md` and before any forecast made after May 5, 2026 was downloaded)
Decided by the keeper of the days: go on, but **the unseen part is judged by itself.** The first part (January to the middle of May) had been seen, so it decides nothing: 12 of its 14 numbers inside, better than both
one widths, the old version of the Blend.

**The Blend itself changed.** Around May 5, 2026 NOAA brought in version 5.0; daily highs and lows are made in another way there, and the spread with them. Until a fix of June 18 a step was missing in the bulletin,
the high of day 8. On July 28 came 5.0.14 against wrong temperatures, "notably in coastal areas": that's the version of today (the weather service's notices scn26-24, scn26-58, scn26-70, as the keeper read them).
The widths come from the older versions. So this part asks what matters now: do they fit the new one?

**The test, once.** Run of 00 UTC from May 6 on, for days from May 14 to November 30. Widths and score as above. `width.py second` prints the answer.
0. The days first: what came, moved by a day either way, has to fit worse, for highs on day 9 (day 8 is missing for six weeks), for lows on day 8. How many cases each day ahead has is told.
1. **It fits:** 14 numbers (5 regions, summer and fall, high and low), 75 to 85 of 100. The regions over all these days; the rest of spring is shown only. **One may miss:**
   on 2021 to 2025, with the days from May 14 to November 30 and widths from the other four years, 0, 0, 1, 1, 0 missed. With none allowed 3 of 5 years hold, with one all five on this point, and four of five
   the whole verdict (2022 wasn't surely better than the old width: -0.18, -0.41 to 0.08).
2. **It's better:** the score lower than both one widths, the whole 95% range of the difference below 0.
3. **On today's version:** for runs from July 29 on it has to be ahead of both in the middle value; the range is shown.
4. All of it holds: ranges by region, for summer and fall. For winter and spring they rest on the old version only, and that's said plainly. Else the one width stays.

Known beforehand: one summer and one fall. The app's own number from day 8 on is a mix, mostly the Blend, not the bulletin; a range around that mix isn't tested here.

## What takes the place of step 0 (December 28, 2026, written before the test was run)
Step 0 as first written can't tell: it fails in years whose days are right (`STOPPED-2.md`). The word to go on came from the keeper of the days, **after the five small differences in that table had been seen**; the table stays as it is.
What decides instead is a check that knows no temperature, only times (`checksteps.py`): every step carries its own hour, and `get.py` takes the day from that hour, never from the place in the list. So a missing step leaves a gap, it moves nothing.
Runs of 00 UTC at 8 airports, 21 steps each, 12 hours apart, hour 24 to 264:

| Runs | days | all 21 steps at all 8 | else |
|---|---|---|---|
| May 6 to June 17 | 43 | 0 | the high of day 8 (hour 192) missing at all 8, every day |
| June 18 to July 28 | 41 | 36 | the same step missing at all 8 on 5 days |
| from July 29 | 125 | 124 | November 4: no run in the archive |

Every case stays in. Nothing else about the test was changed.
