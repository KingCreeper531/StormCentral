# How many days ahead is a forecast still worth something? The rules, before counting

Written December 25, 2026, before any forecast was compared with what came. Looked at until then: the format of the files (Boston, one day each in
November 2020, 2021, 2023 and 2025), without the weather that followed.

## What is asked
Until which day ahead does NOAA's forecast say clearly more than "what's usual for the date", for the high, the low and the rain? Where is
it shorter or longer? Should an app show days 8 to 10 as less sure, and how wide?

## Already known
- Brooks, Witt and Eilts (NSSL, 1997; read): Oklahoma City, 1994/95, five sources. High off by 3.6 to 4.2 °F one day ahead, 7.1 to 7.5 on day 5. The rain
  chances of two TV stations were 5% or less better than the usual by day 3 and 4, and worse by day 7.
- A web page of 2026 gives the Blend's highs at 12 large airports for 2025 (about 2 °F off on day 1, 5.6 on day 10, normals 6.7). Seen in a search
  result only, the page can't be opened from here; not quoted anywhere before it's read. This count is wider: 104 places, five years, lows, rain,
  seasons, regions, a second opponent, and years kept closed.

## Data
- **Forecast:** NOAA's National Blend of Models, station bulletin NBE (extended), the run of 01 UTC (evening before in the US), from Iowa State University's
  archive (IEM): highs, lows, their spread, and the chance of rain in 12 hours. Day 1 is tomorrow; highs reach day 11, lows run from day 2 (the
  bulletin starts after tomorrow's low) to day 11.
- **What came:** the airport's own day (IEM): high, low; and hourly rain, summed over the bulletin's 12 hours; rain is 0.01 in and more.
- **What's usual:** the mean high and low of 1991 to 2020 over the 31 days around the date. For rain, how often it rained in that half of the day
  within 30 days of the date, in the other years of this count (never the year asked; closed years are asked with open years only).
- **Like today:** the high, low, or rain (as 0 or 100%) of the day on whose evening the forecast is made.
- **104 airports**, chosen by hand by region before any result, in `places.csv`: 24 on the coast, 24 on the plains, 24 in the mountains,
  24 inland in the East, 8 in the dry and valley West. Alaska, Hawaii and Puerto Rico aren't in it.
- A day counts for a place only with forecast and measurement. A place with under 200 days in a year is left out for that year. Highs or lows more than
  60 °F from the usual are faults and left out, and counted.

## Open and closed
- **Open: 2021, 2023, 2025.** Everything is tried and chosen there.
- **Closed: 2022, 2024.** Not downloaded before the open result is written down and pushed. Opened once.
- A forecast counts for the year of the day it's for. No measurement of a closed year is downloaded with an open one, and forecasts made in late
  December for January are thrown away as they come in.
- 2026 isn't used, as long as the keeper of the days doesn't say otherwise.

## What is counted, for each day ahead
1. Mean miss of the high and the low (°F), and how often within 3 and 5 °F, for the forecast, the usual and "like today".
2. **Gain** = 1 − miss of the forecast ÷ miss of the usual. For rain: the same with Brier's score.
3. Of the times it says 0–5, 5–15, 15–25 … 85–95, 95–100%: how often it rained.
4. All by season (December to February, and so on) and by region.
Ranges: 95%, by drawing blocks of 10 days (all places together) 1,000 times.

## What the answer goes by
- **"Clearly better than the usual"**: a gain of 20% or more for temperatures, 10% or more for rain, with the whole range above half of that.
- **"Still better"**: the whole range above 0.
- **The answer** is the last day until which every day is clearly better. It holds if the closed years give the same day or the one beside it.
- **A town where it's shorter or longer:** each place's own last day for the high, on the open years. The three shortest and three longest are named in
  RESULT-OPEN.md. One is told only if on the closed years it's at least 2 days from the middle place, on the same side.
- **The app:** a single number is honest as long as it's within 5 °F two times in three. From the first day on which it isn't (by season), a range is
  proposed: from the 10th to the 90th of 100 misses of the open years, by day ahead and season. It holds if 75 to 85 of 100 fall into it on the closed
  years. Also tried: whether the Blend's own spread tells the sure days from the unsure ones (miss in its lowest and highest third).
- "It isn't so" is a full result. Nothing is moved after the closed years are open.

## Known weak spots
- The bulletin's low is the night's, the airport's is the calendar day's: a cold evening makes it lower. That counts against the forecast, not
  against the other two. Checked with hourly temperatures at 8 places of the open years, and told.
- The Blend got new versions in these years; every year is shown by itself.
- An airport isn't a town, and the Blend isn't every app's forecast.
- 240 rain periods a year share the same weather over many places: that's why whole blocks of days are drawn.
