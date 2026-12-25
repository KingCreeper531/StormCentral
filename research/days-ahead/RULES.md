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
  within 30 days of the date in 2011 to 2020, the same years for open and closed.
- **Like today:** the high, low, or rain (as 0 or 100%) of the day on whose evening the forecast is made. It's shown and decides nothing.
- **104 airports**, chosen by hand by region before any result, in `places.csv`: 24 on the coast, 24 on the plains, 24 in the mountains,
  24 inland in the East, 8 in the dry and valley West. Alaska, Hawaii and Puerto Rico aren't in it.
- **Rain gauges:** a half-day counts only with all 12 hours in the file. A place's year of rain counts only with at least a third of its usual number of
  wet half-days (a broken gauge lists 0.0 every hour); a year of 2011 to 2020 is judged by the middle one of those ten. What falls out is told.
- **Rain and day ahead:** 12 to 24 UTC belongs to the day of the high on whose evening it ends, 0 to 12 UTC to the day of the low on whose morning it ends. Day 1
  has only the first, days 2 to 10 have both.
- Forecast, usual and "like today" are compared on exactly the same rows. All places and days weigh the same: it's an answer for these 104
  airports, not for the country.
- A day counts for a place only with forecast and measurement. A place with under 200 days in a year is left out for that year. Highs or lows more than
  60 °F from the usual are faults and left out, and counted.

## Open and closed
- **Open: 2021, 2023, 2025.** Chosen there, and nothing else: the last day for the high, for the low and for the rain (three answers), the app's ranges
  with the cuts of the spread, and the places. No new question afterwards.
- **Closed: 2022, 2024.** Not downloaded before RESULT-OPEN.md and the checksums of scripts and tables are pushed and the keeper has seen them. Opened once.
- A forecast counts for the year of the day it's for. No measurement of a closed year is downloaded with an open one, and forecasts made in late
  December for January are thrown away as they come in.
- 2026 isn't used, as long as the keeper of the days doesn't say otherwise.

## What is counted, for each day ahead
1. Mean miss of the high and the low (°F), and how often within 3 and 5 °F, for the forecast, the usual and "like today".
2. **Gain** = 1 − miss of the forecast ÷ miss of the usual. For rain: the same with Brier's score.
3. Of the times it says 0–5, 5–15, 15–25 … 85–95, 95–100%: how often it rained.
4. All by season (December to February, and so on) and by region.
Ranges: 95%, by drawing blocks of 10 days, by the day the forecast is for (all places together), 1,000 times; seed 20261225.

## What the answer goes by
- **"Clearly better than the usual"**: a gain of 20% or more for temperatures, 10% or more for rain, with the whole range above half of that.
- **"Still better"**: the whole range above 0.
- **The answer** is the last day until which every day is clearly better. It holds if the closed years give the same day or the one beside it.
- **A town where it's shorter or longer:** each place's own last day for the high, on the open years, by its gain alone (20%); day 11 is the end, so "11 or more". The three shortest and three longest are named in
  RESULT-OPEN.md. One is told only if on the closed years it's at least 2 days from the middle place, on the same side.
- **The app:** a single number is honest as long as it's within 5 °F two times in three. From the first day on which it isn't (by season), a range is
  proposed: from the 10th to the 90th of 100 misses of the open years, by day ahead and season. It holds if on the closed
  years 75 to 85 of 100 fall into it on each day ahead, over the whole year, high and low by themselves; one day each may miss. Seasons are only shown.
- **The Blend's own spread** tells sure days from unsure ones if on the closed years the miss in its highest third is at least 1.25 times that in its
  lowest, with the whole range above 1. The thirds are cut on the open years, by day ahead, season and region.
- "It isn't so" is a full result. Nothing is moved after the closed years are open.

## Before the count: are the days right?
On the open years what came is moved by one day either way (rain: by 12 hours, and by one). For the high at every place, and for the low and the rain over all places, the right
position must have the smallest miss on the first day ahead. If not, the mistake is found first, and told.

## Changed before counting
December 25, 2026, after the keeper of the days had read the first version (2f918a054): the usual for rain from ten years of its own, the rules for
broken gauges, what may be chosen, where the ranges have to hold, a bar for the spread, and the test of the days.

December 25, 2026, before the first count: Kalispell and Yuma under their present codes (GPI, NYL); the old ones have an empty archive.

## Known weak spots
- Rain gauges catch snow badly: rain chances in winter in the mountains will look too high.
- The bulletin's low is the night's, the airport's is the calendar day's: a cold evening makes it lower. That counts against the forecast, not
  against the other two. Checked with hourly temperatures at 8 places
  of the open years. If day 2 gets better by more than half a degree with the night's low, no answer for the low is told without that number.
- The Blend got new versions in these years; every year is shown by itself.
- An airport isn't a town, and the Blend isn't every app's forecast.
- 240 rain periods a year share the same weather over many places: that's why whole blocks of days are drawn.

## How the closed years are judged (written before they were opened)
`verdict.py` holds the tables of 2022 and 2024 together against the rules above and prints yes or no; each year is shown by itself and decides nothing.
- High: day 8 to 10. Low: day 9 to 11, but `count.py` stops at day 10 for all places together, so an 11 can't come out. Rain: day 7 to 9.
- San Diego, San Francisco, Los Angeles, Brownsville, New Orleans and Abilene against the middle place.
- The ranges: a day ahead with fewer than 75 of 100 inside missed because the range was too narrow, one with more than 85 because it was too wide. Both count as a miss. If the
  range fails only by being too wide, it's told like that: it didn't hold, but it promised too little, not too much. The high of day 1 stands at 85.2 on the open years already.
- "Clearly better" is a bar of our own (20 and 10%); it's named wherever the days are told. The answer for rain is for a chance in 12 hours, not for a whole day.
