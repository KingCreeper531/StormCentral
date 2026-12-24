# Weather along a drive: what was measured

From, to, when: where on the way will it be bad when you're there, is a warning in effect there then, and would another hour be better? This is a measurement and a plan from December 24, 2026. Nothing of it is in the app.

**In short.** It can be done on our own server, without another service learning where somebody drives. The roads of the 48 states are one file of 69 MB; a drive of up to 8 hours takes about 20 ms to find and 30 ms to read the weather for. Two things limit it: it needs [our own forecast](../forecast-server/README.md) switched on, and a forecast for one place and one hour misses more than half of the snow and most of the ice. So the screen has to lead with warnings, name stretches instead of points, and never say that a road is fine.

## 1. The roads

**Source.** Overture Maps, transportation, release 2026-12-16 (made from OpenStreetMap, ODbL: "© OpenStreetMap contributors, Overture Maps Foundation"). The files on AWS are 73 GB for the world. Only the blocks that touch the 48 states and the columns needed are read, about 10 GB.

**Built** by six small scripts in some 7 minutes on 4 cores (3.5 of them the download), so a monthly job can do it. The app gets one file.

| Roads taken | junctions | stretches | km of carriageway |
|---|---|---|---|
| motorways, trunk and primary roads | 442,000 | 681,000 | 817,000 |
| and secondary roads with a route number | 557,000 | 863,000 | 1,164,000 |
| **and all secondary roads** | **873,000** | **1,380,000** | **1,379,000** |

All secondary roads are needed: without them Yosemite Valley to Lee Vining took 5 hours instead of 2, because the valley's road has no number. The file is 69 MB (36 packed), with every road's line to about 50 m.

**Time for a route**, 1,500 random pairs of towns, one core: 21 ms in the middle and 65 at the slowest 5 % for drives up to 8 hours; 164 and 451 ms over all pairs, most of them across the country. No pair was without a way. A process with only the roads takes 190 MB after those routes, about 150 of them for the roads.

**Speeds** are the posted ones where known (96 % of motorways, 74 % of trunk, 55 % of primary, 38 % of secondary roads by length). Where not, the middle one of the same kind of road with as many junctions in the same state. On top of the limit: 5 % more time off the motorways and 2 seconds for each junction.

**Against published driving times**, 30 trips (`results/trips.txt`):

| | average miss | middle miss | within 10 % | worst |
|---|---|---|---|---|
| all 30 | 6.8 % | 4.9 % | 20 | 25 % |
| the 15 the two numbers above weren't set on | 5.7 % | 3.7 % | 11 | 18 % |

The way's length was within 5 % for 23 of the 28 trips with published miles. Long motorway trips are nearly exact; misses are on short roads to parks.

What to know about these numbers:
- The published times come from park, city and tourism pages (`results/published-times.json`), but were read in search results: the pages themselves couldn't be opened from the machine this was made on. 9 of the 40 found were partly worded by the search. They should be looked at once by hand.
- Which 30 of the 40 count was decided before any route was worked out (`scripts/pick.mjs`).
- Two things were changed after the first results had been seen, for all trips alike: a trip now begins at the nearest point of a road instead of the nearest junction, and all secondary roads are in. So the check half isn't entirely blind.
- Published times are round, and know no traffic. Neither do ours.

**Is there a better way than our own roads?** No. A routing service would learn every trip, and running a ready-made one (OSRM, Valhalla) is a second program to look after, and as far as is known takes gigabytes for the US (not measured here). Doing it in the browser would mean a 36 MB download.

## 2. The weather on it

| Source in the app | For a drive |
|---|---|
| **Our own forecast** (NBM, forecast-server/) | rain, snow, ice, gusts, visibility, thunder and temperature by the hour, on our disk. **The one to use** |
| Open-Meteo | many points in one request, but it would learn the way, and it already refuses us at times |
| National Weather Service forecast | one request for each 2.5 km square: some 35 for one drive |
| Warnings (`/api/hazards`) | outlines and times of all of them are already on our server |

**Cost.** A drive of 5 to 7 hours is 35 points, one every 10 minutes: 480 short reads, 29 ms in the middle and 43 at the slowest 5 %, 34 ms of one core. **No request to anybody.** A read gives all hours at once, so 13 departure times cost the same as one. The phone sends one request and gets one answer.

**Warnings** have to be held against the whole line, not the points every 10 minutes: between those a storm-based warning would slip through. That took 110 to 200 ms with all 900 alerts and no preparation, so it needs a quicker way (first by box, then by stretch).

**How far ahead.** Snow, ice and visibility by the hour reach 48 hours, thunder 36. A drive that ends later can't be answered this way.

**How sure it is.** Measured for this: 47 random hours from three winters (Nov to Mar), some 2,200 airports each, the Blend as it comes, one point and one hour. Rules were written first (`scripts/skill.ts.txt`); ranges are 90 %, by hour.

| | foreseen, of what was seen | came true, of what was forecast |
|---|---|---|
| Snow, 6 hours ahead | 44 % (37 to 50) | 71 % (68 to 74) |
| Snow with visibility of a mile or less | 72 % (63 to 78) | 28 % (25 to 31) |
| Freezing rain or sleet | 26 % (7 to 37) | 25 % (11 to 40) |
| Fog, half a mile or less | 28 % (20 to 34) | 49 % (42 to 54) |
| Gusts of 40 mph or more | 29 % (22 to 36) | 67 % (57 to 74) |
| Heavy rain, 4 mm an hour | 31 % (23 to 37) | 35 % (30 to 41) |

24 hours ahead they are a little to clearly worse (fog 20 %, heavy rain 22 %). Much of the snow that was missed is light: of the snow that takes away the view, 7 in 10 were foreseen. Airports aren't mountain passes, and there were only 118 reports of ice. Our server's own correction makes gusts better than here ([proof](../forecast-server/proof/README.md)). What looking around each point and along whole stretches gives is below.

What follows from it: "no snow in the forecast" may be said, "no snow" never.

### Second measurement: hours and places around, and whole stretches

96 more hours that weren't used before, 355 stretches of 60 miles on real routes with 3 airports or more beside them. The rules were chosen on half the hours and are reported on the other half; how was written down first (`results/second-measurement-rules.txt`). New here are NOAA's chances for each kind of precipitation and the HRRR's own freezing rain, visibility and gusts. Forecast 6 hours old; ranges are 90 %.

| Is it anywhere along these 60 miles while you pass? | simple forecast: foreseen, right | best rule: foreseen, right | best rule or an official warning: foreseen, right |
|---|---|---|---|
| Snow with a mile of visibility or less | 67 %, 43 % | 79 % (69 to 86), 31 % | 80 %, 24 % |
| Thick fog | 37 %, 59 % | 56 % (47 to 63), 43 % | 57 %, 43 % |
| Gusts of 40 mph or more | 16 %, 65 % | 58 % (43 to 67), 44 % | 74 %, 33 % |
| Any of these or ice | | 64 % (58 to 70), 42 % | 68 %, 37 % |

"Foreseen" is of what was seen, "right" is how often it was seen when it was said. What is right is more than it looks: only some three airports see 60 miles of road.

**Ice** had only 34 cases there, so two rules were fixed and tested on 114 further hours, with 156 cases (`results/ice.txt`):

| Ice along 60 miles | foreseen | right |
|---|---|---|
| "likely", 6 hours ahead | 54 % (32 to 69) | 34 % |
| "possible", 6 hours ahead | 60 % (39 to 73) | 19 % |
| "possible" or an official winter warning, 6 hours ahead | 71 % (52 to 82) | 7 % |
| "possible", 24 hours ahead | 63 % (42 to 77) | 19 % |
| "possible" or an official winter warning, 24 hours ahead | 67 % (47 to 79) | 9 % |

- Asking about a stretch does better than asking about a point, for everything measured.
- The hour before and after helps for snow and for gusts at a point. The 25 km around hardly do: they foresee more, but are wrong so often that no rule but the one for any snow at all chose them.
- A day ahead, fog is mostly missed: 29 % of the stretches.
- Between a quarter and half of the ice that falls isn't foreseen. And this is ice that *falls*: a road that freezes without any rain, or drifting snow, is in no number here.

**Where the second measurement ends.** Winter hours only; airports, not passes; the HRRR's fields are not in our own forecast yet, nor are the chances.

### Third measurement: the warm months

128 hours from May to September of 2025 and 2026, the same stretches; rules chosen on half, reported on the other (`results/warm-months.txt`; how was written first).

| Along 60 miles | 6 hours ahead: foreseen, right | 24 hours ahead: foreseen, right |
|---|---|---|
| Thunder, as first built (40 % chance) | 2 %, 83 % | 2 %, 74 % |
| **Thunder, as chosen** (15 % within 25 km; a day ahead 12.5 km) | 47 % (40 to 55), 38 % | 32 % (23 to 41), 35 % |
| **Heavy rain, as chosen** (2 mm in the hour; a day ahead 3) | 53 % (48 to 58), 20 % | 30 % (25 to 35), 20 % |
| Thick fog, by the winter's rule | 30 % (24 to 35), 29 % | 16 % (12 to 20), 35 % |
| Gusts of 40 mph, by the winter's rule | 18 % (14 to 24), 24 % | 17 % (11 to 23), 24 % |

No rule for heavy rain was right one time in three, so it's only ever "possible". Fog and gusts are foreseen much less than in winter: summer's come with thunderstorms.

## 3. The screen

![The drawn screen: Seattle to Spokane](screen.png)

Drawn, not built. The numbers are real: the forecast of 10 UTC and the warnings of December 24, 2026, for leaving Seattle at 6 AM. The names of the stretches were put in by hand.

1. **From, to, when**, and how long it takes without stops or traffic.
2. **The worst part first**, in one sentence: what, where, and when you'd be there.
3. **Warnings by name**, only those in effect when you'd be at that place, with the miles. Not the ones for boats and beaches: the first try listed a Storm Warning for ships in Portland harbor. A tornado or other take-cover warning anywhere on the way comes above everything, whatever the hour.
4. **The way as a line of time**, in stretches.
5. **If you leave later.** "Leave at 2 PM instead" only when the bad part is clearly less *and* no warning holds on the way then. That morning the snow eased from noon on, but the Winter Storm Warning went on until the next afternoon, so the screen says both and advises nothing.
6. **What it is not**: a forecast, not a road report; it doesn't know about closed roads, ice on the road or traffic; ask 511.

**Words.** Never "safe", "clear", "good to go" or a green line. A stretch without anything says "no rain or snow in the forecast". Without a forecast or without the warnings it says that they are missing.

**Not while driving.** One sentence, and the design: no position, no map that follows, no voice, nothing that updates by itself with a sound. After the time of departure it says "For planning before the trip" at the top.

**Weight.** A page of its own, opened from the search or Radar, so nobody else loads any of it.

## 4. What can go wrong

| What | What to do |
|---|---|
| **A warning comes after they've left** | We can't reach a driver, and shouldn't pretend to. The page says when the warnings were checked, and that new ones come at any time. Alerts for the places on the way are a later question |
| **A closed road** | The roads don't know. Of all winter closures only 264 km are marked, and Trail Ridge Road isn't: on December 24 the router goes straight over it. A list of the passes that close each winter, kept by hand, is needed before this goes live; closures of the day stay with 511 |
| **No data** | Forecast older than 14 hours, off, or beyond 48 hours: no weather for that stretch, said so, warnings still shown. Warnings missing: said at the top, never "no warnings" |
| **The forecast misses it** | It will, often (above). Warnings come first, and the words stay careful |
| **Another way than the one we took** | The way is shown by its road numbers, so people see when theirs is another |
| **The time is off** | By 5 to 15 %, half an hour or more on a long day, and stops come on top. So the hour before and after count too |
| **Time zones** | Each time in that place's own zone |
| **Privacy** | From and to in the body of the request, not in its address, so that they are in no log and no cache; kept nowhere |
| **A busy day** | Some 60 ms of a core for each drive, more with the warnings. It gives way before warnings and radar do, and only a few run at a time |
| **Memory** | 150 MB more in the forecast's service, which now may use 350 and takes about 210. Has to be tried on the server |
| **Alaska, Hawaii, Canada** | No: our forecast has only the 48 states. A way through Ontario isn't found either |

## If it's built

1. Our own forecast switched on, and steady for some weeks.
2. The roads' file, made by a job and not kept in git, and the route in the forecast's service.
3. The list of winter closures.
4. The warnings along a line, tested as strictly as those of a place.
5. The chances for each kind of precipitation (NBM) and the HRRR's visibility in our own forecast.
6. The page, in English and Spanish.

**Not done here:** nothing was run on the server, with several people at once, or on a phone. No summer days were measured, nor thunderstorms.

The scripts are kept as they were run, for the method rather than for use: 1 to 6 make the roads, `trips.mjs` holds them against the published times, `mem.ts.txt` and `wx.ts.txt` measure, `trip*.ts.txt` made the example, `skill.ts.txt` and `score.mjs` the table of how sure it is.
