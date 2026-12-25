# Following a storm's rotation: what came out

Counted once on 2026-12-25, by [RULES.md](RULES.md), with the settings pushed before (`settings.json`, commit 39f6c03). Printed as counted: `measure/count.txt`, the choosing part `measure/choose.txt`. Every case weighs the same. Ranges are 95%.

**In short**
- **Following works.** The column was within 5 km of the surveyed tornado in 90 of 100 scans (83 to 96), and 0.9 miles off in the middle.
- **The area ahead holds 91 to 95 of 100,** but it is wide: up to 13 miles to each side far from the radar.
- **Rotation doesn't tell a tornado from no tornado.** The storms without one were nearly as strong and full of rotations.
- **The debris sign failed.** 35 of 58 signs were false. It isn't shown.

## The cases
59 tornadoes and 60 rotating storms without one. One tornado of each part had no scans in the archive: 2022-12-13 (KHDC) here, 2022-03-21 (KGRK) in the choosing part.

## Place
| Miles from the radar | Tornadoes | Column within 5 miles, % of scans | Followed within 5 km, % of scans | Off, middle (miles) | Off, 90 of 100 (miles) |
|---|---|---|---|---|---|
| 5 to 20 | 15 | 98 (95 to 100) | 89 (71 to 100) | 0.7 (0.4 to 1.4) | 2.9 (1.1 to 5.2) |
| 20 to 40 | 15 | 96 (87 to 100) | 93 (83 to 100) | 0.6 (0.4 to 0.8) | 1.5 (1.0 to 2.1) |
| 40 to 60 | 15 | 99 (97 to 100) | 96 (91 to 99) | 0.9 (0.8 to 1.1) | 1.8 (1.5 to 2.4) |
| 60 to 90 | 14 | 97 (92 to 100) | 84 (62 to 98) | 1.4 (1.0 to 2.1) | 4.8 (1.8 to 10.2) |
| **All** | 59 | **97 (95 to 99)** | **90 (83 to 96)** | **0.9 (0.7 to 1.0)** | **2.4 (1.8 to 4.8)** |

- **Not luck:** 25 km beside the tornado a column is that near in 10 of 100 scans.
- **Lost:** 1 of 59 tornadoes. **Jumped to another rotation:** 2 of 59.
- A part of these errors is the survey's own: its times are rounded to a minute.
- Following starts at the column nearest to the tornado. A live run doesn't know which one that is.

## Storms without a tornado
- A column was found for 53 of 60, for all 28 inside a Tornado Warning. 24 of 53 were lost within 30 minutes and 26 of 53 jumped.
- **There are many.** Within 60 km a scan shows 14 columns there, and 7 in the tornado cases. With 15 m/s or more it's 6 and 2.
- **Strength hardly helps:** strongest while followed, in the middle: 19.6 m/s without a tornado, 22.8 with one.

## The place ahead
| After the scan | Tornadoes | Ours, middle; 90 of 100 (miles) | Storm's motion alone | Ours minus storm's, mean | Inside the area, % |
|---|---|---|---|---|---|
| 5 min | 59 | 1.2; 2.8 | 1.4; 3.1 | -0.26 (-0.57 to -0.02) | 95 (89 to 100) |
| 10 min | 41 | 1.5; 3.9 | 1.8; 5.2 | -0.41 (-0.84 to -0.05) | 94 (84 to 100) |
| 15 min | 18 | 1.4; 8.7 | 2.2; 9.2 | -0.83 (-1.85 to -0.19) | 91 (76 to 100); 40 miles and more away 86 (64 to 100) |

- Ours is ¾ the track's own motion over 20 minutes and ¼ the storm's. It is a little better than the storm's motion alone.
- Only tornadoes still on the ground count, so the later times rest on few and long ones.
- In storms without a tornado the column's own later place was off by 1.4, 2.1 and 2.6 miles in the middle.

**Radius that has to be drawn** (the larger of both parts, `radii.json`), in miles after the scan:

| | 0 min | 5 | 10 | 15 | 20 |
|---|---|---|---|---|---|
| Under 40 miles from the radar | 3.6 | 3.6 | 6.7 | 6.7 | 14.3 |
| 40 miles and more | 4.2 | 4.9 | 8.3 | 12.7 | 12.7 |

These wider radii were not counted again on new cases. The jump to 14.3 comes from very few long tornadoes.

## The debris sign: no
- Rule: correlation under 0.80 and 40 dBZ or more over at least 2 square km, rotation of 20 m/s or more, within 40 miles.
- **Choosing part:** 7 of 39 tornadoes, 2 of 36 signs false. **Counting part: 2 of 59 tornadoes, 35 of 58 signs false.**
- 32 of the 35 come from one storm (2020-11-14, KBBX in California), the other three from two storms. Even without that storm it finds too few.
- So `DEBRIS_HOLDS` is off, and the page says "tornado" only where the official warning does. Another rule needs new cases.

## How old the picture is
- The lowest tilt comes every 2.1 minutes in the middle, 4.7 at the 90% mark.
- On the screen the last look is 1.6 minutes old in the middle, 3.2 at the 90% mark. The delays in it (13 seconds on the way, 10 to work it out) are taken over, not measured here.

## The beam
| From the radar | Width | Middle | Lowest edge |
|---|---|---|---|
| 20 miles | 0.3 miles | 1,100 feet | 200 feet |
| 40 miles | 0.7 miles | 2,600 feet | 900 feet |
| 60 miles | 1.0 miles | 4,600 feet | 1,900 feet |
| 80 miles | 1.3 miles | 6,900 feet | 3,400 feet |

Above the radar, at a tilt of 0.5 degrees. Hills and other tilts change it.

## The page's cost
- One lowest scan: 1.9 MB to load. The work: 0.4 seconds on this machine, 2.5 when slowed down 4 times and 4.2 when slowed down 6 times.
- The whole column needs every tilt: 16 MB a volume.
- Opening a replay: 1.4 to 1.5 MB, 1.1 MB of it the page's program (0.3 MB gzipped, the test server doesn't pack). A whole replay: 2.5 to 5.3 MB, mostly pictures of the rain.
- One step of the slider keeps the page busy for 2 ms, 18 to 20 when slowed down 6 times. How smoothly a phone's graphics chip draws it wasn't measured.
- `bash trial-3d/rotation/page.sh data` makes the data, builds the page and serves it at `http://127.0.0.1:3291/rotation.html?id=winterset` (or `ohatchee`; `&look=light`, `&t=` minutes, `&path=1`).
- The Winterset replay is one of the counting cases, Ohatchee one of the choosing cases.

## Not tested
- A live storm, a live run, a real phone, a screen reader, Spanish.
- Tornadoes shorter than 8 minutes, without a survey line, or whose two official times differ. Those are probably harder.
- Years after 2022, other radars than the nearest one, clockwise rotation, wind from two radars.
- The buildings close up: they are in the data, but were not looked at.
- Which column a live page should show when there are many.

## On record
While checking which hosts answer, on 2026-12-25, one file name of closed time was seen in the live radar bucket (KABR, December 24, 2026, 10:51 UTC). Nothing was opened, and the bucket wasn't listed again.
