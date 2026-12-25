# Looking at 48 storms blind: the second pair of eyes

The storms are those of `tools/tornado-early/eyes/list.csv` (branch `tornado-early`). For each: the chance, 0 to 100, of a tornado within 10 km of the moving place in the 20 minutes after the last scan. This page was written and pushed before any scan was loaded.

**Not opened:** the key, `WHERE-LOST.md`, `results/`, the other pair of eyes' notes, storm lists, reports, warnings, later scans.

**What could still spoil it:** the list names radar, date and time, so I may know a day from general knowledge. The pictures carry only the storm's number, and I score what's on them. Of the first seven storms I saw radar, date and time in the list before drawing. If I recognize a storm, its answer says so.

## What is drawn, the same for every storm

- Every low sweep (up to 2 degrees) that **began** between `scans_from_utc` and `scans_to_utc`, moved along with the storm: the marked place is always the middle.
- One picture of the course: up to 8 of the lowest sweeps, evenly spread, always with the last one. Reflectivity (40 km across), velocity less the storm's own motion (20 km), spectrum width and correlation (20 km).
- One picture of the end: the last sweep of each of the lowest three angles, with all four kinds.
- Beside them, for each lowest sweep: the largest difference between neighboring outbound and inbound wind within 5 km of the place (at most 2.5 km apart, not in single gates), how high the beam is, and the distance.

## What I look for, and what it counts

Start at 20 (nothing said yet). Then, as judgment and not as an exact sum:

| Sign | |
|---|---|
| Couplet at the lowest angle: tight, both sides strong, at the same place in 2 or more sweeps in a row | up to +30 |
| It gets stronger or tighter from sweep to sweep, above all in the last 10 minutes | up to +15; weaker or wider: up to -15 |
| Reflectivity: a hook, an inflow notch, or a clear slot, with the couplet at its tip | up to +15 |
| In a line: a bulge forward, a break or a notch on its front, with the couplet at the north side of the bulge | up to +15 |
| The couplet stands up through the lowest three angles, about above itself | up to +10 |
| Broad spectrum width in the couplet itself | up to +5 |
| Low correlation in the couplet, with strong reflectivity there: debris | 85 or more in all |
| Cold outflow far ahead of the storm (thin line running away from it) | up to -15 |
| The velocities look false: single gates, wrongly unfolded areas, along the edge of the echo, very weak echo | the couplet doesn't count, down to 5 to 15 |
| No couplet at the lowest angle, only aloft | 5 to 15 |
| Beam higher than about 1.5 km over the ground: the low part can't be seen | pulled toward 25 |

**Scale:** 5 nothing to see; 20 some rotation, ordinary; 40 I'd watch it closely; 60 I'd warn; 80 almost sure; 90 and more: debris.

Each answer has the number, one sentence on what decided it, the sign that weighed most, and how sure the reading of the picture is. All 48 are pushed together with their SHA-256 and not changed afterwards.
