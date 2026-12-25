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
