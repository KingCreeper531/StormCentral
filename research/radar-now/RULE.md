# May the radar say "Light rain now" beside a dry forecast? Written before any day was loaded (December 29, 2026)

**Why.** On December 29, 2026, 0:33 UTC, Daily said "Overcast" at Baltimore. The forecast's 15 minutes were dry, NOAA's radar had 0.3 mm an hour over the city,
and it rained. On December 25 a small count (branch airport-twice, research/now-word) found: radar from 20 dBZ within 2 km, forecast dry: it fell
in 54 of 100 (41-69, 70 cases). That isn't enough for "now". This count asks whether a stricter reading of the radar is, and it's large.

## The two questions
- **A.** Forecast dry, radar has something over the place: how often does it fall there at that minute?
- **B.** Forecast wet, radar has nothing there: how often is it dry?

## The days and moments
- 96 days: 4 from each month from November 2023 to October 2025, by lot (days.py, seed 29). None after October 2025, so none of the days the
  earlier counts for "now" used (November 2025 to October 2026), and none since December 24, 2026.
- 2 of each month's 4, by the same lot, are **closed**: their files are loaded only once the choice below is written down and pushed. They are
  counted once.
- Four moments a day, one in each six hours (UTC), at a 5-minute mark by lot. Not chosen by weather.
- Files missing at the source: the moment falls out and is listed. Nothing is drawn instead.

## The places and the truth
- All stations of the lower 48 that Iowa State lists with one-minute data and whose reports say AO2 without PWINO: a sensor that tells rain from snow.
- **It falls** at a minute: by the body of the hourly report after it, undone back to that minute with the begin and end times in its remarks.
  That is to the minute. Without a next report within 62 minutes: no case. Reports with rain under a clear sky or without a visibility
  (broken sensor, as in the app) fall out; freezing rain and thunder are exempt from that.
- These sensors often don't feel drizzle and very light snow. So the share for A is rather too low, and for B too high. A sample of moments is
  set beside the hourly amount of the gauge (over 0.00) to show how much.

## The forecast
- NOAA's HRRR, 15-minute amounts, from which Open-Meteo makes the page's 15 minutes for the United States. No call to Open-Meteo. The run is the newest that
  began at least 100 minutes before the moment (what a page can have). Wet: 0.1 mm or more in the 15 minutes of the moment, as in the app.
- That this is what the page had is checked on the pages saved on December 28, 2026 (no radar and no truth is looked at for it).
- **Today's word** = this forecast alone: how often its "now" is wrong. Airports, which also change the word, are left out.

## The radar
- NOAA's mosaic that the app draws (MRMS MergedBaseReflectivityQC, 1 km). The newest picture at least 5 minutes older than the moment, and
  those 10 and 20 minutes before that one (the newest at or before that time, at most 4 minutes older).
- Where the mosaic marks no cover: no case.
- Beam height: the middle of the lowest beam (0.5 degrees, usual refraction) of the lowest-lying nearest radar above the station's ground. NOAA's own
  quality index (RadarQualityIndex: blocked beams, height against the melting layer) is noted beside it.

## What may be chosen, on the open days only
Question A, rain (2 m temperature of the forecast over 2 °C) and cold (2 °C and under) each for itself, every combination of:
- strength: 20, 25, 30, 35 or 40 dBZ;
- where: the strongest within 2 km; half of what's within 2 km; half of what's within 5 km;
- how long: the newest picture; the last two; all three;
- beam height at most 1, 1.5, 2, 3 km, or any; NOAA's index at least 0.5 or 0.8, or any;
- how dry the air is near the ground (temperature less dew point, by the forecast): at most 3, 6, 10 °C, or any (rain and snow that dries up on the way);
- a second witness: none; the forecast has 0.1 mm or more in some 15 minutes within the hour before or after; an airport up to 40 km away whose
  last report (at most an hour old) has something falling; either of them.

**The choice:** right in 88 of 100 or more on the open days (3 more than needed, since the best of many looks better than it is), 300 cases or more on 20 days or more. Of those
the one that finds the most of what the forecast misses. When a simpler one (fewer conditions) finds at least 95 of 100 as much, the simpler one.

Question B, rain and cold apart: nothing (under 5 dBZ) within 2, 5 or 10 km; newest picture or the last two; beam height as above. Dry in 88 of 100 or more, 200 cases, 20
days; the one with the most cases.

## When it holds, on the closed days, counted once
**"Light rain now"** (or snow, by the kind the page has already) if
1. it fell in **85 of 100 or more**, the lower end of the range by days is 80 or more, with 200 cases or more on 20 days or more; and
2. in the cold months (November to March) and the warm ones, and east and west of 104° W, each 80 or more; a part with fewer than 50 cases says nothing and is named; and
3. it adds **no more false "now" than today's word has**: wrong ones per 1,000 looks not more than the forecast's wrong ones.

**"Radar shows light rain over you"** (it tells what the radar has, not that it rains) if the first doesn't hold, or for the cases it doesn't
reach: from the lowest strength within 2 km on the newest picture where it fell in 50 of 100 or more with the lower end at 45 or more, on the open and on the
closed days (as for an airport's report). Under that: nothing.

**B, "Rain possible now"** in place of "Rain now": dry in 85 of 100 or more on the closed days, lower end 75 or more, in the cold and the warm months each 75 or more.
Freezing rain and thunder in the forecast are never talked away.

Ranges: 1,000 draws of whole days, 95 of 100. Nothing is changed after the closed days are opened; what doesn't hold is reported as not holding.

## Shown beside it, deciding nothing
By strength and beam height; snow and rain by what the station reported; within 10 minutes before or after instead of the very minute; with the picture's own
rate from its strength; the same for the airport alone; how many looks of 1,000 would change; the cost in requests.

## Added on December 29, 2026, 02:05 UTC, before any closed day was loaded
Asked for since: count the Radar page's own rule first, as it stands (`readPicture` in reading.ts, `lightRain`, `inHeat` and `FALLS` in reading-words.ts), beside a
dry forecast: "Light rain here now", "... is probably falling here", "maybe light rain, maybe nothing at the ground". Until now it was counted without regard to the forecast.
- Rebuilt in Python on the mosaic's own grid (word.py): echoes of 12 cells that hang together, 2 km, half of it for "broad", 4 cells of 35 dBZ within 3 km for moderate; the
  forecast's temperature; the nearest other station up to 40 km away with a report 5 to 60 minutes old. The storm's, the alert's and the freezing rain's own sentences are left out.
- **It comes first:** if "here now" holds on the closed days by the three conditions above, Daily takes that word where Radar has it, and the choice of my own isn't
  built, so that the two pages can't say two things. "Probably" may be said on Daily as "probably", never as "now", where it fell in 50 of 100 or more, lower end 45, on the open and the closed days.
- Known when this was written, from 17 of the 48 open days: 20 dBZ within 2 km beside a dry forecast fell in 64 to 90 of 100 by strength, over half of 2 km in 88. The closed days: nothing.
- The check of the forecast (pages saved on December 28 against the HRRR): wet or dry alike on 47 of 49.

## The choice, pushed before any closed day was loaded
From the 48 open days (open.txt, open-choice.txt): the Radar page's word as it stands is asked first; the choice of my own for rain is 20 dBZ over half of what's within 5 km on the
newest picture, with the air at most 10 °C drier than the dew point's (choice.json). For cold nothing had enough cases. For B: nothing within 2 km, beam up to 2 km, rain only.
On the closed days `radarword.py closed` and `final.py closed` are run once, as they lie here.
