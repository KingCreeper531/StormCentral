# Do cities, rivers and hills protect? The rules, written before any real number

**The belief:** rotating storms weaken, turn away or fall apart there.

## Data
NOAA's list of rotations its radars detected (NCEI, SWDI "mda", every radar, 2009 to November 2026). It gives place, strength and
distance for every look, about every 5 minutes. No reports from people. The airport radars (TDWR) are in the list too; every comparison is within one radar.
Rejected: MRMS rotation maps (since 2020 only, several radars mixed, so distance and height can't be held equal);
Iowa State's storm list (same radars, but only a yes/no and a rank for rotation).

## What is measured
- **A rotating storm:** seen turning at least 3 times over 10 minutes or more, at the last look with rank 5 or more (what the Weather Service's method calls a mesocyclone), moving 6-40 m/s. Things that stand still, like buildings and wind farms, drop out.
- **A crossing:** its straight path enters the shape in the next 14 minutes. The last look before it counts, once per storm, radar and shape.
- **Rotation left:** the strongest low-level rotation (knots) the same radar sees near the expected place 2-14 minutes after the storm should have come out on the other side. Nothing seen = 0. So weakening and falling apart both count.
- **The fake crossing:** the same shape, same orientation, same distance from the same radar, in up to 23 other directions, where there's nothing of the kind.
- **Expected:** what a storm normally has left, learned from paths to nowhere in particular (strength, age, both distances from the radar, height, speed, season, hour, how busy the radar's last hour was), always on other weeks. It evens out that a storm east of the radar moves away from it.
- Where hills hide the lowest beam before or after, the crossing doesn't count, real or fake.

## Four ideas, one main number each
| | Real | Main number |
|---|---|---|
| 1 City | built-up areas of 100 km2 or more (Census 2020) | rotation left after real / after fake, minus 1 |
| 2 Water | 30 big rivers in pieces of 20 km, lakes of 40 km2 or more; not the Great Lakes | same |
| 3 Hill | ground at least 75 m above its surroundings, 15 km2 or more, where the radar also has flat land | same |
| 4 Town | 20 towns with a known belief (towns.csv, fixed before counting) | rotating storms passing within 10 km / the same at its ring, minus 1 |

Ranges: 95%, whole weeks and whole places drawn again together, corrected for four ideas (Holm).

**Shown beside them, nothing is decided from them:** share still rotating; km turned away from the middle of the shape; cities of 250 km2 or more; rivers and lakes apart; storms of 50 knots or more.

## What counts as an answer
- **"Weakens there" (yes):** the corrected range on the closed days is all below 0, the open days point the same way, and it stays so without the biggest week.
- **"No protection to speak of" (no):** the range over all days reaches no lower than -10%.
- **"No strong protection":** it reaches no lower than -25%. That rules out that a place stops even a quarter of the rotation.
- **Undecided:** everything else. An increase is reported the same way.
- All days are put together only if nothing in these rules changes after the first real result on the open days. If something changes, only the closed days count.

## How small a difference could be seen
Fakes playing the real one, 12 times, on the open days (`blind.csv`); a made-up loss wipes out that share of the storms still rotating.

| | Crossings | Fake against fake | Range, half | Made-up loss of 10% found | of 20% |
|---|---|---|---|---|---|
| City | about 4,800 | -0.5% | 13 points | 3 of 12 | 12 of 12 |
| Water | about 15,300 | 0.1% | 5 points | 12 of 12 | 12 of 12 |
| Hill | about 1,100 | -0.8% | 19 points | 0 of 12 | 8 of 12 |
| Town | 18 of 20 towns | 1.1% | 20 points | not run | not run |

So: water can be answered to about 5%. For cities only a loss of about 15-20% shows, for hills 25%. The towns together only show large differences, and one town alone nothing.

## Days
Weeks, 40% of each year's closed, drawn with seed 20261224 before any data was opened (`days.csv`). A storm day runs 12 to 12 UTC. The first step throws closed days away unread.
Other tests of Storm Central used many of the same days (tornado-ai, radar-map), for other questions and with other data; no rule here comes from them.

## Tried and dropped, on fakes only
1. Cities from 250 km2, hills from 100 m, 7 fake directions, 9 minutes ahead: range of 27 points for cities, 38 for hills. Too blunt, so widened. (Water: 6.5)
2. All fakes counted equally: fakes against fakes came to -5% for hills and +3% for cities, because places with many fake twins counted more. Now every place counts the same.
3. Towns up to 120 km from a radar: 15 of 20 towns; now up to 155 km.
Weak spot of the made-up test: it wipes out storms at random; a real effect could hit only some kinds.

## What it can't tell
Rotation seen by radar is a storm's, not a tornado's: most rotating storms have no tornado, and what happens in the lowest few hundred meters stays unseen. Nothing here can make a hill, a river or a city safe.

---
# Final rules, before the closed days are opened

Written after the open days' result (RESULT.md). **No measurement, shape, group or limit above was changed after the first real result**, so all days may be put together, as said above. Only made exact:
1. "Corrected range" is the 98.75% range for each of the four ideas. That's stricter than Holm.
2. "Yes" needs the closed days alone: corrected range all below 0, open days the same sign, and still below 0 without the closed days' biggest week.
3. "No protection to speak of" (-10%) and "no strong protection" (-25%) are read from the 95% range over all days. **The corrected range is shown beside it, and if it crosses the limit, the text says so.**
4. The closed days are opened once, with `open_closed_days.sh`. Whatever comes out is written down. Nothing is tuned afterwards.
5. If a closed result and its open one point in opposite ways, that's said, and the range over all days decides.
6. A fault in the program found after opening is fixed only if it's plainly one, and both numbers are reported.

What to expect: on the closed days alone about 16 points for cities, 6 for water, 23 for hills, 25 for towns. So a "yes" for cities or hills would need a loss of about a quarter. The likely end is "no protection to speak of" for water and at best "no strong protection" for cities and hills.

---
# Changes after a fresh reader (Dec 24), before the closed days are opened

## E. Proof on a real loss, written before it was run
Storms that leave the land lose their warm, moist air near the ground, so rotation should really fall there.
- Circles of 15 km radius, every 15 km, on open water of the Atlantic, the Gulf and the Great Lakes together, 30-110 km from a radar; fakes are the same circles on land. The last look before must be over land, for real and fake. All open years, `crossings.py` and `compare()` unchanged, ranges from drawing weeks and radars again.
- **Passed if the 95% range is all below 0. If it fails, no "no" is said about any idea.** One run, no second version. (An earlier look at the Great Lakes alone, `lakecheck.py`, had too few storms: -6%, -38 to +36. The reader's own quick version: -45%, -75 to -17.)
