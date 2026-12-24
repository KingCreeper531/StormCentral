# Is our radar map better than NOAA's? What held up

Checked on December 24, 2026 by a separate job that had no part in building it, mostly on new cases nobody had tuned for.

**Not in every way. Ours is clearly better at three things: seeing light rain and snow, putting storms where they are right now, and marking where big hail fell. NOAA is still better or level in most other ways, so its map has to stay underneath.** This is all test code, nothing is in the app.

NOAA has two maps: the base map (the one in the app) and the lowest-beam map. A win has to beat both.

| Way to be better | Ours | NOAA (base / lowest beam) | Winner | How sure |
|---|---|---|---|---|
| Light rain and snow, any echo (score, 50 is chance, about 90 the best possible) | 83.5 | 80.2 / 79.7 | **ours** | Sure. 24 new moments. Most of the gain is snow: ours shows it at 59 of 100 snowy stations, NOAA at 43 / 45 |
| Clearly visible rain (15 dBZ and up) | 68.5 | 70.2 / 70.9 | **NOAA** | Sure. Smoothing ours over 2 km gives 71.5: ahead of the base map, level with the lowest beam |
| Moderate and heavy rain seen | 92% | 92% / 91% | even | 277 reports |
| Storms in the right place this second | 41% | 26% / 28% | **ours** | Sure. 9 new hours. Still ahead if NOAA's maps are moved along too |
| Age on the screen | 3.5 min | 4.5 min / not on the screen | **ours** | Sure for two quiet December evenings, no severe day yet |
| Empty where it's dry, clear sky | 99.9% | 99.4% / 99.9% | even | Beats the base map, level with the lowest beam |
| Empty where it's dry, rain nearby | 82% | 77% / 86% | **NOAA** | Sure. Ours paints rain a little too wide |
| Wind farms and ridges | false storm colors at 17 spots where NOAA is empty | false at a few spots where ours is empty, not fully counted | **NOAA** | Likely, not sure. The fix isn't enough: a likely wind farm in Iowa still looked like a 64 dBZ storm |
| Mountains (score) | 77.9 | 72.1 / 73.9 | **ours** | Sure for any echo, but not in the West alone |
| 150 to 200 km from a radar (score) | 76.4 | 69.6 / 71.3 | **ours** | Sure for any echo. Past 200 km there are too few reports |
| Strength against rain gauges (1 is perfect) | 0.54 | 0.54 / 0.57 | even | Not sure either way |
| Smooth borders between radars (extra roughness) | 2% | 5% / 2% | even | Only 8 practice moments, not checked again |
| Sharper detail | - | - | not known | Stations can't show it |
| Where hail fell (reports inside the same small area) | 68% | 55% | **ours** | Sure in 22 new hours. On days with little hail about level |
| Hail size | 27 mm off | 15 mm off | **NOAA** | Neither works: always guessing 1 1/4 inch beats both |
| Storm tops (thousand feet off) | 5.7 | 6.1 | **ours** | Barely. 2021 and 2022 only, not checked again |
| Strongest echo, live (storm cores right) | 65% | 47% | **ours** | Mostly from the moving: NOAA's map moved along gets 60%. Not checked again |
| Strongest echo, looking back (dB off) | 6.1 | 5.9 | **NOAA** | Small but sure. Not checked again |
| Rotation tracks (score) | 82.3 | 82.9 | even | Only 8 cases |
| Rain of a day (mm off) | 2.36 | 2.51, or 2.15 with our gauges added | **NOAA** | The volunteers' gauges win here, not our radar |
| Rain of the last hour (mm off) | 0.77 | 0.77, then 0.61 after 57 minutes | **NOAA** | Not checked again |
| Canada and the sea | 42% of NOAA's stronger echo in Canada is missing or far too weak | has Canada's radars | **NOAA** | Sure for Canada. The sea can't be scored |
| Alaska, Hawaii, Puerto Rico, Guam | 3.9 points behind | - | **NOAA** | Sure for Alaska, too few reports for the islands |
| Always there (91 days) | half of the test radars out for 104 min | stood still for 244 min | not known | Radar files only, both at once 2 min. Our own server's failures aren't counted |

## What was claimed too strongly
- "Beats both NOAA maps at showing where it rains" is only true for weak echo. From 15 dBZ up it was behind the lowest-beam map in 21 of 24 new storms. The scorecard counts from 5 dBZ, so that didn't show.
- "Better in 12 of 12 storms": as shown it's 11 of 12, and 20 of 24 in the new ones.
- Most of the lead isn't from our radar files. NOAA's own maps with the same learning and the same forecast get about two thirds of it.
- In the new hours, moving helped less than claimed, and a field of arrows was no better than one arrow per radar.
- "Fits today's server" is wrong for the 3D map. Nobody had counted an app update running at the same time.
- 25 scans a minute is too low: in the busiest storm hours it's 31 to 34.

What held up: the exam scores came out the same with my own program, a second kind of station report and other time gaps. The map also didn't just learn the stations by heart. Real storms are almost never hidden: 0.2% of NOAA's echo of 45 dBZ and more.

**Airport radars:** three different checks found no sign of them in NOAA's maps. That doesn't prove they are never used.

## What can't be beaten
- **Canada, more than 150 km from our radars:** NOAA gets Canada's radars and we don't.
- **Storms that are born or die between two scans:** nobody can see that before the next scan.
- **Rain under every beam, past about 200 km:** no radar sees it, so it can only be an estimate.
- **The sea:** no stations there, so no map can prove a win.

Not beaten yet, but possible: rain of the last hour (more river and state gauges), rotation (more cases), Alaska (its own tuning). Hail size needs measured stones, and no open collection was found.

## Order to build
1. Move the storms to the present, one arrow per radar, marked "estimate".
2. The new rain and snow cleaning, with 2 km smoothing and a stricter wind farm rule. NOAA underneath, always for Canada, the sea, Alaska and the islands. Two weeks hidden first, and a new exam for the wind farm rule.
3. NOAA's daily rain corrected with volunteers' gauges, and NOAA's strongest echo moved along with the storms. Cheap, no 3D map needed.
4. Smooth borders, after their own exam.
5. The 1 km 3D map: hail first, then storm tops, then live strongest echo.

Keep NOAA's for rotation, the last hour's rain and hail size.

## Server
Today: 2 cores, 3.7 GB, about 1.3 GB in use. Building an app update took 1.7 to 2.6 GB in 15 measured builds on the test computer.

| Step | Needs | Server |
|---|---|---|
| 1, 3 and 4 | very little more (partly calculated) | today's |
| 2 | 0.4 GB (raise the limit to 600 MB), 20 to 28% of a core, about 19 to 23 GB of traffic a day | today's, if the map pauses during an app update (not tried yet). NOAA's map shows meanwhile |
| 5 | 0.6 to 0.8 GB (limit 1.2 GB), 0.3 to 0.4 of a core, 108 to 247 GB of traffic a day | **4 cores, 8 GB, 75 GB disk** |

All of it together with an app update comes to about 5 to 6.3 GB. That fits 8 GB, so nothing here needs more. Listed from $8.50 a month, but every size was out of stock on December 23. Check the traffic terms on the order page: it's 3 to 7 TB a month. Other new projects on the same server aren't counted.

## Pictures
- Best gain: `./beat/proof/pics/best_gain_midwest.png`
- Where NOAA wins: `./beat/proof/pics/noaa_wins_ontario.png`

The numbers behind this page are in `proof`, `stick-proof`, `fresh-proof` and `eye-proof` beside it. The downloads and test maps are deleted.
