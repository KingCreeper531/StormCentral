# Snow tomorrow and the day after

How much snow the forecasts say, against what was measured. 343 issue days: November 16 to April 17 of 2024/25 and 2025/26, and November 16 to December 22, 2026. Forecasts are those out at about 14 UTC (National Blend 13 UTC, HRRR 12 UTC, GFS 06 UTC), from NOAA's archives on AWS.

**Measured, two ways**
- A: the daily climate reports of 308 places, midnight to midnight, against 06 to 06 UTC. Out the next morning. More than half of the 600 or so places that send reports never measure snow.
- B: 18,646 cooperative and volunteer observers (GHCN-Daily) who read at 5 to 9 AM, against 12 to 12 UTC. Two days late at best: on December 24 the newest day was the 20th, with little more than half of its usual number. Reports with a quality flag are left out.

**Forecasts**
- best match: HRRR for two days, then GFS, water times 0.7 cm per mm, as Open-Meteo makes it (checked against its live answers: the Blend's snow is NOAA's exactly, HRRR's differs by up to about a tenth);
- Blend: the National Blend's own 24-hour snowfall, its percentiles and its chances;
- mix: 70% Blend, 30% best match.

**Discipline.** The plan was written down before any score was seen. Ten-day pieces of the winters take turns: 173 days to choose on, 170 to judge, opened once, after the mix and the range were fixed. 90% ranges come from resampling five-day pieces, as neighbouring days share storms.

**On the days to judge, set A, places that measured an inch or more: average miss in inches**

| | best match | Blend | mix | gain of the mix on the best match | on the Blend |
|---|---|---|---|---|---|
| tomorrow (1,863) | 1.54 | 1.35 | 1.32 | 0.22 (0.11 to 0.34) | 0.031 (0.013 to 0.048) |
| the day after (1,711) | 1.87 | 1.54 | 1.50 | 0.37 (0.20 to 0.59) | 0.042 (-0.006 to 0.093) |

Set B, tomorrow: 1.83, 1.64, 1.58; the day after: 2.14, 1.87, 1.78.

**A range from the amount alone** (`range.json`: for each day ahead the 10% and the 90% line, slope and inches, on amounts of half an inch and more). Meant to hold 80%; on the days to judge it held 75 to 96% in set A and 66 to 97% in set B, least for 1 to 3 inches.

`choose_*.txt` and `prove_*.txt` have everything by size and region, `code/` the scripts as they were run, beside a `data/` folder and the shared ones in `../thermometer` and `../bitter-cold`.

**Not tested:** other times of issue, more than two days ahead, sleet and ice, and what the app's own code would show.
