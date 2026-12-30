# Asking for the HRRR by name, so that a silent change at Open-Meteo can't make "right now" old

On paper, December 30, 2026. Nothing of it is in the app.

**Why.** The page's temperature in the 48 states is NOAA's National Blend mixed with Open-Meteo's best match, which is made from NOAA's HRRR for the first two days. Open-Meteo's documentation already names the RRFS there. When that comes true, nobody will tell us.
Open-Meteo has the HRRR every hour, about an hour and a half after its run began (22 UTC at 23:28). It has the RRFS every six hours, six to nine hours late (the 18 UTC run of December 28 at 03:04, that of December 29 at 23:58). So in use the RRFS is 6 to 15 hours old, the HRRR 1½ to 2½.

**What the older run costs, right now** (the page's mix, November 5 to December 20, 100 hours, `../us-heat-rrfs`, `../canada-heat`; the RRFS taken 10 to 15 hours old, so rather on the old side):

| °C off | with the HRRR | with the RRFS as Open-Meteo has it |
|---|---|---|
| US, rain or snow, or up to six hours after | 0.97 | 1.10 |
| US, dry | 1.28 | 1.46 |
| Canada, rain or snow, or up to six hours after | 0.71 | 0.91 |
| Canada, dry | 1.24 | 1.42 |

About 0.13 to 0.2 °C, a quarter to a third of a degree Fahrenheit. Worth having, not an emergency. No ranges were worked out for these differences. Wind, rain, snow and clouds weren't compared at all, nor any other season.

## What best match is, by quantity and hour (one request on December 30, 2026, 00:20 UTC)

Denver, Minneapolis and Toronto, all three alike:

| | |
|---|---|
| The next 40 hours | The HRRR in everything it has: temperature, humidity, dew point, feels-like, rain, snow, weather code, pressure, clouds, visibility, wind at 10 and 80 m, gusts, CAPE. Identical to the last digit. |
| The last 3 hours the HRRR reaches | From one to the other in equal steps (three quarters, half, a quarter) for temperature, humidity, pressure, wind, gusts, visibility. Rain, snow, the weather code and CAPE change over at once. |
| After that | The GFS, everything, to day 10. |
| Chance of rain | The same numbers by either name, for all ten days: it comes from NOAA's ensemble. |
| UV, wind at 120 m | The GFS from the first hour. |
| Wind at 180 m | From a model asked for by none of these names, for seven days. By name there is none. |
| Rain by the quarter hour, the next 3 hours | The HRRR. |

The HRRR reaches 48 hours from its runs at 0, 6, 12 and 18 UTC, so 40 to 48 hours ahead. Only the day at hand and the next one have a high and a low by its name.

**Anchorage, Honolulu, San Juan:** the HRRR has nothing there, and best match isn't the GFS either, but another model in most quantities. Asked by name they would change. **So by name only in the 48 states and southern Canada; everywhere else best match stays.**

## Three ways

| | Requests | Open-Meteo's calls for one page (`more than 10 variables or 2 weeks` count more; an estimate) | Data, compressed | |
|---|---|---|---|---|
| Today: best match | 1, and the Blend's | about 5 | 6.3 KB | |
| **1. HRRR and GFS by name instead of best match** | the same | about 10, if two models count twice | 7.4 KB | No wind at 180 m. The app has to join hours, days and quarters itself. |
| **2. Best match as today, and the HRRR beside it in a small request of its own** (14 quantities, 3 days), laid over the first two days | 1 more | about 1½ more | 1.5 KB more | If it doesn't come, the page is as it is now. |
| **3. Nothing now; 2 is ready and switched on when best match changes** | none | none | none | Needs somebody, or something, that notices. |

**We'd take 3.** As long as best match is the HRRR, asking for it by name buys nothing, and costs everybody calls: phones on one carrier often share an address, and Open-Meteo counts by address.

What 2 needs when it is built:
- The HRRR's hours over best match's, with the same three steps at its end; the days' highs, lows and strongest wind made again from the joined hours, before our own mix goes over them.
- Only where the HRRR has numbers: 48 states and southern Canada. Never waiting for it: if it isn't there with the forecast, the page goes without it, and says nothing.
- The Android background program, the widget and the daily record go through the same code, or they would say other numbers than the page.
- The switch on the server, so that it needs no new app.
- An end: NOAA will retire the HRRR. Then the newest run gets old, and after six hours it isn't used.

## The watcher (branch `best-match-watch`, ready, not merged)

The daily forecast record asks, once a day and after everything is saved, for the temperature of best match and of the HRRR beside each other at 12 airports for the next 18 hours. The day's file keeps in what share of the hours both are the same. On the day this falls under half, the run fails once, which mails, and not again on the next days. The same when the HRRR's name is gone.
**It is one small request more, 12 calls of the 900 the record may use.** Without a request of its own it would have to ride on one of the record's big ones: these take 561 of the 600 calls a minute that Open-Meteo allows, and 56 or more on top would put a day's record at risk for it.
Tried live on December 30, 2026: the same in all 216 hours. Another model has the same tenth by chance in about 1 of 10.
It notices within a day. It doesn't notice an HRRR that only comes late.
