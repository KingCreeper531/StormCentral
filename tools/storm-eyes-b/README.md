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

## The answers

`answers.csv`, all 48, not to be changed any more. SHA-256: `ef2fc808ec6ce973eb803d4753a8a4a9e371f01f8ec1a51fea728f7b686036b1`

`draw.py` drew the pictures (Py-ART reads and unfolds the scans), `couplets.csv` has the measured differences of every lowest sweep. The numbers helped, but the pictures decided: the largest difference is often only shear along a gust front, or noise in weak echo.

Written before the key was opened:
- I looked at each storm once, in the order the pictures were ready, not by number, and gave each score in the same round. The table of signs was a guide; no sum was calculated.
- No storm was recognized. I had seen radar, date and time of the first seven in the list before. For number 5 I know from general knowledge that there were many tornadoes in that region that night; it still got 9, for what its pictures show.
- In the second picture the higher angles are sometimes much older than the lowest one, because the radar then scanned only the lowest again and again (numbers 28, 29 and 30 most of all).
- In 17 storms the radar was more than 85 km away for at least part of the half hour (7, 8, 9, 11, 12, 15, 20, 23, 25, 26, 27, 28, 30, 36, 37, 40, 43): there the lowest part of the storm is hidden or coarse.
- Where a stronger sign lay beside the marked place but within about 10 km (4, 36, 42) I counted it, because the question is "within 10 km".
- If these scores were real chances, about 21 of the 48 would become tornadoes. They're meant to put the storms in order, more than as exact chances.

## After the key was opened

Counted by the rule on branch `tornado-early`: 64 [50 to 77] of 100 pairs, not shown (65 was asked for).

One number tried afterwards, on these same 48 storms, so it's a hint and no proof: **growth of the couplet**.
- For each lowest sweep (up to 0.2 degrees over the lowest angle), `couplet()` in `draw.py`: velocities unfolded by region, then a median over 3 gates along each beam; the largest cyclonic difference between two beams at the same range, at most 2.5 km apart, both within 5 km of the place, which moves with the storm.
- Growth = median of these differences in the last 8 minutes (0 to under 8 before `scans_to_utc`) less the median from 15 to under 31 minutes before. If one of the two spans has no sweep, the median of all sweeps stands in for it.
- 70 [56 to 82] of 100 pairs; against ordinary storms with a warning 61 [44 to 77], against those without 78 [64 to 90]. 90 % ranges, storms drawn again 3,000 times. No other definition was tried.
- The last 8 minutes alone: 67 [52 to 81].
