# What falls right now: the forecast's hour, the nearest airport, or the radar over the house?

December 25, 2026. The rules were written before the counts (RULE.md, RADAR-RULE.md). Truth is always the place's own airport report nearest
to the full hour, at most 15 minutes from it. In brackets the range by days (95 of 100 draws). Nothing in the app was changed.

## The nearest airport

40 pairs of airports, January, April, July and October 2026 (one month's forecast is missing at each of three places), 110,905 hours. So many of 100, January and
July / April and October:

| Distance | Airport wet, forecast dry: it fell at the place | Airport dry, forecast wet: it was dry at the place |
|---|---|---|
| under 10 km | 54 (47–60) / 56 (50–61) | 69 (62–77) / 77 (69–85) |
| 10 to 20 km | 36 (29–44) / 41 (33–47) | 56 (47–68) / 56 (45–67) |
| 20 to 30 km | 57 (49–64) / 47 (42–54) | 62 (53–71) / 54 (44–65) |
| 30 to 40 km | 44 (38–51) / 37 (31–42) | 34 (23–49) / 35 (27–45) |

Where both say wet, something fell on 64 to 91 of 100; where both say dry, on 1 to 3.

By the rule: a wet airport under 10 km away would be named beside a dry forecast, none farther off; a dry one up to 30 km away would turn
"rains now" into "may". **Not built:** beside a dry forecast the airport is right about as often as a coin, and it costs a request at every
look at Daily.

## The radar over the house

NOAA's mosaic, the one the app's map is drawn from: the strongest echo within 2 km, on the newest picture at least 5 minutes before the hour.
80 moments on 20 days drawn by lot, 3,097 cases, something fell in 159 of them.

| Radar | Forecast | Something fell, of 100 | Cases | Days |
|---|---|---|---|---|
| 20 dBZ and more | wet | 80 (70–90) | 56 | 18 |
| 20 dBZ and more | dry | 54 (41–69) | 70 | 18 |
| 5 to 20 dBZ | wet | 68 (50–81) | 31 | 14 |
| 5 to 20 dBZ | dry | 26 (15–36) | 124 | 20 |
| nothing | wet | 11 (0–24) | 18 | 10 |
| nothing | dry | 1 (0–1) | 2,798 | 20 |

| Says that it falls | Right, of 100 | Of what fell it had | Rain alone | Snow alone (16 cases, 3 days) |
|---|---|---|---|---|
| Forecast's hour | 65 (55–73) | 43 (36–48) | 44 | 31 |
| Radar from 20 dBZ | 66 (53–74) | 52 (39–67) | 57 | 12 |
| Radar from 5 dBZ | 48 (40–57) | 86 (79–93) | 87 | 75 |

By the rule:
- Radar wet, forecast dry: 54 of 100, so at most "may". No better than an airport under 10 km away.
- Radar nothing, forecast wet: it was dry in 16 of 18 cases. That would be enough to stop saying "rains now", but 18 cases are fewer than the
  30 the rule asks for. It got a larger count, below.
- The radar can't simply take the forecast's place. From 20 dBZ it is as often right and finds somewhat more, a difference the ranges don't
  settle. The two together say most: both wet 80, both nothing 1.

## The larger count: no echo over the house, rain in the forecast

Rule: NO-ECHO-RULE.md. 300 new moments on 88 days, drawn by the forecast alone; 753 cases with something falling in the forecast (15 more had
no report). In 97 of them it had rain or drizzle and the radar nothing within 2 km. So many of 100 were dry:

| No echo within 2 km, up to 200 km from a radar | Dry, of 100 | Cases | Days |
|---|---|---|---|
| **drizzle and rain** | **84.5 (76–92)** | 97 | 47 |
| drizzle | 83 (73–93) | 64 | 33 |
| rain | 88 (76–97) | 33 | 25 |
| January and April | 78 (64–92) | 41 | 21 |
| July and October | 89 (83–98) | 56 | 26 |

**The rule asked for 85 and got 84.5 (82 of 97): missed, by one case.** Its other conditions hold. So by the rule the words stay as they are.

For comparison, all kinds together: with 20 dBZ and more it was dry in 14 of 100 (363 cases), with 5 to 20 dBZ in 22 (280 cases).

Shown without deciding:
- By month: January 62 (43–86, 16 cases), April 88 (25), July 92 (25), October 87 (31). January alone is weak.
- No echo within 10 km either: 91 (80–100, 45 cases). An echo within 10 km, but none over the house: 79 (65–91, 52).
- Up to 100 km from the radar 85 (86 cases), 100 to 200 km 82 (11 cases). No place lies farther off.
- The forecast's amount hardly matters: under 1 mm 84 (56 cases), from 1 mm on 85 (41).
- Snow in the forecast: dry in only 45 of 100 (11 cases). There no echo says nothing, as expected.
- In all 15 cases in which something did fall, the airport had light rain (-RA), never more.

## What this doesn't tell

- An hour of the forecast stands for the page's 15 minutes, which may do better.
- The place is always an airport. "At the full hour" can be 15 minutes off, and a shower is over by then.
- Airport machines miss some drizzle and light snow: part of "nothing fell" did fall.
- Snow is hardly in the radar count, and the temperature isn't in it: Radar's own sentence goes by both (lib/radar/reading-words.ts).
- 14 of the 18 cases without an echo had only drizzle in the forecast.

## To repeat

`get.py om`, `get.py iem` (needs IEM's list of stations as `../wind/net.json`; one question every 30 s), `an.py`; `radar.py` (NOAA's archive
on S3, 80 pictures; what it read is in `radar.json`), `radar_an.py`; `noecho.py` (300 pictures, `noecho.json`), `noecho_an.py`.

## Left for another day

A narrower rule looked better here, but only this count says so: no echo within 10 km either, and not in winter. Without an echo within 10 km it
was dry in 91 of 100 (80–100, 45 cases, all months together); April, July and October had 87 to 92 with none within 2 km. It needs its own count,
on days that are in none of these.
