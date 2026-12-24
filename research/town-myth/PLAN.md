# Do cities, rivers and hills protect? The rules, written before any real number

**Result: see RESULT.md.** The closed days were opened once, with the rules as they stand here.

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
**Run once: passed, narrowly.** 1,129 crossings (879 tracks) in 257 weeks: -28.8% (-54.6 to -1.3). The second measure, the share still rotating, alone wouldn't have passed: -27% (-57 to +6). (`coastproof.txt`)

**Why all days may still be put together:** points A, B, C and G were added after the open result, so they are an exception to "if something changes, only the closed days count". They're allowed because no shape, group or measurement changed (the main table came out identical), and each can only make a sentence harder to say, never easier.

## A. Other storms in the circle
"Rotation left" is looked for in a circle of 7-15 km for 12 minutes, and catches neighbors too. So a real loss looks smaller than it is. On the fakes' paths of the open days, the same circle moved 35 km to each side (where that's within 130 km of the radar) catches this share of the whole, weighted as in `compare()`: **city 29%, water 21%, hill 23%** (`other-storms.json`, fixed now for all days).
**For the two "no" sentences the lower end is divided by (1 - share) before it's compared with -10% and -25%.** Both numbers are shown. On the open days: water -6.8 becomes -8.7; city -17.9 becomes -25.0; hill -20.3 becomes -26.5.
Neighbors nearer than 35 km in the same line of storms come on top; that part isn't taken out. The towns' number counts passes and needs no such step.

## B. The radar's view
Towers and buildings can hide the beam, and the terrain data doesn't know them. "Weakens there" also needs the same sign among crossings whose later place is not behind the shape as seen from the radar. (Open days: city -3.9%, water -0.9%, hill -8.7%.)

## C. Without the biggest week
That's one number without a range, and it's the number that has to stay below 0. For the towns it's now worked out too (open days: -12.5%).

## G. Real storms only
Not every rotation in the list has a storm beside it. With a cell of 45 dBZ or more within 15 km and 5 minutes in any radar's cell list: city 73% (fakes 75%), water 86% (86%), hill 75% (81%). (An earlier count said 51% for hills; it wrongly included hills that have no fake and aren't compared.) The rest is partly wind over mountains and noise, and it waters a real effect down. The main number stays the one with all rotations.
**A "no" sentence must also hold for the crossings with a storm beside them, with the same step from A.** Open days: city -4.3% (-17.5 to +10), water -0.8% (-6 to +5), hill -3.1% (-21 to +22).

## The sentences, for each idea
| | Possible answers |
|---|---|
| Water | weakens there; no protection to speak of (-10%); no strong protection (-25%); undecided |
| City, hill, towns | weakens there (towns: fewer pass); no strong protection (-25%); undecided. **Not** "no protection to speak of": the range is too wide for it. |

- "No strong protection" is worded: "On average over all these places, the rotation a radar sees in the quarter of an hour after crossing was not lower by a quarter or more. Single places can differ."
- The towns' number only says whether fewer rotating storms pass, not whether they weaken.
- An effect that comes later than a quarter of an hour after crossing isn't seen, and that's said.
- Counts are **tracks at a shape**, not storms: most tracks have another one close by.
- The closed days alone always stand beside all days. No single town's number is published. "No difference we could find", with the range, never "exactly nothing".

## A question of its own: does the rotation last half an hour?
An earlier sentence here, "4 of 5 rotations are no longer seen half an hour later", was wrong as a statement about storms: mostly the radars' list loses them. It's withdrawn.
- **Storms:** each track once, when it has been turning for 10 minutes, 30-100 km from the radar, with a storm beside it. A random 300 since October 2020, at most 2 a day, before leaving out those without a storm.
- **Measured on NOAA's merged map** of low-level turning, which doesn't use the list: the strongest value within 15 km (0.001 per second).
- **Main number:** of the storms at 5 or more now, the share still at 5 or more 30 minutes later at the expected place.
- **"Often still there"** needs, on the closed days alone: the range all above 50%, and the difference to a chance place (same distance, opposite side of the radar) all above 25 points. **"Usually weaker"** needs the share that's weaker, range all above 50%. Partly that's built in: a storm is picked at a moment when it was turning well enough to be listed.
- Open days (237 of 300 with a storm; 210 at 5 or more): still there 75% (69 to 80), chance 18% (14 to 23), weaker 74% (68 to 80), middle value from 8 to 6.
- Tried on the way: the list alone (33% listed again within 15 km, 49% within 25 km), a second radar's list, thresholds from 3 to 10 on the map. 5 was picked on the open days.

## What's opened
Everything at once with `open_closed_days.sh`: the four ideas, points A to G, and the lasting question.

---
# Three last changes after the second reading, before opening (the reader's answer: OPEN once these are pushed)
1. The counts in G and the number of crossings in B now only hold shapes that are compared. The percentages of the results didn't change.
2. **"Weakens there" also needs the closed days' number for crossings with a storm beside them to be below 0**: rotations without a storm are partly noise and vanish by themselves. The lower ends for storms only, after step A, on the open days: city -24.6, water -8.0, hill -27.0.
3. **The lasting question is now compared with 35 km to either side of the expected place** (average of yes and no; a side outside 30-100 km from the radar is left out), because the next storm in the same line is what can fool us. The rule stays: the share all above 50%, the difference all above 25 points, now against that place. Open days: 74.8% (69 to 80) against 40.7% (34 to 47), difference 34 points (27 to 41): passes, not by much. At the old chance place it was 17.6%.

In words:
- The lasting question measures strong turning within 15 km of where the storm should be, not "the same rotation". Sentence: "turning was still seen there half an hour later".
- "Usually weaker" is partly built in; that's said beside the number wherever it stands, or the number is left out.
- The proof on a real loss passed by 1.3 points. It shows that the method sees a loss of about 30%, not that it would see 10%. For water the -10% rests on the made-up losses, and the text says so.
- Limits are compared with unrounded numbers (city on the open days: -25.05, so not inside -25), and stay where they are.
- If the opening stops halfway, only the fault is fixed, it goes on from there, and it's written down.
