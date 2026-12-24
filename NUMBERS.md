# What the exam said

Opened once, on December 24, 2026, with the finished code. The rules are in [RULES.md](RULES.md), the complete tables in `numbers/`. "Sure" means that the 95% range is on one side of zero.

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

Moving against standing still: +7.1 (+4.3 to +10.2), 35 hours. The first draw had only 8 usable hours: +3.5 (-0.4 to +7.7), not sure.

## Pictures
White dots: a station with rain or snow. Rings: dry ones.
- `best-east-snow.png`: ours at its best, January 20, 2024.
- `worst-southeast-summer.png`: ours at its worst, July 18, 2024.
- `west-spring.png`: the West, March 28, 2024.
- `false-storm-iowa.png`: a wind farm of 68 dBZ, before and after the stricter rule (a learning moment, not the exam).
