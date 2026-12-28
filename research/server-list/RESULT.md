# Could our server answer a place's warnings from the list of everything in effect?

Measured December 28, 2026, 12:20 to 13:25 UTC, with 813 alerts in effect: floods, wind, snow and coasts, no tornado or severe thunderstorm warning. Nothing is built.

**Short answer:** yes for a place whose zones our server knows, with one rule about points on a warning's line. For a place it has never seen it only works for warnings with an outline, unless we get the zones without asking the weather service.

## 1. How old would it be?
- The weather service keeps both answers for 5 seconds (`max-age=5`) and gives both the same "last changed" time.
- Asked side by side every 5 seconds, they had the same version all but once. That once the list was one change (10 seconds) behind. Only a few changes came in that time, so this says little about a busy storm day.
- Asked every 5 seconds, the list would be up to about 10 seconds old. The browser's own question gets one up to 5 seconds old, our server's list for a place today is up to 60.
- So against the weather service's direct answer it can be about 5 seconds older. That one has to stay the last word, as today.

## 2. The same warnings?
- 508 places: towns, county borders, coasts, Great Lakes, islands, Alaska. The service refused 15 of them (outside its area), and gave no zones for those either. For the other 493 the list gave the same alerts, 370 in all: no miss, nothing extra.
- 656 points 60, 200 or 600 m from the lines of all 82 outlined alerts: 3 differences in the 647 that could be compared, 2 of them misses. All three points lie exactly on a line (0.00 m), where "inside" is a matter of rounding.
- With the rule "up to 5 m from the line counts as inside", on 656 new points: no miss, 1 extra in 649. `geometryContains` has no such rule, and the stand-in of today (`placeList`) uses it.
- Not tested: tornado and severe thunderstorm outlines (none in effect), and a list and an answer from different moments.

## 3. What does it cost?
- 300 KB a question over the line (2.6 MB unpacked). The service doesn't answer "not changed" (an `etag` is sent, but 304 never came). Every 5 seconds: 5.2 GB a day. Every 25 seconds: 1 GB.
- Reading it with our code: 17 ms. One place: 0.02 ms. Kept: 2 MB. On this machine, not on the server.
- The push watcher asks every 5 seconds for the last 15 minutes' messages already, and for the whole list every 10 minutes. The two could share one list; how changes and cancellations would be joined isn't looked into.

## 4. What would people gain?
| | median | slowest 5 % |
|---|---|---|
| Weather service, asked directly, quiet hour (45 places under a warning) | 0.25 s | 0.41 to 0.72 s |
| Our server, from memory, same moment | 0.09 s | 0.13 to 0.14 s |
| Our server today, a new place | 0.34 s | 0.72 to 0.82 s |

In the slow quarter of an hour before (12:18 to 12:25, 180 random places) the direct answer took 1.4 s in the median and over 4 s for the slowest 5 %. The gain is in such times: about 1 s, and 4 s or more for the slowest.

## The catch: zones
Alerts for whole counties name zones, and a place's zones come from the weather service too (`/points`), once per place and day. Somebody who opens the app for the first time would wait for that question instead. Outlined warnings (tornado, severe thunderstorm, flash flood) need no zones and could be shown at once.

## Scripts
`places.cjs` makes the places, `run.py` asks, `cmp.py` compares, `edge.py` and `why.py` are about the lines, `fresh.py` about the age, `gain.py` about the seconds.

## On a day with tornado or severe thunderstorm warnings
`python3 research/server-list/storm_day.py` compares our server's list with the weather service's answers for up to 400 places inside, on and beside the outlines, in about a minute (`--any`: a trial on a calm day, 20 seconds). It needs Python alone, not this repository's packages. Tried on December 28 with 84 flood outlines only: nothing differed but places exactly on a line.
