# Lightning: the one count on the 60 check days

Counted 2026-12-25, once, with the frozen version (`final/`, unchanged by its hashes before and after), by the rule written before (`final/RULE.md`, `BEFORE-THE-COUNT.md`). All lines: `check-days-count.txt`. 60 days nobody had looked at, 153,070 first strokes. Ranges are 99%. **Both parts hold.**

**Over the MRMS chance only.** NOAA's LightningCast was compared later, see `CAST-RESULT.md`: ours is ahead for a stroke in 30 minutes, no difference is shown for 60. So this is not "better than NOAA". **Thunder heard means go inside, whatever the number says; a low chance is never "safe".**

## A. First strokes: holds
Places within 10 km of a stroke to the ground in the next 30 minutes that had none in the 30 minutes before, on the same ground. These are places at a moment, not storms.

| | Seen, of 100 |
|---|---|
| The MRMS chance, 50% | 19.1 [17.0 to 20.8] |
| The same, only moved along with the storm, nothing learned | 31.8 [27.3 to 34.9] |
| **The frozen version** | **43.3 [39.4 to 46.8]** |

- More than the MRMS chance: **+24.2 [20.0 to 28.0]**; without the three days with most first strokes +24.1 [19.3 to 28.3].
- **What the model itself adds, over the moved chance: +11.5 [9.2 to 13.7].** The other half needs no learning.
- At the level fixed beforehand: +26.5 [22.3 to 30.3], but on 106 [94 to 117] of 100 of the ground, so partly by covering more.
- It still misses 57 of 100.

## B. An honest chance for the place: holds, and says a little too much
| It says | 14 | 25 | 35 | 45 | 55 | 65 | 75 | 85 | 96 |
|---|---|---|---|---|---|---|---|---|---|
| It came, of 100 | 14 | 24 | 33 | 41 | 51 | 61 | 72 | 82 | 95 |
| Range | 13 to 15 | 23 to 25 | 32 to 34 | 40 to 43 | 50 to 53 | 60 to 62 | 70 to 73 | 81 to 83 | 95 to 96 |

- At most 4.0 points off, 3.8 where nothing has struck yet, 4.2 where it has. The limit was 5. **Between 35 and 85 it says 2 to 4 points too much, and that isn't chance.** The rehearsal had shown it; it was not repaired.
- Brier score 47.5 of 100 [45.0 to 49.7] better than the MRMS chance through a curve, 42.0 [39.9 to 43.8] better than the simple rule.

## Against the open days
46.2 there, 43.3 here; over the MRMS chance +26.2 there, +24.2 here; over the moved chance +12.5 there, +11.5 here. A little less everywhere, as expected on days nobody has seen, and inside the ranges.

## Not tested
The MRMS 60-minute chance; anywhere outside the 48 states or more than 40 km from where people live; a live run; times with missing radar or strokes, which are left out. "Struck" is the ground network's word. **These 60 days are used up:** any changed version, also one with the 2 to 4 points repaired, needs new days.
