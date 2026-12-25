# The version that runs in the browser

One more request to Open-Meteo per place and hour, no server. `src/lib/eu-mix.ts`, off for everybody.

## What it does

- Mixes the temperatures of ICON, ECMWF's AI model and ECMWF's IFS with best match, hour by hour, and corrects each day's high and low by a fixed amount for the days ahead (highs 0.4 to 0.8 °C up, lows 0.7 to 1.0 °C down). No airport's own errors are used.
- Everything else stays best match's. Rain was measured and left alone: of 101 gauge days with 20 mm or more, on day 3 the mean of the models caught 12 and best match's stand-in 15.
- The same mixing code as in the US, with other numbers.

## What it is worth

Weights fitted and checked on 10 February to 25 November 2026, each week predicted from the other weeks. Error smaller than best match by (95 % range by days). February to 6 October with ICON-EU or ECMWF standing in for best match, only at places where that holds; autumn against the rebuilt best match itself.

| | High, day 1 | day 3 | day 5 | Low, day 1 | day 3 | day 5 |
|---|---|---|---|---|---|---|
| late winter, March | 6 % (3–10) | 18 % (15–22) | 16 % (7–24) | 12 % (9–16) | 14 % (12–16) | 10 % (3–14) |
| April, May | 6 % (4–8) | 19 % (16–21) | 22 % (17–28) | 12 % (9–15) | 10 % (7–12) | 13 % (10–16) |
| June to August | 4 % (2–5) | 13 % (11–14) | 16 % (13–19) | 8 % (6–10) | 12 % (10–14) | 21 % (17–24) |
| September | 11 % (8–13) | 18 % (13–21) | 15 % (10–19) | 8 % (7–12) | 16 % (13–19) | 21 % (14–27) |
| 7 October to 25 November | 13 % (12–16) | 17 % (16–19) | 20 % (18–24) | 11 % (8–13) | 13 % (11–15) | 18 % (14–20) |

About as good as the version with a server and airport corrections. The app's own code was run on 3,641 of the autumn forecasts and gave the same: highs 13 / 18 / 18 % and lows 11 / 14 / 17 % on days 1 / 3 / 5.

A look back at 26 November to 23 December with the version that still had the UK in it: highs 12 / 17 / 21 %, lows 11 / 14 / 15 %. Those days had been opened before, so this is no second proof. The next real one is the days from 24 December 2026 on.

### Corrected on 25 December 2026: the stand-in was too weak at some coasts

Where ECMWF stood in for best match (days 3 to 7 in the Nordic and Baltic countries, Poland to Serbia, the Netherlands), 39 of 85 places lay on one of its coarse squares that is open sea, or more than 100 m off in height. The stand-in was poor there, Copenhagen's highs on average by 3.5 °C, and the mix looked better than it was. ICON-EU's squares had been checked for that, ECMWF's hadn't. Without those places (runs from 20 February on, every other day):

| | High, day 3 | day 5 | Low, day 3 | day 5 |
|---|---|---|---|---|
| late winter, March | 16 % (11–21), was 18 | 19 % (11–26), was 21 | 13 % (10–16) | 6 % (-1–14), was 9 |
| April, May | 15 % (12–18), was 19 | 19 % (14–28), was 23 | 10 % (7–13) | 13 % (10–17) |
| June to August | 12 % (9–13), was 13 | 16 % (12–19) | 12 % (10–14) | 22 % (18–26) |
| September | 17 % (12–20), was 18 | 17 % (11–21), was 14 | 15 % (11–18), was 16 | 20 % (10–27) |

Only at places where ICON-EU stood in, highs on day 3 are 11 % better (9 to 13). Tomorrow isn't touched, nor are autumn and the closed December days: there best match was rebuilt with the live service's own squares. `RESULTS.md` has the same fault in its table of the seasons, for days 3 and 5.

### Against the live service's own past forecasts: a first look, and it is harder

`previous-runs-api` gave the true past best match for only 8 of the 60 airports asked for (Catania, Bari, Toulouse, Lyon, Angers, Brussels, Copenhagen, Aalborg; February to October), then refused. Too few to conclude from, but it points one way. Its forecasts for the afternoon come from runs half a day newer than those the mix had.

Seven of them (without Copenhagen, where the stand-in was wrong), the same cases on each line, the mix with the live forecast as its best-match part:

| | Error, live | Error, stand-in | Mix better than the stand-in by | Mix better than live by | Cases |
|---|---|---|---|---|---|
| High, day 2 | 0.99 °C | 1.13 °C | 8 % (1–13) | 0 % (-9–8) | 341 |
| day 3 | 1.13 | 1.24 | 15 % (9–21) | 8 % (3–14) | 574 |
| day 4 | 1.46 | 1.71 | 22 % (17–27) | 10 % (2–18) | 568 |
| day 5 | 1.54 | 1.82 | 21 % (12–30) | 7 % (-6–17) | 230 |
| Low, day 2 | 1.60 | 1.63 | 1 % (-3–6) | -1 % (-6–4) | 341 |
| day 3 | 1.47 | 1.46 | 2 % (-3–8) | 2 % (-3–8) | 574 |
| day 4 | 1.65 | 1.61 | 3 % (-3–10) | 5 % (-2–12) | 568 |
| day 5 | 1.63 | 1.59 | 3 % (-8–13) | 5 % (-5–16) | 230 |

So for highs, half or more of the gain over the stand-in may be gone against what people see, unless the mix gets runs as fresh, as it would in the app. The second count of the next test (`NEXT-TEST.md`) decides that. Its rules stay as they are.

## Weak spots

- **High up.** From 1,000 m, highs for today to day 2 were 2 to 7 % better, for today and tomorrow within chance. They fade back to best match's between 750 and 1,250 m. Between 500 and 1,000 m there is no fade, because on these days the mix was better there (above 500 m 10 %, 8 to 13, for tomorrow). In the closed December days it was not shown to be (1 %, -8 to 6).
- **Warm days.** On the choosing days they were caught as often as by best match or more often: 30 °C or more, tomorrow 0.83 against 0.82, day 3 0.80 against 0.76. So there is no fade.
- **Heat.** Without a rule, the mix's error for tomorrow was a little larger from 38 °C on (1.41 against 1.34 °C). So a high of 38 °C or more in best match is never shown lower, and the rule comes in gradually from 36 °C. June to 6 October, days of 40 °C or more: error for tomorrow 1.40 against 1.56 °C, day 3 1.70 against 2.00 °C; 27 of 49 were called for tomorrow against 24, with 7 false alarms against 4. The rule was chosen on these same days. About half of the days of 40 °C are still missed.
- **The live answer has not been tried.** Open-Meteo's daily limit was used up on the day this was written. The app already asks for the three models by these names as sources of their own; all three in one request was not tried.
- Only runs from 00 UTC were tested in these figures. Today's high or low is left to best match once it is at hand.
- All places are airports.

## Where

Portugal, Spain, France, Belgium, the Netherlands, Luxembourg, Germany, Switzerland, Austria, Italy, Malta, Denmark, Norway, Sweden, Finland, Iceland, Estonia, Latvia, Lithuania, Poland, Czechia, Slovakia, Hungary, Slovenia, Croatia, Bosnia, Serbia, Montenegro, Kosovo, Albania, North Macedonia, Greece, Bulgaria, Romania, Moldova, Cyprus and western Turkey. Luxembourg, Malta, Montenegro, Kosovo and North Macedonia had no airport in the test. The outline (`src/lib/eu-outline.ts`) follows the land border in the east to about two kilometres and the middle of the Channel.

Not: the UK, Ireland and the Channel Islands (best match is Met Office data there, CC BY-SA), the Faroes, Ukraine, Belarus, Russia with Kaliningrad, Moldova east of the Dniester, eastern Turkey, the Canaries, Madeira and the Azores.

## What it costs the reader's allowance

Open-Meteo allows 600 calls a minute, 5,000 an hour and 10,000 a day for each connection (terms page, read 24 December 2026). Its pricing page counts one call for every 10 variables and every two weeks. How several models count is not written there, so the extra request is taken as three calls here; it may be one.

| | Calls each |
|---|---|
| Forecast (51 variables, all counted) | 5.1 |
| Air quality | about 2 |
| Rain of the past 31 days | 2.4 |
| The extra request | 3 at most |

| A day | Without | With | Of 10,000 |
|---|---|---|---|
| The app opened 20 times, five saved places looked at each time (100 looks, in ten sittings) | about 950 | about 1,100 | 11 % |
| The same, every look in an hour of its own | about 950 | about 1,250 | 12 % |
| Five places with alerts of their own, checked by the phone every 15 minutes all day | about 2,450 | about 2,810 | 28 % |

Worked out from the requests in the code, not measured. The extra request is the first to go (`src/lib/eu-models.ts`): once an hour for a place at most, 200 a day at most from one device, and none for an hour (after the daily limit: until midnight UTC) once Open-Meteo has refused it or the forecast itself. The last answer stands in for up to 12 hours, so the page doesn't change for that. After that best match is shown as it is, and highs and lows can move by some tenths of a degree or more, as at any refresh.

A connection shared by many people (a mobile network, a school) shares the allowance too, with or without the mix.

## Server or browser

| | Browser | Own server |
|---|---|---|
| Memory, measured again | – | **264 MB at the peak**, 53 s on 2 cores at the lowest priority, 490 MB down, one file of 131 MB (`code/run_eu.py`: one command, field by field, only the running sum kept) |
| Needs | one more request per place and hour (3 models, 1 variable) from each person's own free allowance; may count as up to 3 calls | about 490 MB per run with 3 models, two processor cores for a minute, 0.2 GB of disk |
| Runs a day | – | 2 to 4 |
| Depends on Open-Meteo | yes, as the app does today | no, if ICON comes from Germany's own server |
| Gain | table above | about the same |
| Also gives | – | a forecast when Open-Meteo is down |

Loading the four models without Open-Meteo:

| Model | From | License | Size per run (7 fields to day 8) | Tried |
|---|---|---|---|---|
| ECMWF IFS 0.25° | ECMWF's open data (Google, AWS) | CC BY 4.0 | 196 MB | yes, 13 s |
| ECMWF AIFS | the same | CC BY 4.0 | 78 MB | yes, 7 s |
| ICON-EU | `opendata.dwd.de` | CC BY 4.0 | about 650 MB (650 files of 1 MB) | single files only; far too slow from the test machine |
| ICON global | `opendata.dwd.de` | CC BY 4.0 | about 2.2 GB (791 files of 2.3 to 3.3 MB); about 0.4 GB if only the hours after ICON-EU's end are loaded | two single files, 1.5 s each |

## Before it is turned on

1. Try the live request, and look at the page with it.
2. The test in `NEXT-TEST.md`.
3. Read the licence pages at the source (`SOURCES.md`).
4. Set `europe.on`, and add the row to the README's list of data.
