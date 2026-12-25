# The wrong marks: what really happened

Rules written 2026-12-25 03:08 UTC, before anything is sorted. A map of where a gain could lie: no model, nothing chosen, no try. Marks of idea 6 (`second6`, all rows it scores) at 2.7 a day on the 140 choosing days: level 0.4156, 378 marks, 199 right, **179 wrong**. (Idea 6 was chosen on these days and looks too good here: 47 of 100 are wrong, on the 280 other days it was about 60 of 100 for the version before it. The other days stay out of this.)

## Sorting: each wrong mark goes into the first kind that fits
Everything from the mark's place moved on with its motion, as the common judge does it.
1. **Wrong neighbour:** a tornado in the right minutes (5 before to 30 after) 10 to 40 km off, and another listed storm that was there at the mark's time has that tornado within 10 km of its own moved place.
2. **Just outside in place:** a tornado in the right minutes, 10 to 20 km off, and no such neighbour.
3. **Just too early:** a tornado within 10 km that begins 30 to 60 minutes after the mark.
4. **Tornado before:** a tornado within 10 km that ended 5 to 60 minutes before the mark, or one within 10 km of the same storm's own earlier places, up to 2 hours back.
5. **Nothing near, but warned:** none of these, and a tornado warning of the weather service held at the moved place at some minute from 5 before to 30 after.
6. **Nothing near, not warned.**

Kinds 5 and 6 are split by rotation in the lowest scan at the mark's moment: strong (vrot 20 m/s and more), middling (10 to 20), none (below 10, or none found). Vrot is measured anew in the radar's own data within 7 km of the mark's place (`look.py` of tornado-volume), the newest scan that was there. A tornado nobody saw or reported counts as none; that can't be told apart here.

Beside the sorting: how many marks show each sign whatever kind they went to. Ranges: 10,000 draws of blocks of 5 days.

## What the scan could have told
For each kind against the right marks: in how many of 100 pairs is a number higher at the right mark (50 says nothing), with its 99% range. Numbers known at the mark: vrot, shear, width and area of the rotation, spectrum width and lowest correlation there, all from the lowest scan; the change of vrot since the look 12 minutes before; ProbTor, idea 6's chance, the TorNet network, A's score, km to the radar, storms with half the level within 40 km. That is many comparisons on few marks: about one in a hundred lies outside its range by luck, so single ones are hints for a later gate, not results.

# What came out (2026-12-25 03:11 UTC)
Everything printed: `wrong-marks.txt`, `wrong-more.txt`. Path 2 (tornado-early) has nothing that overlaps. 1 mark of 378 has no scan. For 30 the rotation comes from path 1's table, because none could be fitted in the scan or the velocity couldn't be unfolded there.

| what really happened | wrong marks | 90% range | 99% range | days |
|---|---|---|---|---|
| wrong neighbour | 19 | 7 to 33 | 3 to 42 | 9 |
| just outside in place (10 to 20 km) | 8 | 3 to 13 | 1 to 17 | 7 |
| just too early (30 to 60 min) | 4 | 1 to 7 | 0 to 10 | 4 |
| tornado before | 33 | 18 to 50 | 11 to 61 | 16 |
| **nothing near, but warned** | **56** | 30 to 87 | 19 to 109 | 23 |
| of these: strong / middling / no rotation | 32 / 24 / 0 | | | |
| **nothing near, not warned** | **59** | 31 to 92 | 21 to 117 | 21 |
| of these: strong / middling / no rotation | 23 / 32 / 4 | | | |
| all | 179 | | | |

## What it says
- **Two of three wrong marks (115 of 179) have no tornado anywhere near.** Moving or shifting marks can touch at most 31 (neighbour, place, too early), and the learned place has already failed.
- **Marks without any rotation hardly exist** (8 of 179, 5 of 199 right ones). The scan does show something turning. The trouble is rotation that never touches down: 55 marks with strong rotation and nothing near. Strong rotation alone is right in 120 of 200, and in 74 of 173 of the others. By distance: 22 of 32 within 50 km, 62 of 113 to 100 km, 36 of 55 beyond, so no clear step.
- **Forecasters know something these marks don't.** At 70 marks no warning held at any minute from 5 before to 30 after, and only 1 of the 70 was right. Where a warning was already in force, 184 of 287 were right. A warning is never an input here, so this can't be used directly. It says that the difference can be known at that time from *something*. Two cautions: tornadoes without a warning are surveyed and reported less often, so some of the 69 may have been real; and only 14 marks came before their warning and were right.
- **22 of the 59 unwarned ones come from one weather system,** 2023-01-24 and 25 (Gulf coast in winter), with 5 right marks. So the number says little about other days.
- **Tornado before** (33): the storm's tornado is over.

## What the scan could have told at that moment
In how many of 100 pairs the number is higher at the right mark (99% range; 75 comparisons, so about one lies outside by luck):

| against | clearest numbers |
|---|---|
| nothing near, not warned | A 75 (60 to 86); vrot 67 (56 to 79); ProbTor 66 (55 to 81); idea 6's own chance 63 (53 to 72) |
| nothing near, warned | idea 6's own chance 69 (59 to 80); nothing measured in the scan is shown (vrot 54, 45 to 69) |
| tornado before | vrot rising over 12 minutes 71 (62 to 85); smaller area of rotation 67 (53 to 82) |
| neighbour or just outside | smaller distance between the fastest winds 68 (59 to 77); vrot 70 (61 to 89) |

- **Unwarned false marks could partly be told:** they turn more weakly. But idea 6 already reads vrot and ProbTor, and A didn't give more right marks (SECOND.md).
- **Warned false marks look like the right ones** in every number of the lowest scan tried here. That fits what warnings run into as well. If anything tells them apart, it isn't one of these numbers.
- **A tornado that is over could partly be told:** where vrot fell by more than 3 m/s in 12 minutes, 17 right, 7 with a tornado before, 15 other wrong ones; where it rose as much, 98, 7 and 66. Idea 6 knows vrot against its half-hour mean, so part of this is in it already.
- **The size of the rotation is new:** neither the distance between the fastest winds nor the area is an input of idea 6. Right marks have smaller circulations (59 of 100 against all wrong ones, 99% 51 to 68). It is the one hint here that isn't used yet.

## Where a gain could be, from most to least
1. **Rotation that never touches down** (55 strong, 56 middling): the largest part, and the one the lowest scan's numbers tell least. The surroundings (air near the ground) are the natural place to look, and other sessions have.
2. **How tight the rotation is, and how it changes:** a small hint, cheap to test with a gate among rows from the marks' level up.
3. **Wrong neighbour** (19, on 9 days): one rule, "which of the two", might mend some; at most 5 of 100 marks.

Upper end if a kind vanished without losing a right mark, at the same number of marks: not worked out, because new marks would take their place and would be right less often than today's.

**Not tested:** other days (all of this is from the days idea 6 was chosen on, where it looks too good), higher tilts, the surroundings, other numbers of marks. Nothing here has passed a bar. Whether these hints add anything to idea 6 isn't known.
