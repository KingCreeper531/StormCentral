# Our own forecast for Europe: does it beat what the app shows today?

Measured on 24 December 2026. **Yes, for highs, lows, hourly temperature, wind, sky and the chance of rain.** The gain is largest from day 3 on. For tomorrow's high in spring and summer it is small.

The version that runs in the browser without a server, and does about as well, is in `APP-VERSION.md`.

## What the app shows today

Open-Meteo's "best match" is a switch, not a mix. A place gets one model at a time: Germany, the Alps and most of France ICON-D2, ICON-EU, ICON global, then ECMWF; the south and east ICON-EU, ICON global, ECMWF; the UK and Ireland the Met Office, then ECMWF; the Nordic countries MET Norway for 2.5 days, then ECMWF; the Netherlands KNMI, then ECMWF; Poland to Serbia and Iceland DMI, then ECMWF; the French coasts and northern Spain AROME, ARPEGE, then ECMWF.

It was rebuilt for past days from the stored 00 UTC runs, with the same grid cells as the live service. The live service also takes in later runs during the day. That advantage is not in these numbers; a server of our own would take in later runs too.

## The proof: 26 November to 23 December 2026

About 215 airports. The recipe and the pass mark were committed before these days were opened (`RECIPE-LOCKED.md`). "Elsewhere" is the number for a home or village: the place's own measurements are not used. No UK Met Office data in the mix.

Average error of best match, and how much smaller the mix's error is (95 % range by days):

| Day | High, best match | Elsewhere | At an airport | Low, best match | Elsewhere | At an airport |
|---|---|---|---|---|---|---|
| today | 0.93 °C | 10 % (7–13) | 15 % (13–17) | 1.26 °C | 13 % (11–15) | 22 % (19–25) |
| 1 | 1.07 | 12 % (8–15) | 16 % (13–19) | 1.52 | 15 % (12–17) | 22 % (20–25) |
| 2 | 1.18 | 13 % (11–15) | 16 % (14–18) | 1.66 | 14 % (10–16) | 21 % (19–24) |
| 3 | 1.36 | 17 % (14–19) | 20 % (18–22) | 1.83 | 16 % (13–19) | 23 % (21–26) |
| 4 | 1.52 | 19 % (14–22) | 21 % (17–24) | 2.00 | 17 % (13–20) | 22 % (19–25) |
| 5 | 1.74 | 19 % (13–24) | 21 % (15–25) | 2.22 | 16 % (11–21) | 22 % (18–26) |
| 6 | 2.09 | 20 % (15–25) | 21 % (16–26) | 2.56 | 19 % (14–24) | 23 % (19–28) |
| 7 | 2.43 | 17 % (9–24) | 17 % (9–24) | 2.87 | 16 % (13–20) | 20 % (18–23) |

Also in the proof, elsewhere: hourly temperature 10–20 %, hourly wind 13–15 %, sky 11–15 % better. Daily strongest mean wind 23–36 %; much of that is a correction to how airports measure, so it should not be promised for homes. Chance of a wet day (airport reports) 15–31 % better, against a chance derived from best match's rain amount. The app's real rain chance is not stored by run and was not compared. Chance of snow in the report 8–18 %.

Hard days: frost nights score 0.82 against 0.74 for tomorrow (hits divided by hits, misses and false alarms); -10 °C or colder 0.51 against 0.38; gusts from 17 m/s 0.49 against 0.43. Gusts from 24.5 m/s: 9 to 15 cases, no conclusion.

**Not better, or not shown:** highs above 500 m, 3 % (-2 to 7). Days of 20 °C or more in this cold month were caught a little less often.

## The other seasons: 20 February to 6 October 2026

**Corrected on 25 December 2026:** for days 3 and 5 these figures are up to about 5 points too high, as the stand-in for best match lay on sea squares at some coasts. The corrected ones, and a first look at the live service's own past forecasts, are in `APP-VERSION.md`.

Best match could not be rebuilt for these months. ICON-EU stands in where best match is ICON-EU (all of the first 5 days in the south and east, days 2 to 4 in the middle), ECMWF where it is ECMWF. Four models in the mix: ECMWF 0.25°, its AI model, ICON-EU, GFS. Every other day, 114 runs, same locked recipe. Elsewhere:

| | High, day 1 | day 3 | day 5 | Low, day 1 | day 3 | day 5 |
|---|---|---|---|---|---|---|
| late winter, March | 4 % (0–7) | 17 % (13–20) | 13 % (9–17) | 13 % (8–17) | 12 % (9–15) | 8 % (4–13) |
| April, May | 5 % (2–7) | 20 % (17–22) | 23 % (18–30) | 14 % (11–17) | 13 % (10–15) | 12 % (8–15) |
| June to August | 3 % (-1–5) | 15 % (13–16) | 16 % (13–20) | 12 % (9–15) | 16 % (14–18) | 22 % (19–25) |
| September to 6 October | 11 % (6–15) | 19 % (13–23) | 16 % (10–22) | 10 % (6–14) | 18 % (15–20) | 20 % (11–24) |

Without the correction from airports nearby, the gain for tomorrow is about zero in these months. So the correction is needed, not only the mix.

Heat: on days of 30 °C or more the error is smaller (day 3: 1.25 against 1.39 °C). From 38 °C both are about 1 °C too low, and the mix finds them no more reliably (0.49 against 0.52 for tomorrow, 0.49 against 0.45 on day 3).

Chance of rain for tomorrow: not shown to be better in these months (3–6 %, ranges include zero). From day 2: 13–26 % better.

## How many models are needed

On the choice days, elsewhere, gain in the high for day 1 / 3 / 5: ECMWF and its AI model 6 / 14 / 18 %; with ICON-EU 13 / 17 / 18 %; with GFS and ICON global too 13 / 17 / 20 %. Three models are nearly enough. This was with ECMWF's 9 km version; the 0.25° version was used in the seasons above.

## What a run costs, measured on 2 cores

| Step | Download | Time | Peak memory | Disk |
|---|---|---|---|---|
| ECMWF 0.25°, 7 fields, 57 steps | 196 MB | 13 s | 0.2 GB for both ECMWF models | 56 MB for both |
| ECMWF's AI model, 6 fields, 33 steps | 78 MB | 7 s | | |
| ICON-EU, 7 fields, 93 steps (Open-Meteo's copy) | 245 MB | 13 s | 0.7 GB | 210 MB |
| Mixing, 7 hourly fields to day 8 at 0.125° | – | 16 s | 0.75 GB | 139 MB answer files |
| **All three models** | **about 520 MB** | **about 50 s** | **0.75 GB** | **about 0.4 GB, plus one older answer** |

- That fits in 2 cores, 2.5 GB of free memory and 20 GB of disk, if it runs beside the app at low priority and not at the same time as a US run. It was measured on a different machine with a fast line, not on the server.
- Not in it: corrections from the airports, daily values, and the answers to people. They are small next to the rest but were not measured.
- ICON-EU straight from Germany's server was very slow from here (36 of about 650 files in 75 seconds). It has to be tried from the real server. Through Open-Meteo's bucket it is quick, but then a new run depends on them.
- A new forecast for the day could be out at about 07:45 UTC, when ECMWF's 00 UTC run is complete.
- A bigger server would bring the twelve models: by the file sizes about 10 GB per run (an estimate). On the choice days that gave 1 to 5 points more than three models, and 7 more for lows today (12 against 5 %).

## Not tested

Foehn on its own; winter storms as single events; heavy rain outside Germany (9 German gauges only; rain amount is weak evidence); snow depth; January; places far from any airport, since every check is at an airport; the live best match with its later runs; the true best match from February to October (planned).
