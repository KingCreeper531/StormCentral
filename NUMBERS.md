# What the exam said

Opened once, on December 24, 2026, with the finished code. The rules are in [RULES.md](RULES.md), the complete tables in `numbers/`. "Sure" means that the 95% range is on one side of zero.

**Later tests:** summer (`RULES-SUMMER.md`) and winter (`RULES-WINTER.md`), both on December 24, 2026. Both failed one or more of their conditions. The map isn't switched on anywhere.

## Rain and snow at the ground
28 moments, 4,065 stations with rain or snow, 51,853 dry ones. 50 is chance, about 90 the best possible.  "First version" is the repaired one, without its look back at the scan before.

| | Ours | NOAA, base map (in the app) | NOAA, lowest beam | First version |
|---|---|---|---|---|
| **From 5 dBZ** | **84.5** | 83.0 | 82.5 | 82.3 |
| **From 15 dBZ** | 74.6 | 73.7 | 74.4 | 73.3 |
| Snow seen (5 dBZ) | **50%** | 40% | 42% | 38% |
| Dry places with rain nearby, empty (5 dBZ) | 81% | 73% | 83% | 82% |
| West of 105 degrees (5 / 15 dBZ) | **79.4** / 67.6 | 76.7 / 65.8 | 77.3 / 69.3 | 75.7 / 66.4 |
| Moderate and heavy rain seen (5 / 15 dBZ) | 93 / 83% | 93 / 85% | 93 / **87%** | 91 / 82% |

- From 5 dBZ ours is surely ahead of both: +1.4 (+0.4 to +2.3) and +2.0 (+1.5 to +2.5).
- From 15 dBZ it is level with both: +0.9 (-0.3 to +1.9) and +0.2 (-0.4 to +0.8).
- **NOAA is surely ahead** at moderate and heavy rain from 15 dBZ (lowest beam).

## A repair after the exam: storms behind mountains
A check inside warnings, asked for before scoring but only read afterwards, found a severe hailstorm that our map didn't show: Roswell, New Mexico, May 11, 2024 (`roswell.png`). Mountains hide the four lowest beams of our nearest radar there. The first free one looks 7 km up, had 56 dBZ where NOAA's map has 72, and the cleaning took even that out. Now a beam past the mountains that looks more than 5 km above the ground decides nothing, and NOAA's map shows. And no verdict hides a tall storm that the one free beam sees.

- 100 warnings on 8 storm days, 14 of them tornado warnings, as people see the map: in 97 our strongest echo is at most 3 dB weaker than NOAA's base map, usually 3 to 4 dB stronger. The other 3: one storm of 65 dBZ had moved just out of its warning, one is weak echo that stands a few kilometres further on, and one, in the mountains of Idaho, is 45.5 instead of 51 dBZ where our map ends and NOAA's begins.
- Before the repair 14,689 km2 of 50 dBZ and more in both of NOAA's maps lay where ours decides; it drew 68 of them as nearly empty. Now it's 54, no patch over 7 km2.
- Rain and snow counted again on the same moments (not a new exam, they were used up): 84.6 from 5 dBZ, 74.6 from 15. West: 80.0 / 67.9. Moderate and heavy rain from 15 dBZ: 84%, still behind NOAA's lowest beam. Wind farms and false storms: still none. The tables below and above are from the exam, before the repair.

## Summer and winter
This split was made after the exam was opened, so it is a finding, not a test.

| | Ours | NOAA, base map | NOAA, lowest beam |
|---|---|---|---|
| October to April (5 / 15 dBZ) | **83.3** / 72.3 | 80.4 / 70.0 | 81.1 / 72.0 |
| May to September (5 / 15 dBZ) | 87.3 / 79.9 | **89.1 / 82.5** | 85.9 / 80.1 |

**In summer storms NOAA's base map is ahead**: ours by -1.8 (-3.0 to -0.8) and -2.6 (-3.6 to -1.8). It sees more of the rain there, 82% against 76%. It also paints more where it's dry: with rain nearby 68% of the dry places are empty on it, on ours 82%.

## Wind farms and false storms
| In places that were surely dry and clear | Ours | NOAA, base map | NOAA, lowest beam |
|---|---|---|---|
| Patches of 35 dBZ and more that no other map has | **0** | 3 | 0 |
| Patches of 45 dBZ and more that no other map has | **0** | 1 | 0 |
| Patches of 5 dBZ and more that no other map has | **35** | 392 | 103 |

- With rain about, in all 36 moments: no patch of 45 dBZ and more that NOAA's maps have nothing like.
- Real storm cores kept: 99.6% of 56,582 km2, over always-echo places 99.5%.

## Evening out over 2 km
- With it 74.6 from 15 dBZ, without it 72.7.
- 240,404 gates of 40 dBZ and more in 94 scans of two storm days: none changed. The area of 45 dBZ and more stayed the same.
- Pictures: `culbertson.png` (May 17, 2019; only the evening out, the radar files the cleaning needs don't go back that far), `greenfield.png`, `enderlin.png`.

## The present second
| Storms of 30 dBZ and more in the right place | |
|---|---|
| **Ours, moved to now** | **52.9%** |
| Ours, standing still | 45.8% |
| NOAA's base map / moved the same way | 41.9 / 46.4% |
| NOAA's lowest beam / moved the same way | 37.8 / 43.6% |

With the rule added afterwards, that storms stand still where a radar and its neighbours don't agree on an arrow, these numbers are the same to the digit. That rule also hasn't had a test of its own: in those 35 hours it changed nothing that shows.

Not tested: places farther than 58 km from one of the airport radars, mountains, and storms that split or turn. The switch is therefore off at first.

Moving against standing still: +7.1 (+4.3 to +10.2), 35 hours. The first draw had only 8 usable hours: +3.5 (-0.4 to +7.7), not sure.

## On the server's limits
The finished job on one busy evening replayed at its real speed (June 18, 2025 from 21:30 UTC), limited to 600 MB and one core, for 68 minutes. Other heavy work ran beside it on the same test machine.

| | |
|---|---|
| Scans | 40 a minute on average, 33 to 47 (expected on the server: 25 to 34) |
| Processor | 46% of one core on average, 30 to 70% in ten minutes |
| Memory | 340 to 400 MB, with its own scoring 453 MB, highest 507 MB |
| With files the system keeps in memory | 597 of 600 MB; those are given up when room is needed. It was never stopped or refused memory |
| A scan is on the map | 6 to 18 seconds after it could be fetched |
| Scoring itself, once an hour | 130 seconds beside its other work |

- The repair behind mountains and the rule for arrows came after this run had started. They add no download and next to no work, but this hour doesn't include them.
- Not tested: the real server with the app beside it, and an app update there while the map runs.
- Four files of one radar (Milwaukee) were broken in NOAA's store that evening. The job skipped them and went on.

## Why summer is NOAA's: a first look
On 12 learning moments from May to September, not on the exam. NOAA's base map paints echo over twice as many dry places as ours (3.0 against 1.5% from 5 dBZ) and so catches more of the showers' edges (77 against 74%). The gap is largest within 50 km of a radar (79 against 73%). Where it has 15 dBZ and ours less, it usually has only 19, and in half of those cases NOAA's lowest beam has less than 15 too. So it's wide, weak echo around showers, not missing storm cores. That's a hint, not a test.

## Pictures
White dots: a station with rain or snow. Rings: dry ones.
- `best-east-snow.png`: ours at its best, January 20, 2024.
- `worst-southeast-summer.png`: ours at its worst, July 18, 2024.
- `west-spring.png`: the West, March 28, 2024.
- `false-storm-iowa.png`: a wind farm of 68 dBZ, before and after the stricter rule (a learning moment, not the exam).
- `roswell.png`: a hailstorm behind mountains, before and after the repair.
