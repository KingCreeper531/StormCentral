# What is there for finding circulations in the whole lowest scan

A list for the next task (a rebuild of NOAA NSSL's TORP as an opponent), written 2026-12-25 03:10 UTC. Nothing here has been judged against a tornado. What TORP's recipe needs is left to its rules, which aren't here yet.

## What finds circulations already
| where | what it does | whole scan? |
|---|---|---|
| tornado-volume `level2.py` | reads the raw Level 2 volume itself: every cut, all seven fields with spectrum width, any width up to the full circle; unfolds the velocity from the scan alone | **yes** (tried here) |
| tornado-volume `look.py` `shear` | azimuthal shear at every gate: a plane fitted over 2.5 km across and 1 km along the beam | **yes** (tried here) |
| tornado-volume `look.py` `rotation` | the strongest circulation near a given place: middle, vrot, width, area above 0.006/s | near a place only |
| tornado-ai-2 `v2/turn.py` | azimuthal shear, vrot, jump between beams, lowest CC, two lowest tilts | cut-out of 60 degrees by 60 km around a known storm |
| tornado-ahead `read.py` (used by tornado-scans too) | the same shear on a 54 km square around a known storm, motion up | known storm only |
| tornado-early `fields.py` | objects without any storm list: highest places of smoothed shear with rain nearby, then highest, lowest and mean within several radii, core size and shape, past 40 minutes | **yes, but in the national grids** (MRMS), not in one radar's scan |

**Missing:** objects in one radar's scan (threshold, joining neighbours, middle, one object for one circulation), the numbers within a radius for all fields (the code of `fields.py` `around` is the pattern), and joining objects from scan to scan.

**Our cut-outs don't help here.** They hold five fields around storms of a list, at 0.75 km, not the scan. The raw scans weren't kept, so whole scans have to be loaded again.

## Which scans have been read (cut-outs only)
| days | scans | what for |
|---|---|---|
| open days 2020 to 2022 | 15,049 | learning (`learn4`) |
| the 140 choosing days | 9,017 (and tornado-scans 6,447 for the gate, 5191 of them the same) | gate, rehearsal |
| the 280 other days | 2,269 here, 7,450 at tornado-scans | blind, never used, no outcome seen; stay shut |

Each list has only scans in which a listed storm had a first chance of 0.02 or more: no quiet scans, and one radar per storm, the nearest within 150 km. An opponent that searches every scan needs its own list.

## What it costs, on 4 cores (`whole_scan_cost.py`, 60 random scans of the learning days, all usable)
- **Whole lowest scan, out to 150 km, all fields: 0.41 seconds a scan, about 8,800 an hour.** For one process: loading 0.21 s (5.6 MB, the beginning of the volume), unpacking 0.55, unfolding 0.82 (95 of 100 below 1.75), shear 0.02, joining 0.00.
- Unfolding is the largest part; it can be limited to places with rain, or taken from the radar's own Level 3 velocity as our cut-outs do.
- Without any cleaning, places with 0.006/s or more and 20 dBZ or more: 15 a scan in the middle, 236 at most. Most of that will be noise, so the recipe's own clean-up matters.
- For comparison, our cut-outs at known storms: 9,037 scans in 39 minutes, 0.26 seconds a scan.
- One radar makes about 200 to 300 volumes a day: a whole radar day costs about 1.5 to 2 minutes. More low scans within a volume (SAILS) aren't counted in that.
