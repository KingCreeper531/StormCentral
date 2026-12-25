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
1. **It fits:** 75 to 85 of 100 inside, days 8 to 10 together, for each of the 5 regions and each of the 4 seasons, high and low: 18 numbers. One may miss. The 120 single ones are only shown.
2. **It's better:** the score of a day is the width plus 10 times what the real value lies outside; lower is better (the usual score for a range of 80%). By region has to have the lower mean on the same
   rows, with the whole 95% range of the difference below 0, against **both** one widths. Ranges from blocks of 10 days, drawn 2,000 times, seed 20261225.
3. Both hold: ranges by region. Else: **the one width stays**, which held already.

## Known beforehand
- Winter is January and February only, and stands on few days. The first days of January are missing on days 8 to 10, as their forecasts were made in December.
- A range missed because it's too wide is told as that.
- Airports, not towns; one forecast, not every app's. Places near a border between regions get a jump in width; how large the jump is wasn't asked.
- The Blend changes over the years; 2026 is the one the app shows.
