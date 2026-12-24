# Lightning: what the gate found

Counted 2026-12-24 23:58 UTC with `gate.py` and `satellite.py` by `PLAN.md`. 48 free days of August 2022 to 2025, 540 times, 81,270 places. "Struck" means a cloud-to-ground stroke within 10 km. Ranges are 99%. No model was trained.

**The gate is passed: NOAA leaves room.** It was to go on if NOAA misses at least 3 of 10 first strokes at 50%. It misses 8 of 10.

## Do NOAA's chances come true for a place?
| NOAA says (30 minutes) | 25 | 44 | 55 | 65 | 75 | 85 | 94 |
|---|---|---|---|---|---|---|---|
| Struck here in 30 minutes, of 100 | 10 [6 to 13] | 12 [10 to 14] | 17 [14 to 21] | 24 [18 to 30] | 28 [25 to 32] | 45 [40 to 49] | 68 [64 to 71] |

- **Far too high, if read as "here".** That isn't a mistake of NOAA's: its number is for the storm, and storms move on. The app may not show it as the chance for a place.
- **The 60-minute grid is nearly the 30-minute one:** the same number at 41 of 100 places, mostly 1 point apart elsewhere. 85 there comes to 47 [44 to 50] in the hour.

## Against the simplest rule, next 30 minutes
| | Ground covered, of 100 | Struck, of 100 covered | Struck places seen | **First strokes seen** |
|---|---|---|---|---|
| NOAA 50% within 10 km | 0.38 | 41 [38 to 44] | 39 [37 to 40] | **20 [18 to 21]** |
| NOAA 80% | 0.27 | 51 [47 to 53] | 33 [31 to 35] | 14 [13 to 16] |
| A stroke within 10 km in the last 30 minutes | 0.41 | 44 [41 to 46] | 44 [41 to 46] | 2 [1 to 2] |
| Either of the two | 0.59 | 38 [36 to 41] | 56 [54 to 58] | 21 [19 to 22] |

- **For "is it struck at all" the simple rule is as good as NOAA's 50%.** What NOAA adds is the first stroke.
- **Half of the struck places are first strokes:** no stroke within 10 km in the 30 minutes before. NOAA has 20 of 100 of them at a given moment, over the next hour 13 [12 to 14].
- **How early:** looked at every 10 minutes from 18 to 24 UTC on 12 days (46,628 first strokes), NOAA had said 50% at some point in the hour before for 43 of 100, and 10 minutes ahead or more for 31 (by day 23 to 36). Where it had, 20 minutes ahead in the middle.
- **Its grids sometimes don't come:** at 11 of 540 times there was none of the last 15 minutes.

## The ground network and the satellite (16 times, 21:05 UTC)
- Where the ground network has a stroke within 10 km, the satellite has a flash within 10 km at 88 of 100 [85 to 92], within 20 km at 99 [98 to 99].
- Where the satellite has a flash, the ground network has a stroke at only 59 of 100 [55 to 63]. The satellite's area is 1.5 times as large.
- So they aren't the same thing. "Struck" stays the ground network; the satellite is an input, and may be the earlier sign, because lightning inside a cloud often comes first (**a guess** until it is measured).

## What that means for the three ideas
Nothing is changed in them. The number stays: first strokes seen, at as much ground as NOAA's 50% covers (0.38 of 100), against 20 of 100.
- Most room: idea 3 (from the storm to the place) and idea 2 (before the first stroke).
- The data is small: a day of all grids used here is a few MB, and trees are enough to begin with. The satellite files are the largest part (about 90 small files for each half hour).

## Not known
- **How good LightningCast is here,** NOAA's newer chance from satellite pictures. No public archive was found. A gain over the MRMS chance would not be a gain over all of NOAA.
- NOAA's own description (vlab.noaa.gov) couldn't be read; what the grids say was worked out from the grids and from search results.
- The ground network's misses, and places farther than 40 km from where people live, are not in this count.
