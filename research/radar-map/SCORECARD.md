# The measuring stick

Give it a radar map for a place and a minute. It says how often the map was right about what airport stations reported there.
Everything is in `stick/` (about 350 MB). Written Dec 23, 2026. "Measured" unless marked otherwise.

## Result so far: our first version is behind NOAA
30 moments, 13 storms, 60,014 station reports, 6,930 of them with rain or snow falling. "Ours" = PLAN.md rebuilt (`v1`), not the branch being built now.

| map | RIGHT as shown (50 = chance) | rain seen | dry places empty | dry but near rain, empty | real age, middle |
|---|---|---|---|---|---|
| NOAA base (`noaa:base`, what the app shows) | 81.8 | 67.9% | 95.7% | 75.9% | 3.2 min |
| NOAA lowest beam (`noaa:hsr`) | 81.9 | 66.6% | 97.3% | 82.3% | 4.6 min |
| ours (`v1`) | 79.3 | 61.1% | 97.6% | 84.8% | 2.8 min |
| NOAA strongest in the column (`noaa:comp`) | 82.9 | 72.5% | 93.2% | 66.4% | 5.6 min |

With the same amount of false echo on both maps (the main measure, reason below):
- ours against NOAA base: sees 61.1% of the rain, NOAA 55.1%: +6.0 (95% range +3.1 to +8.9). As shown ours is still worse, RIGHT -2.5 (-4.1 to -1.5).
- ours against NOAA lowest beam: 61.1% against 64.3%: **-3.2 (-7.1 to -0.7), ours loses**, worse in 11 storms, better in none.
- **Beat both.** Beating only `noaa:base` isn't beating NOAA: its own lowest-beam map beats that one by 9.1.
- Counting only echo of 15 dBZ and more: against base ours WINS (+5.9, +3.0 to +10.0; as shown level). Against the lowest beam it is still worse as
  shown (-2.6, -3.6 to -2.0). The limit for a win stays 5 dBZ: don't pick the one that suits a map.
- NOAA's rain rate map (`noaa:rate`) sees the least rain but makes the fewest mistakes. At equal false echo it isn't surely better than the lowest beam (+3.3, -0.4 to +6.6).

Where ours loses the points, easiest first:
1. **A hole over every radar.** Within 2 km of the antenna ours shows echo at about 4% of the stations where it rains, NOAA base at about 60%
   (127 wet reports). The lowest scan has no data there. 45 airport stations are that close. A neighbour radar or a higher beam has to fill it.
2. **Weak rain, 5 to 15 dBZ.** The biggest part of the gap: from 15 dBZ up ours is level with base as shown. Of 1,840 wet reports with weak echo on
   NOAA's base map ours is empty at 412 (over 3 km from the radar). In a sample of 70 of them the raw scan had 5 dBZ or more in 32, so **our cleaning
   took it**; in 24 it had echo under 5 dBZ, in 14 nothing (`results/weak_echo.txt`). The cleaning is the first thing to fix, without letting birds back in.
3. Moderate and heavy rain: ours empty at 10.6% of the stations, NOAA base at 4.1%. I looked at 62 places where NOAA has 15 dBZ and more, it rains and
   ours is empty: at 48 the raw scan was weak or empty too, at 14 the cleaning took real rain out (`results/misses.txt`).
4. Mountains: RIGHT 68.8 against 74.3 (base) and 75.5 (lowest beam). 589 wet reports, 408 of them in the West.

## How to use it
```
cd stick/code
python3 stick.py score noaa:base v1 /your/folder/{frame}.npz      # every map against the first one
python3 stick.py score noaa:hsr  v1 /your/folder/{frame}.npz      # do this one too
```
Maps: `noaa:base` `noaa:hsr` `noaa:comp` `noaa:rate` `v1` `v1+noaa` (NOAA's under ours past 200 km), or a path with `{frame}` in it.
A moment without a file is left out for every map, so all are scored on the same reports. First run about a minute, later faster (`cache/`).

| option | for |
|---|---|
| `--only tornado,sierra` | some storms or moments |
| `--box 32,34,-98,-96` | south, north, west, east |
| `--seen` | only stations every map can see (a map of one city) |
| `--by distance,terrain,weather,edge,coast,case,kind` | which tables |
| `--thr 10` | "shows something" from 10 dBZ |

Your file: `np.savez_compressed(path, v=v, lat0=.., lon0=.., dlat=.., dlon=.., age=..)`
- `v`: uint8, rows from north to south. 0 = looked, nothing there. **255 = can't see here.** Else dBZ = -32 + (v - 2) / 2, as in N0B.
- `lat0, lon0`: middle of the first (north-west) cell. `dlat, dlon`: cell size in degrees, both positive. Equal degrees, not web map tiles.
- `age`: seconds between the scan and the moment, one number or a coarser grid over the same area.
- NOAA's own `.grib2.gz` files work as they are.

**Use only what was there at that second.** `keys/<frame>.json` has the exact N0B, N0H and EET files a server could have had.
`python3 l3.py <frame> <folder>` downloads them (16 to 43 MB, about 25 s; delete afterwards). `code/ts/v1.ts` is our first version, `code/all.sh` does everything.

### Reading the answer
- **WINS**: surely more rain seen at equal false echo, and not surely worse as shown or under a clear sky.
- `+` or `-` behind a number = sure (95% range on one side of zero). No sign = not sure, don't report it as a gain. `few` = under 40 reports.
- The range draws whole storms, so one big winter storm can't make a result look sure.

### The exam: don't touch
14 more moments from 12 other storms are ready and nobody has seen their scores. A row is won only there, once, with a finished map:
`python3 stick.py score noaa:hsr <map> --exam "who and why"`. Every use is written to `exam_uses.log`. Tune on the 30 others as much as you like.

## Is the stick fair?
Full table: `results/fair.txt` (all done to NOAA's own map; again with `python3 stick.py fair`).

| test | RIGHT | rain seen at equal false echo |
|---|---|---|
| dice, 500 throws | 50.0 (49.5 to 50.5) | |
| empty map / echo everywhere | 50.0 / 50.0 | |
| real map of another storm | 52.5 (49.7 to 55.1) | -60.8 |
| a second rain sensor within 8 km, as good as it gets | 90.4 (NOAA there 87.2) | |
| moved 5 / 10 / 20 / 40 / 80 km | -0.1 / -0.7 / -2.0 / -4.1 / -7.2 | -0.8 / -3.1 / -7.3 / -13.6 / -23.2 |
| 10 / 20 / 40 / 60 minutes older | -0.1 / -0.9 / -2.0 / -3.5 | -1.5 / -3.6 / -8.6 / -14.6 |
| 3 / 10 / 25 / 50% wiped | -0.8 / -3.3 / -8.2 / -15.4 | -1.0 / -5.0 / -10.5 / -16.7 |
| false echo on 1 / 3 / 10% | -0.2 / -0.9 / -3.3 | -4.7 / -21.3 / -48.3 |
| **cheat:** everything +10 dB | **+2.9** | 0.0 |
| **cheat:** rain painted 2.5 / 5 / 10 km bigger | **+3.7 / +4.8 / +5.4** | -0.4 / -2.3 / -7.7 |

Three things were wrong with the first draft of the stick and are fixed:
1. Dice got 53.5: a map that only knew "today is a rainy day" earned points. Now wet and dry stations are compared within the same moment.
2. RIGHT can be cheated by painting rain bigger or stronger, by twice the gap between ours and NOAA's. So the main measure is rain seen at equal false echo.
   `noaa:comp` is the example: best RIGHT of all, but it loses at equal false echo.
3. At the same minute an OLDER map scored better: rain seen 1 to 2 km up reaches the ground and the sensor later. In steps of 5 minutes every map fits
   best 10 minutes on (ours 10 to 15). So the ground is read 10 minutes after the moment, for every map alike (`results/lag.txt`).

These rules were settled on the 30 practice moments, after seeing scores there. The exam moments had no part in it.

## What it can't tell
- **Sharper.** A 5 km shift costs almost nothing. Finer detail needs another proof, for example a radar left out of the map.
- **A few minutes fresher.** 10 minutes older isn't a sure loss here. Use `python3 age.py --maps noaa:base,/your/{frame}.npz`.
- **Far from radars.** Only 81 wet reports past 200 km, 455 from 150 to 200. No gain or loss there is sure. PLAN.md's "41 to 52%" compared with
  NOAA's map, not with the ground. More moments are cheap: add hours in `frames_make.py`, run `stations.py`, then `all.sh`.
- **Sea, Canada, Mexico, Alaska, Hawaii, Puerto Rico, Guam:** no stations in it.
- **Hail, storm tops, rotation, rain totals.** The 30 moments have 33 hail and 6 tornado reports: too few. Those parts need cases and truth of their own
  (`reports()` in `stations.py` fetches storm reports).
- Strength in dBZ only roughly: the gauges count in steps of 0.25 mm. Good for comparing two maps, not as a true error.
- Sensors miss drizzle and very light snow, so some "false echo" is real. It hits every map alike.

## What the data says about NOAA's map
- **Airport radars: not used where we could look.** NOAA's lowest-beam map states how high above the ground it measured. At airport radars 40 km and more
  from a normal one that height was the normal radar's every time, 67 of 67 in three moments, 0.02 km apart in the middle. Charlotte: 1.12 km stated, 1.08 from the
  normal radar 131 km away; its own airport radar would give about 0. The base map has no height layer, but it looked more like the normal
  radar in 66 of 69 cases. A small share in the base map can't be ruled out: hardly any place was seen by an airport radar only (9 km2).
  So they could be a real advantage at about 20 cities. Whether they are has to be scored. `results/airport_radars.txt`
- **Real age.** NOAA base states about 2 minutes, its scans are 3.2 minutes old in the middle (12 moments, rain within 80 km of a radar). It already had our newest scan in
  79% of 110 cases; ours is 0.3 minutes fresher on average (0.0 to 0.6, not sure), so there is little to win. Against the lowest-beam map 1.8 minutes (1.4 to 2.3).
  This counts files in the bucket. What NOAA's picture server adds before the app gets it wasn't measured.
- **Damaged files.** 10 files in NOAA's store can't be unpacked, checked with two programs, at least 1 in 1,800. A server has to go on with the scan before.

## How the truth is made
- About 2,000 airport stations with a rain sensor per moment. The minute rain or snow began or ended comes from their own remarks (`RAB16E40`).
  Checked against their separate 5-minute reports in two moments: 1 of 858 and 8 of 849 disagree. No radar map is used anywhere in it.
- Hours were picked from station reports alone, the minute by a drawn number. Exception: May 17, 2025, 03:50 UTC, the minute from PLAN.md.
- Neither map uses these reports. NOAA's gauge-corrected rain totals do use gauges: never score those with this.
- NOAA's maps: the newest file that was there at that second (they come about 66 s after their own time).
- Mountains = 500 m and more between low and high ground within 15 km. Distance = to the nearest normal radar.
- Rebuilt `v1` against PLAN.md, same minute: kept 52.3% at 200 to 300 km (52), 2.0% past 300 (2), 93.1% at 100 to 200 (91.5).
- New Orleans' radar is KHDC now, `t/sites.json` still lists KLIX as well. `radars.json` here is right.

| storm | moments | kind |
|---|---|---|
| tornado: Kentucky, May 17, 2025 | 3 | tornado night with birds |
| bigwinter: Jan 25, 2026 | 3 | wide snow and ice |
| sierra: Feb 17, 2026; rockies: Dec 5 and 13, 2026 | 3 + 3 | mountain snow |
| northwest: Dec 10, 2025; lakes: Nov 10, 2025; noreaster: Feb 23, 2026; hurricane: Helene, Sep 27, 2024 | 3 + 2 + 2 + 2 | coast and border |
| summer: Jun 20 and Aug 20, 2026 | 2 | thunderstorms |
| birds: Oct 8 and May 12, 2026 | 3 | clear nights |
| quiet: Dec 2, 2026; spring: Apr 5, 2026; today: Dec 23, 2026 | 2 + 1 + 1 | little rain, wide rain, both |

Not covered on their own: wind farms, and winter clutter on a clear night.

Hosts: noaa-mrms-pds, unidata-nexrad-level3 and elevation-tiles-prod at Amazon, mesonet.agron.iastate.edu. None was refused.
